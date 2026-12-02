/**
 * `reading?resource=read-find` -- "Find me something to read".
 *
 *   POST {}                         one article for one seed from their own material
 *   POST { avoid?: string[] }       titles to skip this session (the table may not exist yet)
 *   POST { id, verdict }            'saved' | 'dismissed'; dismissed ones go into the next prompt
 *
 * Saving the article is the client's job through the usual save flow, so
 * the link lands in the reading queue and counts for nothing until voted.
 * Needs 20261128_read_finds.sql; without it a find still works, it just
 * can't remember what was turned down.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { SupabaseClient } from '@supabase/supabase-js'
import { waitUntil } from '@vercel/functions'
import { askModel, checkPage } from './outside-find.js'
import { userSaid, isElicitedAnswer } from './corpus-provenance.js'
import { isSensitive } from './sensitive.js'
import { buildReadFindPrompt, parseReadFind, pickSeed, seedLead, sameLink, shortQuote, type Seed, type SeedKind } from './read-find.js'

const ATTEMPTS = 3

interface Past { title: string; verdict: string | null; seed_text: string | null; seed_kind: string | null }
interface NoteRow { title: string | null; body: string | null; tags: string[] | null; source_reference?: { type?: string } | string | null }
interface ItemRow { content: string; lists: { title?: string } | { title?: string }[] | null }

function interleave(groups: Seed[][]): Seed[] {
  const out: Seed[] = []
  for (let i = 0; groups.some(g => i < g.length); i++) for (const g of groups) if (i < g.length) out.push(g[i])
  return out
}

/** Everything a seed could be, newest first within each kind, mixed across kinds. */
async function loadSeeds(supabase: SupabaseClient, userId: string): Promise<Seed[]> {
  const [notes, projectsRes, items] = await Promise.all([
    supabase.from('memories').select('title, body, tags, created_at, source_reference')
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(40),
    supabase.from('projects').select('title, description, state')
      .eq('user_id', userId).in('status', ['active', 'upcoming'])
      .order('last_active', { ascending: false }).limit(8),
    supabase.from('list_items').select('content, lists(title)')
      .eq('user_id', userId).in('status', ['pending', 'active', 'completed'])
      .order('created_at', { ascending: false }).limit(30),
  ])

  const noteSeeds: Seed[] = []
  for (const m of userSaid((notes.data ?? []) as NoteRow[])) {
    if (isElicitedAnswer(m.body) || isSensitive(`${m.title ?? ''} ${m.body ?? ''}`)) continue
    if (typeof m.source_reference === 'object' && m.source_reference?.type === 'spark') continue
    const text = shortQuote(m.body)
    if (text) noteSeeds.push({ kind: 'note', text })
  }

  const projectSeeds: Seed[] = []
  const projectRows = (projectsRes.data ?? []) as { title?: string; description?: string | null; state?: string | null }[]
  projectRows.sort((a, b) => (a.state === 'live' ? -1 : b.state === 'live' ? 1 : 0))
  for (const p of projectRows) {
    if (p?.title && !isSensitive(`${p.title} ${p.description ?? ''}`)) {
      projectSeeds.push({ kind: 'project', text: p.title })
    }
  }

  const listSeeds: Seed[] = []
  for (const i of (items.data ?? []) as unknown as ItemRow[]) {
    const content = (i.content ?? '').replace(/\s+/g, ' ').trim()
    if (!content || content.length > 90 || isSensitive(content)) continue
    const list = Array.isArray(i.lists) ? i.lists[0] : i.lists
    listSeeds.push({ kind: 'list', text: content, listTitle: list?.title })
  }
  return interleave([noteSeeds, listSeeds, projectSeeds])
}

async function loadPast(supabase: SupabaseClient, userId: string): Promise<Past[]> {
  const { data, error } = await supabase.from('read_finds')
    .select('title, verdict, seed_text, seed_kind').eq('user_id', userId)
    .order('created_at', { ascending: false }).limit(30)
  return error ? [] : ((data ?? []) as Past[])
}

async function savedUrls(supabase: SupabaseClient, userId: string): Promise<string[]> {
  const { data } = await supabase.from('reading_queue').select('url').eq('user_id', userId).limit(300)
  return ((data ?? []) as { url: string | null }[]).map(r => r.url ?? '').filter(Boolean)
}

export interface ReadFindPayload {
  id: string | null
  title: string
  why: string
  url: string
  lead: string
  host: string
}

export async function generateAndStoreReadFind(
  supabase: SupabaseClient,
  userId: string,
  avoid: string[] = []
): Promise<ReadFindPayload | null> {
  const [seeds, past, saved] = await Promise.all([
    loadSeeds(supabase, userId),
    loadPast(supabase, userId),
    savedUrls(supabase, userId),
  ])
  const pastForPrompt = [
    ...past.map(p => ({ title: p.title, verdict: p.verdict })),
    ...avoid.map(title => ({ title, verdict: 'dismissed' as string | null })),
  ]
  const used = past.map(p => p.seed_text ?? '').filter(Boolean)
  let lastKind = (past[0]?.seed_kind as SeedKind | undefined) ?? null
  const tried: string[] = []

  const pickedSeeds: Seed[] = []
  for (let i = 0; i < ATTEMPTS; i++) {
    const seed = pickSeed(seeds, [...used, ...tried], lastKind) ?? pickSeed(seeds, tried, lastKind)
    if (!seed) break
    pickedSeeds.push(seed)
    tried.push(seed.text)
    lastKind = seed.kind
  }
  if (pickedSeeds.length === 0) return null

  const settled = await Promise.allSettled(
    pickedSeeds.map(async (seed) => {
      const answer = await askModel(buildReadFindPrompt(seed, pastForPrompt), 28_000)
      const { find, reason } = parseReadFind(answer)
      if (!find) {
        console.warn('[read-find] dropped parse:', reason, { seed: seed.text })
        return null
      }
      if (saved.some(u => sameLink(u, find.url)) || pastForPrompt.some(p => p.title.toLowerCase() === find.title.toLowerCase())) {
        console.warn('[read-find] dropped duplicate:', find.title)
        return null
      }
      const pageProblem = await checkPage(find, 7_000)
      if (pageProblem) {
        console.warn('[read-find] page check:', pageProblem, { url: find.url })
        const isBotBlocked = pageProblem.startsWith('bot wall:') || pageProblem.includes('403') || pageProblem.includes('429')
        if (!isBotBlocked) return null
        return { seed, find, verified: false }
      }
      return { seed, find, verified: true }
    }),
  )

  const candidates = settled
    .filter((o): o is PromiseFulfilledResult<{ seed: Seed; find: NonNullable<ReturnType<typeof parseReadFind>['find']>; verified: boolean } | null> => o.status === 'fulfilled' && !!o.value)
    .map(o => o.value!)
    .sort((a, b) => Number(b.verified) - Number(a.verified))

  if (candidates.length === 0) return null

  const { seed, find } = candidates[0]
  const { data: row } = await supabase.from('read_finds')
    .insert({ user_id: userId, seed_kind: seed.kind, seed_text: seed.text, title: find.title, why: find.why, url: find.url })
    .select('id').maybeSingle()
  return {
    id: (row as { id?: string } | null)?.id ?? null,
    ...find,
    lead: seedLead(seed),
    host: new URL(find.url).hostname.replace(/^www\./, ''),
  }
}

export async function prebakeReadFindIfNeeded(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
  const { data: existing, error } = await supabase
    .from('read_finds')
    .select('id')
    .eq('user_id', userId)
    .is('verdict', null)
    .gte('created_at', weekAgo)
    .limit(1)
  if (error || (existing && existing.length > 0)) return false
  const created = await generateAndStoreReadFind(supabase, userId)
  return !!created
}

export async function handleReadFind(req: VercelRequest, res: VercelResponse, supabase: SupabaseClient, userId: string) {
  if (req.method === 'GET') {
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    const { data: row, error } = await supabase
      .from('read_finds')
      .select('id, seed_kind, seed_text, title, why, url')
      .eq('user_id', userId)
      .is('verdict', null)
      .gte('created_at', weekAgo)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error || !row || !row.url) {
      return res.status(200).json({ find: null })
    }
    const seed: Seed = {
      kind: (row.seed_kind as SeedKind) || 'note',
      text: row.seed_text || '',
    }
    let host = ''
    try {
      host = new URL(row.url).hostname.replace(/^www\./, '')
    } catch {
      return res.status(200).json({ find: null })
    }
    return res.status(200).json({
      find: {
        id: row.id,
        title: row.title,
        why: row.why,
        url: row.url,
        lead: seed.text ? seedLead(seed) : 'Picked from your notes',
        host,
      },
    })
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST required' })
  const body = (req.body ?? {}) as { id?: unknown; verdict?: unknown; avoid?: unknown }

  if (typeof body.id === 'string') {
    if (body.verdict !== 'saved' && body.verdict !== 'dismissed') return res.status(400).json({ error: 'verdict must be saved or dismissed' })
    await supabase.from('read_finds').update({ verdict: body.verdict }).eq('id', body.id).eq('user_id', userId)
    waitUntil(prebakeReadFindIfNeeded(supabase, userId).catch(() => {}))
    return res.status(200).json({ ok: true })
  }

  const avoid = Array.isArray(body.avoid) ? body.avoid.filter((t): t is string => typeof t === 'string').slice(0, 20) : []
  const find = await generateAndStoreReadFind(supabase, userId, avoid)
  return res.status(200).json({ find })
}
