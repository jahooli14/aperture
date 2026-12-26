/**
 * Loads what the link graph (venn-graph.ts) works on, and keeps the counter
 * of what each episode used. Run `20261220_podcast_uses.sql`; until then the
 * counts are worked out from the last episodes' stored recipes.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { userSaid } from './corpus-provenance.js'
import { isSensitive } from './sensitive.js'
import { isAppSuggested } from './mull-corpus.js'
import { isActivelyMakingProject, wholeSaid } from './venn-carry.js'
import { NOT_THE_WORK, type PastRecipe } from './venn-recipe.js'
import {
  bumpedUsage, parseVec, usageFromRecipes, type GraphNode, type ThreadPick, type Usage,
} from './venn-graph.js'

const SAID_CHARS = 360
/** A note about the app itself is not the work (venn-recipe.ts NOT_THE_WORK keeps the project out; this keeps its notes out). */
export const aboutTheApp = (text: string): boolean =>
  /\b(aperture|theseus|polymath)\b|\b(?:my|the|this|our) (?:productivity )?app\b|\bfloating action button\b|\bFAB\b/i.test(text)
const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Their notes, list items and projects as graph nodes. Anything that fails to load is just absent. */
export async function loadGraphNodes(supabase: SupabaseClient, userId: string): Promise<GraphNode[]> {
  const [memRes, itemRes, projRes] = await Promise.all([
    supabase
      .from('memories')
      .select('id, title, body, tags, created_at, audiopen_id, embedding')
      .eq('user_id', userId)
      .not('embedding', 'is', null)
      .order('created_at', { ascending: false })
      .limit(600),
    supabase
      .from('list_items')
      .select('id, content, user_rating, created_at, embedding, lists(title, type)')
      .eq('user_id', userId)
      .not('embedding', 'is', null)
      .limit(400),
    supabase
      .from('projects')
      .select('id, title, description, status, is_priority, metadata, created_at, embedding')
      .eq('user_id', userId)
      .not('status', 'in', '("abandoned","graveyard","archived")')
      .not('embedding', 'is', null)
      .limit(80),
  ])

  const nodes: GraphNode[] = []

  const mems = userSaid((memRes.data ?? []) as { title: string; body: string; tags: string[] | null; created_at?: string }[]) as unknown as {
    id: string; title: string; body: string; created_at: string; audiopen_id?: string | null; embedding: unknown
  }[]
  for (const m of mems) {
    const body = clean(m.body ?? '')
    if (body.length < 30 || isSensitive(body) || isSensitive(m.title ?? '') || aboutTheApp(`${m.title ?? ''} ${body}`)) continue
    nodes.push({
      kind: 'memory', id: m.id, title: (m.title || 'A note').slice(0, 80), said: wholeSaid(body, SAID_CHARS),
      at: m.created_at, vec: parseVec(m.embedding), update: typeof m.audiopen_id === 'string' && m.audiopen_id.startsWith('update_'),
    })
  }

  for (const it of (itemRes.data ?? []) as unknown as {
    id: string; content?: string | null; user_rating?: number | null; created_at?: string; embedding: unknown
    lists?: { title?: string; type?: string } | { title?: string; type?: string }[] | null
  }[]) {
    const content = typeof it.content === 'string' ? it.content.trim() : ''
    if (!content || isSensitive(content)) continue
    const list = Array.isArray(it.lists) ? it.lists[0] : it.lists
    const rated = typeof it.user_rating === 'number' && it.user_rating > 0 ? `, ${it.user_rating} stars` : ''
    nodes.push({
      kind: 'list_item', id: it.id, title: content.slice(0, 80),
      said: `Added to their "${list?.title ?? 'list'}" list${rated}.`,
      at: it.created_at ?? null, vec: parseVec(it.embedding),
      ...(typeof it.user_rating === 'number' && it.user_rating > 0 ? { rating: it.user_rating } : {}),
    })
  }

  const rawProjs = (projRes.data ?? []) as unknown as {
    id: string; title: string; description?: string | null; is_priority?: boolean | null; metadata?: Record<string, unknown> | null; created_at?: string; embedding: unknown
  }[]
  for (const p of rawProjs) {
    if (NOT_THE_WORK.test(p.title.trim()) || isAppSuggested(p as never)) continue
    const description = clean(p.description ?? '')
    nodes.push({
      kind: 'project', id: p.id, title: p.title.slice(0, 80),
      said: description ? wholeSaid(description, 260) : 'A project of theirs.',
      at: p.created_at ?? null, vec: parseVec(p.embedding),
      making: isActivelyMakingProject(p, rawProjs),
    })
  }
  return nodes
}

/** What each thing has been used for, and when. The table may not exist yet. */
export async function loadUsage(supabase: SupabaseClient, userId: string, past: PastRecipe[]): Promise<Usage> {
  const { data, error } = await supabase
    .from('podcast_uses')
    .select('kind, item_id, uses, last_used_at')
    .eq('user_id', userId)
  if (error) return usageFromRecipes(past)
  const usage: Usage = new Map()
  for (const r of (data ?? []) as { kind: string; item_id: string; uses: number; last_used_at: string | null }[]) {
    usage.set(`${r.kind}:${r.item_id}`, { uses: r.uses, last_used_at: r.last_used_at })
  }
  return usage
}

/** Counts the thread's things as used. Only once the episode is made, so a failed one costs nothing. */
export async function recordUse(supabase: SupabaseClient, userId: string, usage: Usage, pick: ThreadPick, at = new Date().toISOString()): Promise<void> {
  const used = [pick.trigger, ...pick.links.map(l => l.node)].map(n => ({ kind: n.kind, id: n.id }))
  const rows = bumpedUsage(usage, used, at).map(r => ({ user_id: userId, kind: r.kind, item_id: r.id, uses: r.uses, last_used_at: r.last_used_at }))
  await supabase.from('podcast_uses').upsert(rows, { onConflict: 'user_id,kind,item_id' })
}
