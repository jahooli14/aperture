/**
 * What an episode is built from: their projects (what they're making now
 * first), recent and older notes, favourites, reading, and past episodes.
 * Split out of venn-podcast.ts (Dec 2026).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { userSaid } from './corpus-provenance.js'
import { isSensitive } from './sensitive.js'
import { lastSaid, madeLine, type MakingProject } from './venn-carry.js'

export type VennMode = 'venn' | 'project' | 'weekly' | 'custom'

export interface CorpusBundle {
  focusProjects: { id: string; title: string; stage: string; description: string; waiting: string | null; lastCloseout: string | null }[]
  otherProjects: { id: string; title: string; stage: string; description: string }[]
  recentNotes: { title: string; body: string; created_at: string }[]
  olderNotes: { title: string; body: string; created_at: string }[]
  taste: string[]
  reading: string[]
  pastEpisodes: { title: string; summary: string | null; threads: string[]; carry: string | null; outside_lens: string | null }[]
  /** What they're making now (stage active): where the takeaway lands. */
  making: MakingProject[]
}

export async function gatherCorpus(
  supabase: SupabaseClient,
  userId: string,
  mode: VennMode,
  projectId: string | null,
  projectIds: string[],
): Promise<CorpusBundle> {
  const twoWeeksAgo = new Date(Date.now() - 14 * 86_400_000).toISOString()
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000).toISOString()

  const [projectsRes, recentNotesRes, olderNotesRes, tasteRes, readingRes, pastRes, outputsRes] = await Promise.all([
    supabase
      .from('projects')
      .select('id, title, description, status, state, up_next_position, last_closeout_text, metadata, last_active')
      .eq('user_id', userId)
      .not('status', 'in', '("abandoned","graveyard","archived")')
      .order('last_active', { ascending: false, nullsFirst: false })
      .limit(24),
    supabase
      .from('memories')
      .select('title, body, tags, created_at')
      .eq('user_id', userId)
      .gte('created_at', twoWeeksAgo)
      .order('created_at', { ascending: false })
      .limit(18),
    supabase
      .from('memories')
      .select('title, body, tags, created_at')
      .eq('user_id', userId)
      .lt('created_at', thirtyDaysAgo)
      .order('created_at', { ascending: false })
      .limit(25),
    supabase
      .from('list_items')
      .select('content, user_rating, lists(title, type)')
      .eq('user_id', userId)
      .gte('user_rating', 4)
      .order('user_rating', { ascending: false })
      .limit(20),
    supabase
      .from('reading_queue')
      .select('title, excerpt, status')
      .eq('user_id', userId)
      // Only an article voted good counts (reading-corpus.ts). `updated_at`
      // doesn't exist on this table, so the old order silently emptied it.
      .eq('resonance', 'good')
      .order('resonance_at', { ascending: false })
      .limit(6),
    supabase
      .from('venn_episodes')
      .select('title, summary, threads, carry, outside_lens')
      .eq('user_id', userId)
      .eq('status', 'ready')
      .order('created_at', { ascending: false })
      .limit(10),
    supabase
      .from('project_outputs')
      .select('project_id, made_on')
      .eq('user_id', userId)
      .limit(500),
  ])

  const rawProjects = (projectsRes.data ?? []) as {
    id: string
    title: string
    description?: string | null
    status?: string
    state?: string
    up_next_position?: number | null
    last_closeout_text?: string | null
    metadata?: Record<string, unknown> | null
  }[]

  const targetIds = new Set<string>([...(projectId ? [projectId] : []), ...projectIds])

  const formatProj = (p: (typeof rawProjects)[number]) => {
    const meta = (p.metadata ?? {}) as Record<string, unknown>
    const stage = typeof meta.stage === 'string' ? meta.stage : (p.status === 'completed' ? 'done' : 'build')
    const waiting = typeof meta.waiting === 'string' && meta.waiting.trim() ? meta.waiting.trim() : null
    return {
      id: p.id,
      title: p.title,
      stage,
      description: (p.description ?? '').slice(0, 260),
      waiting,
      lastCloseout: lastSaid(p.last_closeout_text, p.metadata),
    }
  }

  const formatted = rawProjects.map(formatProj)
  // Making now first, then the build list: the build list alone had steered
  // an episode onto a QR code and a stencil while five things were being made.
  const focusProjects = targetIds.size > 0
    ? formatted.filter(p => targetIds.has(p.id))
    : [...formatted.filter(p => p.stage === 'active'), ...formatted.filter(p => p.stage === 'build')].slice(0, 6)

  const outputs = new Map<string, { n: number; latest: string | null }>()
  for (const o of (outputsRes.data ?? []) as { project_id?: string | null; made_on?: string | null }[]) {
    if (!o.project_id) continue
    const cur = outputs.get(o.project_id) ?? { n: 0, latest: null }
    cur.n++
    if (o.made_on && (!cur.latest || o.made_on > cur.latest)) cur.latest = o.made_on
    outputs.set(o.project_id, cur)
  }
  const making: MakingProject[] = rawProjects
    .filter(p => ((p.metadata ?? {}) as Record<string, unknown>).stage === 'active')
    .slice(0, 6)
    .map(p => ({
      id: p.id,
      title: p.title,
      description: (p.description ?? '').slice(0, 200),
      lastSaid: lastSaid(p.last_closeout_text, p.metadata),
      made: madeLine(outputs.get(p.id)?.n ?? 0, outputs.get(p.id)?.latest ?? null),
    }))

  const focusIdSet = new Set(focusProjects.map(p => p.id))
  const otherProjects = formatted
    .filter(p => !focusIdSet.has(p.id))
    .slice(0, 8)
    .map(({ id, title, stage, description }) => ({ id, title, stage, description }))

  const cleanNotes = (rows: unknown[]) =>
    userSaid(rows as { title: string; body: string; tags: string[] | null; created_at?: string }[])
      .filter(n => n.body && n.body.trim().length > 20 && !isSensitive(n.body))
      .map(n => ({
        title: (n.title || 'Note').slice(0, 80),
        body: n.body.slice(0, 500),
        created_at: (n as { created_at?: string }).created_at ?? '',
      }))

  const recentNotes = cleanNotes(recentNotesRes.data ?? []).slice(0, mode === 'weekly' ? 10 : 6)
  // Sample 3 older notes spread across the archive to collide past-self vs present-self.
  const allOlder = cleanNotes(olderNotesRes.data ?? [])
  const olderNotes: typeof allOlder = []
  if (allOlder.length > 0) {
    const step = Math.max(1, Math.floor(allOlder.length / 3))
    for (let i = 0; i < allOlder.length && olderNotes.length < 3; i += step) {
      olderNotes.push(allOlder[i])
    }
  }

  // Spread taste items across different list types (books, films, music, etc.)
  const rawTaste = (tasteRes.data ?? []) as {
    content?: string
    user_rating?: number
    lists?: { title?: string; type?: string } | null
  }[]
  const byList = new Map<string, string[]>()
  for (const t of rawTaste) {
    if (typeof t.content !== 'string' || !t.content.trim()) continue
    const listTitle = t.lists?.title ?? 'Favourites'
    const entry = `${t.content.trim()} (${listTitle}, ${t.user_rating}★)`
    byList.set(listTitle, [...(byList.get(listTitle) ?? []), entry])
  }
  const taste: string[] = []
  const buckets = [...byList.values()]
  for (let round = 0; round < 3 && taste.length < 9; round++) {
    for (const bucket of buckets) {
      if (bucket[round] && taste.length < 9) taste.push(bucket[round])
    }
  }

  const reading = ((readingRes.data ?? []) as { title?: string; excerpt?: string | null }[])
    .filter(r => typeof r.title === 'string' && r.title.trim())
    .map(r => `${r.title!.trim()}${r.excerpt ? ` — ${r.excerpt.slice(0, 140)}` : ''}`)

  const pastEpisodes = ((pastRes.data ?? []) as {
    title?: string | null
    summary?: string | null
    threads?: string[] | null
    carry?: string | null
    outside_lens?: string | null
  }[])
    .filter(e => e.title || e.carry)
    .map(e => ({
      title: e.title ?? 'Untitled',
      summary: e.summary?.trim() || null,
      threads: Array.isArray(e.threads) ? e.threads : [],
      carry: e.carry?.trim() || null,
      outside_lens: e.outside_lens?.trim() || null,
    }))

  return { focusProjects, otherProjects, recentNotes, olderNotes, taste, reading, pastEpisodes, making }
}
