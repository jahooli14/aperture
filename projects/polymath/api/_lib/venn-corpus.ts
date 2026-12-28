/**
 * What an episode is built from: their projects (what they're making now
 * first), recent and older notes, favourites, reading, and past episodes.
 * Split out of venn-podcast.ts (Dec 2026).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { userSaid } from './corpus-provenance.js'
import { isSensitive } from './sensitive.js'
import { isActivelyMakingProject, lastSaid, madeLine, wholeSaid, type MakingProject } from './venn-carry.js'
import { isAppSuggested } from './mull-corpus.js'
import { loadPortrait } from './portrait.js'
import { NOT_THE_WORK, type FarThing, type PastRecipe, type PatternLine } from './venn-recipe.js'
import { readDossier, type ProjectDossier } from './studio-routes.js'

/** Captures shown per pattern, spread over time, and how much of each. */
export const PATTERN_CAPTURES = 6
export const PATTERN_SAID_CHARS = 280

export type VennMode = 'venn' | 'project' | 'weekly' | 'custom'

export interface CorpusBundle {
  focusProjects: {
    id: string
    title: string
    stage: string
    description: string
    waiting: string | null
    lastCloseout: string | null
    dossier?: ProjectDossier | null
    pieces?: string[]
  }[]
  otherProjects: { id: string; title: string; stage: string; description: string }[]
  recentNotes: { title: string; body: string; created_at: string }[]
  olderNotes: { title: string; body: string; created_at: string }[]
  taste: string[]
  reading: string[]
  pastEpisodes: { title: string; summary: string | null; threads: string[]; carry: string | null; outside_lens: string | null }[]
  /** What they're making now (stage active): where the takeaway lands. */
  making: MakingProject[]
  /** The project on Today (state live), if it's being made. */
  liveId: string | null
  /** Things from elsewhere in their world an episode can bring in (venn-recipe.ts). */
  farPool: FarThing[]
  /** Books on their lists, read or not. */
  books: string[]
  /** What they keep coming back to, with the real captures behind each. */
  patterns: PatternLine[]
  /** Past episodes' recipes, newest first. Old rows only know their project. */
  pastRecipes: PastRecipe[]
  /** The last takeaway and what they said after trying it, if they did. */
  lastTry: { carry: string; project: string; said: string } | null
  /** Unanswered Talk Back reaction(s) to the latest episode, if they replied. */
  pendingTalkBack?: { episodeTitle: string; carry: string | null; said: string; count?: number } | null
  /** Compact show memory from the newest 4 ready episodes for host continuity. */
  showMemory?: { title: string; anchorTitle: string | null; carry: string | null; stances: string[] }[]
}

interface PastRow {
  title?: string | null
  summary?: string | null
  threads?: string[] | null
  carry?: string | null
  outside_lens?: string | null
  project_id?: string | null
  created_at?: string | null
  recipe?: PastRecipe | null
}

/** Past episodes, with their recipes when the column exists (20261213_venn_recipe.sql). */
async function loadPast(supabase: SupabaseClient, userId: string): Promise<PastRow[]> {
  const base = 'title, summary, threads, carry, outside_lens, project_id, created_at'
  const q = (cols: string) => supabase
    .from('venn_episodes')
    .select(cols)
    .eq('user_id', userId)
    .eq('status', 'ready')
    .order('created_at', { ascending: false })
    .limit(10)
  const first = await q(`${base}, recipe`)
  if (!first.error) return (first.data ?? []) as unknown as PastRow[]
  const second = await q(base)
  return (second.data ?? []) as unknown as PastRow[]
}

/** What they said on a project after an episode asked them to try something on it. */
async function loadLastTry(
  supabase: SupabaseClient, userId: string, past: PastRow[], titles: Map<string, string>,
): Promise<CorpusBundle['lastTry']> {
  const last = past.find(e => e.carry && e.project_id)
  if (!last?.project_id || !last.created_at || !last.carry) return null
  const { data } = await supabase
    .from('memories')
    .select('body, created_at')
    .eq('user_id', userId)
    .filter('source_reference', 'eq', JSON.stringify(`project:${last.project_id}`))
    .like('audiopen_id', 'update_%')
    .gt('created_at', last.created_at)
    .order('created_at', { ascending: true })
    .limit(1)
  const said = ((data ?? []) as { body?: string | null }[])[0]?.body?.trim()
  if (!said || isSensitive(said)) return null
  return { carry: last.carry, project: titles.get(last.project_id) ?? 'their project', said: said.slice(0, 300) }
}

/** Unanswered Talk Back reaction(s) saved after the most recent ready episode. */
async function loadPendingTalkBack(
  supabase: SupabaseClient, userId: string, past: PastRow[],
): Promise<NonNullable<CorpusBundle['pendingTalkBack']> | null> {
  const latest = past[0]
  if (!latest?.created_at) return null
  const { data } = await supabase
    .from('memories')
    .select('body, created_at')
    .eq('user_id', userId)
    .contains('tags', ['podcast-reaction'])
    .gt('created_at', latest.created_at)
    .order('created_at', { ascending: true })
    .limit(5)
  const valid = ((data ?? []) as { body?: string | null }[])
    .map(r => (r.body ?? '').trim())
    .filter(b => b.length >= 8 && !isSensitive(b))
    .slice(0, 4)
  if (!valid.length) return null
  const said = valid.length === 1
    ? valid[0].slice(0, 360)
    : valid.map((b, i) => `(${i + 1}) ${b.slice(0, 180)}`).join(' ')
  return {
    episodeTitle: latest.title?.trim() || 'your last episode',
    carry: latest.carry?.trim() || null,
    said,
    count: valid.length,
  }
}

export async function gatherCorpus(
  supabase: SupabaseClient,
  userId: string,
  mode: VennMode,
  projectId: string | null,
  projectIds: string[],
): Promise<CorpusBundle> {
  const twoWeeksAgo = new Date(Date.now() - 14 * 86_400_000).toISOString()
  const sixMonthsAgo = Date.now() - 183 * 86_400_000

  const [projectsRes, recentNotesRes, olderNotesRes, tasteRes, readingRes, pastRows, outputsRes, allListRes, portrait] = await Promise.all([
    supabase
      .from('projects')
      .select('id, title, description, status, state, is_priority, up_next_position, last_closeout_text, metadata, last_active')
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
      .lt('created_at', twoWeeksAgo)
      .order('created_at', { ascending: false })
      .limit(60),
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
    loadPast(supabase, userId),
    supabase
      .from('project_outputs')
      .select('project_id, made_on, title, note, created_at')
      .eq('user_id', userId)
      .order('made_on', { ascending: true, nullsFirst: false })
      .limit(500),
    // Everything on their lists, rated or not: a to-read is a signal too.
    supabase
      .from('list_items')
      .select('content, user_rating, lists(title, type)')
      .eq('user_id', userId)
      .limit(200),
    loadPortrait(supabase, userId),
  ])

  const rawProjects = (projectsRes.data ?? []) as {
    id: string
    title: string
    description?: string | null
    status?: string
    state?: string
    is_priority?: boolean | null
    up_next_position?: number | null
    last_closeout_text?: string | null
    metadata?: Record<string, unknown> | null
  }[]
  const titles = new Map(rawProjects.map(p => [p.id, p.title]))

  const piecesByProject = new Map<string, string[]>()
  for (const o of (outputsRes.data ?? []) as { project_id?: string | null; made_on?: string | null; title?: string | null; note?: string | null }[]) {
    if (!o.project_id) continue
    const arr = piecesByProject.get(o.project_id) ?? []
    const num = arr.length + 1
    const label = [o.title?.trim(), o.note?.trim() ? `“${o.note.trim().slice(0, 140)}”` : null].filter(Boolean).join(' — ')
    if (label) arr.push(`#${String(num).padStart(2, '0')} (${o.made_on ?? 'recent'}): ${label}`)
    piecesByProject.set(o.project_id, arr)
  }

  const targetIds = new Set<string>([...(projectId ? [projectId] : []), ...projectIds])

  const formatProj = (p: (typeof rawProjects)[number]) => {
    const meta = (p.metadata ?? {}) as Record<string, unknown>
    const stage = typeof meta.stage === 'string' ? meta.stage : (p.status === 'completed' ? 'done' : 'build')
    const waiting = typeof meta.waiting === 'string' && meta.waiting.trim() ? meta.waiting.trim() : null
    const allPieces = piecesByProject.get(p.id) ?? []
    return {
      id: p.id,
      title: p.title,
      stage,
      description: (p.description ?? '').slice(0, 260),
      waiting,
      lastCloseout: lastSaid(p.last_closeout_text, p.metadata),
      dossier: readDossier(p.metadata),
      pieces: allPieces.slice(-4),
    }
  }

  // The app itself and the app's own suggestions aren't their work: two of the
  // first four episodes were about the app.
  const ownWork = rawProjects.filter(p => targetIds.has(p.id) || (!NOT_THE_WORK.test(p.title.trim()) && !isAppSuggested(p)))
  const formatted = ownWork.map(formatProj)
  const activeOwnWork = ownWork.filter(p => isActivelyMakingProject(p, ownWork))
  const activeIdSet = new Set(activeOwnWork.map(p => p.id))
  // Active In-the-Studio projects first (priority first), then build list only if none active.
  const focusProjects = targetIds.size > 0
    ? formatted.filter(p => targetIds.has(p.id))
    : [
        ...formatted.filter(p => activeIdSet.has(p.id)),
        ...(activeIdSet.size === 0 ? formatted.filter(p => p.stage === 'build') : []),
      ].slice(0, 6)

  const outputs = new Map<string, { n: number; latest: string | null }>()
  for (const o of (outputsRes.data ?? []) as { project_id?: string | null; made_on?: string | null }[]) {
    if (!o.project_id) continue
    const cur = outputs.get(o.project_id) ?? { n: 0, latest: null }
    cur.n++
    if (o.made_on && (!cur.latest || o.made_on > cur.latest)) cur.latest = o.made_on
    outputs.set(o.project_id, cur)
  }
  // When an episode was explicitly requested on specific project(s), lock making
  // to those targets so the closing takeaway never drifts to another project.
  // Otherwise, only truly active In-the-Studio projects (respecting Composting
  // and singular flagship exclusivity) are eligible.
  const makingSource = targetIds.size > 0
    ? ownWork.filter(p => targetIds.has(p.id))
    : activeOwnWork
  const making: MakingProject[] = makingSource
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

  const pastEpisodes = pastRows
    .filter(e => e.title || e.carry)
    .map(e => ({
      title: e.title ?? 'Untitled',
      summary: e.summary?.trim() || null,
      threads: Array.isArray(e.threads) ? e.threads : [],
      carry: e.carry?.trim() || null,
      outside_lens: e.outside_lens?.trim() || null,
    }))

  const live = rawProjects.find(p => p.is_priority) ?? rawProjects.find(p => p.state === 'live')
  const liveId = live && making.some(m => m.id === live.id) ? live.id : null

  const farPool: FarThing[] = []
  for (const l of portrait?.lines ?? []) {
    // A line resting on the app itself ("designing apps to capture thoughts") is the old rut.
    const aboutTheApp = (l.rows ?? []).some(r => r.kind === 'project' && NOT_THE_WORK.test((r.title ?? '').trim()))
    if (l.name?.trim() && !aboutTheApp) farPool.push({ kind: 'line', text: l.name.trim().slice(0, 160) })
  }
  // What they keep coming back to: the picture's lines, each with the real
  // captures behind it. Only a line that touches something being made can anchor an episode.
  const makingIds = new Set(making.map(m => m.id))
  const monthOf = (iso?: string) => {
    const t = iso ? Date.parse(iso) : NaN
    return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : ''
  }
  const patterns: PatternLine[] = []
  // What they actually said in the captures a line rests on, so the episode can
  // find the connection in their words rather than in the app's titles.
  const patternLines = (portrait?.lines ?? []).filter(l => l.name?.trim() && !(l.rows ?? []).some(r => r.kind === 'project' && NOT_THE_WORK.test((r.title ?? '').trim())))
  const spread = (rows: { id: string; title: string; at?: string }[]) => {
    const dated = rows.filter(r => r.at && Date.parse(r.at)).sort((a, b) => Date.parse(a.at!) - Date.parse(b.at!))
    if (dated.length <= PATTERN_CAPTURES) return dated
    return Array.from({ length: PATTERN_CAPTURES }, (_, i) => dated[Math.round((i * (dated.length - 1)) / (PATTERN_CAPTURES - 1))])
  }
  const picked = new Map<string, { id: string; title: string; at?: string }[]>()
  for (const l of patternLines) picked.set(l.name, spread((l.rows ?? []).filter(r => r.kind === 'memory' && (r.title ?? '').trim())))
  const ids = [...new Set([...picked.values()].flat().map(r => r.id))]
  const said = new Map<string, string>()
  if (ids.length) {
    const { data } = await supabase.from('memories').select('id, body').eq('user_id', userId).in('id', ids)
    for (const m of (data ?? []) as { id: string; body: string | null }[]) if (m.body?.trim()) said.set(m.id, wholeSaid(m.body.replace(/\s+/g, ' '), PATTERN_SAID_CHARS))
  }
  for (const l of patternLines) {
    const rows = l.rows ?? []
    const evidence = (picked.get(l.name) ?? [])
      .filter(r => said.has(r.id))
      .map(r => `${monthOf(r.at)}: "${said.get(r.id)}"`)
    const project_ids = rows.filter(r => r.kind === 'project' && makingIds.has(r.id)).map(r => r.id)
    patterns.push({ name: l.name.trim().slice(0, 160), evidence, project_ids })
  }
  const books: string[] = []
  for (const t of (allListRes.data ?? []) as { content?: string; user_rating?: number | null; lists?: { title?: string; type?: string } | null }[]) {
    const content = typeof t.content === 'string' ? t.content.trim() : ''
    if (!content) continue
    const listTitle = t.lists?.title ?? 'a list'
    const rated = typeof t.user_rating === 'number' && t.user_rating > 0 ? `, ${t.user_rating}★` : ''
    farPool.push({ kind: 'list', text: `${content} (on their "${listTitle}" list${rated})` })
    if (t.lists?.type === 'book' || /book/i.test(listTitle)) books.push(`${content} (on their "${listTitle}" list${rated})`)
  }
  for (const n of allOlder) {
    const at = Date.parse(n.created_at)
    if (Number.isFinite(at) && at >= sixMonthsAgo) farPool.push({ kind: 'note', text: `"${n.title}": ${n.body.slice(0, 240)}` })
  }

  const pastRecipes: PastRecipe[] = pastRows.map(e => {
    const r = (e.recipe ?? null) as PastRecipe | null
    if (r && typeof r === 'object') return r
    const id = e.project_id ?? null
    return { anchor_id: id, anchor_title: id ? titles.get(id) ?? null : null, field: null, far: null, format: 'question' }
  })
  const showMemory = pastRows.slice(0, 4).map(e => {
    const r = (e.recipe ?? null) as PastRecipe | null
    const id = e.project_id ?? r?.anchor_id ?? null
    const anchorTitle = r?.anchor_title ?? (id ? titles.get(id) ?? null : null)
    const stances = Array.isArray(r?.thread?.stances)
      ? r!.thread!.stances!.filter((s): s is string => typeof s === 'string' && !!s.trim()).slice(0, 3)
      : []
    return {
      title: e.title?.trim() || 'Untitled',
      anchorTitle,
      carry: e.carry?.trim() || null,
      stances,
    }
  })

  const [lastTry, pendingTalkBack] = await Promise.all([
    loadLastTry(supabase, userId, pastRows, titles).catch(() => null),
    loadPendingTalkBack(supabase, userId, pastRows).catch(() => null),
  ])

  return { focusProjects, otherProjects, recentNotes, olderNotes, taste, reading, pastEpisodes, making, liveId, farPool, books, patterns, pastRecipes, lastTry, pendingTalkBack, showMemory }
}
