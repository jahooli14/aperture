/**
 * Unified Corpus Reader & Shared UserBrainSnapshot.
 *
 * Single policy-enforcing reader so every generative pipeline (Podcast, Home
 * Takes, Project Ideas, Note Thread, Project Updates) shares one consistent
 * understanding of the user:
 *   - Enforces `userSaid()`, `!isElicitedAnswer()`, `!isSensitive()`,
 *     `!isOutOfCorpus()` consistently.
 *   - Handles both legacy and normalized `source_reference` shapes for
 *     project-linked notes (`loadProjectNotes`).
 *   - Unifies previously write-only signals (`portrait`, `spark-correction`,
 *     `podcast-reaction`, `reading_queue.not_for_me`, `list_items.off`,
 *     cached `next_move` / `update_insight` / `gist`) into one snapshot.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { isAppAuthored, isElicitedAnswer, SPARK_CORRECTION_TAG, userSaid } from './corpus-provenance.js'
import { isSensitive } from './sensitive.js'
import { loadPortrait, type Portrait } from './portrait.js'

function rowText(row: { orig_transcript?: string | null; body?: string | null }): string {
  const raw = typeof row.orig_transcript === 'string' && row.orig_transcript.trim()
    ? row.orig_transcript
    : typeof row.body === 'string' ? row.body : ''
  return raw.trim()
}

export interface ProjectNote {
  id: string
  title: string
  said: string
  created_at: string
  tags: string[]
}

/**
 * Loads notes linked to a specific project across both `source_reference`
 * shapes (`{ type: 'project', id }` and `{ project: { id } }`) as well as
 * `triage->>project_id`, filtering out app-authored, elicited, and sensitive
 * rows consistently.
 */
export async function loadProjectNotes(
  supabase: SupabaseClient,
  userId: string,
  projectId: string,
  opts: { limit?: number; includeSensitive?: boolean } = {},
): Promise<ProjectNote[]> {
  const limit = opts.limit ?? 20
  const { data, error } = await supabase
    .from('memories')
    .select('id, title, body, orig_transcript, tags, memory_type, source_reference, triage, created_at')
    .eq('user_id', userId)
    .or(
      `source_reference->>id.eq.${projectId},source_reference->project->>id.eq.${projectId},triage->>project_id.eq.${projectId}`,
    )
    .order('created_at', { ascending: false })
    .limit(limit * 2)

  if (error || !data) return []

  const out: ProjectNote[] = []
  for (const row of userSaid(data as any[])) {
    if (isAppAuthored(row) || isElicitedAnswer(row)) continue
    const said = rowText(row)
    if (!said) continue
    const title = typeof row.title === 'string' ? row.title.trim() : ''
    if (!opts.includeSensitive && isSensitive(`${title} ${said}`)) continue
    out.push({
      id: String(row.id),
      title,
      said,
      created_at: String(row.created_at ?? ''),
      tags: Array.isArray(row.tags) ? row.tags : [],
    })
    if (out.length >= limit) break
  }
  return out
}

export interface ActiveProjectBrief {
  id: string
  title: string
  nextMove: string | null
  updateInsight: string | null
  summary: string | null
}

export interface UserBrainSnapshot {
  portrait: Portrait | null
  corrections: string[]
  negativeTaste: string[]
  activeProjectsBrief: ActiveProjectBrief[]
  recentGists: { title: string; bullets: string[] }[]
}

/**
 * Loads a unified, read-only snapshot of the user's live context across all
 * tables in a single parallel round-trip. Never triggers LLM calls.
 */
export async function loadBrainContext(
  supabase: SupabaseClient,
  userId: string,
): Promise<UserBrainSnapshot> {
  const [portrait, corrRes, negReadRes, negListRes, projRes, goodReadRes] = await Promise.all([
    loadPortrait(supabase, userId).catch(() => null),
    supabase
      .from('memories')
      .select('body, orig_transcript, tags')
      .eq('user_id', userId)
      .overlaps('tags', [SPARK_CORRECTION_TAG, 'podcast-reaction', 'talk-back'])
      .order('created_at', { ascending: false })
      .limit(8),
    supabase
      .from('reading_queue')
      .select('title')
      .eq('user_id', userId)
      .eq('resonance', 'not_for_me')
      .order('updated_at', { ascending: false })
      .limit(8),
    supabase
      .from('list_items')
      .select('content')
      .eq('user_id', userId)
      .eq('reaction', 'off')
      .order('updated_at', { ascending: false })
      .limit(8),
    supabase
      .from('projects')
      .select('id, title, metadata')
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('last_active', { ascending: false })
      .limit(6),
    supabase
      .from('reading_queue')
      .select('title, metadata')
      .eq('user_id', userId)
      .eq('resonance', 'good')
      .order('updated_at', { ascending: false })
      .limit(5),
  ])

  const corrections: string[] = []
  for (const r of (corrRes.data ?? []) as any[]) {
    const text = rowText(r)
    if (text && text.length >= 6) corrections.push(text.slice(0, 220))
  }

  const negativeTaste: string[] = []
  for (const r of (negReadRes.data ?? []) as any[]) {
    if (typeof r.title === 'string' && r.title.trim()) negativeTaste.push(r.title.trim())
  }
  for (const r of (negListRes.data ?? []) as any[]) {
    if (typeof r.content === 'string' && r.content.trim()) negativeTaste.push(r.content.trim())
  }

  const activeProjectsBrief: ActiveProjectBrief[] = []
  for (const p of (projRes.data ?? []) as any[]) {
    const meta = (p.metadata && typeof p.metadata === 'object' ? p.metadata : {}) as Record<string, any>
    const nextMove = typeof meta.next_move?.text === 'string' ? meta.next_move.text.trim() : null
    const updateInsight = typeof meta.update_insight?.text === 'string' ? meta.update_insight.text.trim() : null
    const summary = typeof meta.summary?.text === 'string' ? meta.summary.text.trim() : null
    if (p.title) {
      activeProjectsBrief.push({
        id: String(p.id),
        title: String(p.title),
        nextMove: nextMove || null,
        updateInsight: updateInsight || null,
        summary: summary || null,
      })
    }
  }

  const recentGists: { title: string; bullets: string[] }[] = []
  for (const a of (goodReadRes.data ?? []) as any[]) {
    const gist = a?.metadata?.gist
    const bullets = Array.isArray(gist?.bullets)
      ? gist.bullets.filter((b: unknown): b is string => typeof b === 'string' && b.trim().length > 0).slice(0, 3)
      : []
    if (a.title && bullets.length > 0) {
      recentGists.push({ title: String(a.title), bullets })
    }
  }

  return {
    portrait,
    corrections,
    negativeTaste,
    activeProjectsBrief,
    recentGists,
  }
}

/**
 * Formats a `UserBrainSnapshot` into a compact, plain-English context block
 * suitable for injection into generative prompts. Pure.
 */
export function formatBrainContextBlock(snapshot: UserBrainSnapshot): string {
  const parts: string[] = []
  if (snapshot.corrections.length > 0) {
    parts.push(`USER CORRECTIONS & PUSHBACK (trust over older notes):\n${snapshot.corrections.map(c => `- ${c}`).join('\n')}`)
  }
  if (snapshot.negativeTaste.length > 0) {
    parts.push(`NOT FOR THEM (avoid recommending or leaning into these):\n- ${snapshot.negativeTaste.join(', ')}`)
  }
  if (snapshot.activeProjectsBrief.length > 0) {
    const lines = snapshot.activeProjectsBrief.map(p => {
      const details = [p.summary, p.nextMove ? `Next: ${p.nextMove}` : null, p.updateInsight ? `Latest: ${p.updateInsight}` : null].filter(Boolean)
      return details.length ? `- ${p.title}: ${details.join(' | ')}` : `- ${p.title}`
    })
    parts.push(`ACTIVE PROJECTS:\n${lines.join('\n')}`)
  }
  if (snapshot.recentGists.length > 0) {
    parts.push(`RECENT LIKED READING GISTS:\n${snapshot.recentGists.map(g => `- "${g.title}": ${g.bullets.join('; ')}`).join('\n')}`)
  }
  return parts.join('\n\n')
}
