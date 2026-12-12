/**
 * `reading?resource=read-find` -- "Find me something to read".
 *
 *   GET                             the ready finds (up to BANK_SIZE), newest first
 *   POST { avoid?: string[] }       search now; streams NDJSON: {"seeking":[...]} then {"find":...}
 *   POST { id, verdict }            'saved' | 'dismissed'; then the bank is topped up in the background
 *
 * Speed comes from two things. A bank: the cron and every verdict keep a few
 * finds ready, so a tap is instant. A race: a live search asks for several
 * seeds at once and answers with the FIRST that passes the page check, not
 * the slowest; the rest land in the bank after the response is sent.
 *
 * Saving the article is the client's job through the usual save flow, so
 * the link lands in the reading queue and counts for nothing until voted.
 * Needs 20261128_read_finds.sql (and 20261202 for portrait-line seeds).
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { SupabaseClient } from '@supabase/supabase-js'
import { waitUntil } from '@vercel/functions'
import { askModel, checkPage } from './outside-find.js'
import { userSaid, isElicitedAnswer } from './corpus-provenance.js'
import { isSensitive } from './sensitive.js'
import { loadPortrait } from './portrait.js'
import { readThemes } from './project-themes.js'
import {
  buildReadFindPrompt, parseReadFind, pickSeed, seedLead, seedTopic, sameLink, shortQuote,
  type ReadFind, type Seed, type SeedKind, type Taste,
} from './read-find.js'

const ATTEMPTS = 3
export const BANK_SIZE = 3
const MODEL_MS = 22_000
const PAGE_MS = 6_000
const WEEK_MS = 7 * 24 * 60 * 60 * 1000

interface Past { title: string; url?: string | null; verdict: string | null; seed_text: string | null; seed_kind: string | null }
interface NoteRow { title: string | null; body: string | null; tags: string[] | null; source_reference?: { type?: string } | string | null }
interface ItemRow { content: string; lists: { title?: string } | { title?: string }[] | null }
interface ProjectRow { title?: string; description?: string | null; state?: string | null; metadata?: unknown }
interface Candidate { seed: Seed; find: ReadFind; verified: boolean }

export interface ReadFindPayload { id: string | null; title: string; why: string; url: string; lead: string; host: string }

function interleave(groups: Seed[][]): Seed[] {
  const out: Seed[] = []
  for (let i = 0; groups.some(g => i < g.length); i++) for (const g of groups) if (i < g.length) out.push(g[i])
  return out
}

/** Everything a seed could be, strongest kinds first, mixed across kinds. */
async function loadSeeds(supabase: SupabaseClient, userId: string): Promise<{ seeds: Seed[]; taste: Taste }> {
  const [notes, projectsRes, items, good, portrait] = await Promise.all([
    supabase.from('memories').select('title, body, tags, created_at, source_reference')
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(40),
    supabase.from('projects').select('title, description, state, metadata')
      .eq('user_id', userId).in('status', ['active', 'upcoming'])
      .order('last_active', { ascending: false }).limit(8),
    supabase.from('list_items').select('content, lists(title)')
      .eq('user_id', userId).in('status', ['pending', 'active', 'completed'])
      .order('created_at', { ascending: false }).limit(30),
    supabase.from('reading_queue').select('title').eq('user_id', userId).eq('resonance', 'good')
      .order('created_at', { ascending: false }).limit(6),
    loadPortrait(supabase, userId),
  ])

  // The picture of you: lines already proven to recur across their notes.
  const lineSeeds: Seed[] = (portrait?.lines ?? [])
    .map(l => l.name?.trim() ?? '')
    .filter(t => t && !isSensitive(t))
    .map(text => ({ kind: 'line' as const, text }))

  const noteSeeds: Seed[] = []
  for (const m of userSaid((notes.data ?? []) as NoteRow[])) {
    if (isElicitedAnswer(m.body) || isSensitive(`${m.title ?? ''} ${m.body ?? ''}`)) continue
    if (typeof m.source_reference === 'object' && m.source_reference?.type === 'spark') continue
    const text = shortQuote(m.body)
    if (text) noteSeeds.push({ kind: 'note', text })
  }

  const projectSeeds: Seed[] = []
  const projectRows = (projectsRes.data ?? []) as ProjectRow[]
  projectRows.sort((a, b) => (a.state === 'live' ? -1 : b.state === 'live' ? 1 : 0))
  for (const p of projectRows) {
    if (!p?.title || isSensitive(`${p.title} ${p.description ?? ''}`)) continue
    const threads = readThemes(p.metadata).map(t => t.text).join('; ')
    const context = [p.description?.slice(0, 240), threads && `Keep in mind: ${threads}`].filter(Boolean).join('. ')
    projectSeeds.push({ kind: 'project', text: p.title, context: context || undefined })
  }

  const listSeeds: Seed[] = []
  for (const i of (items.data ?? []) as unknown as ItemRow[]) {
    const content = (i.content ?? '').replace(/\s+/g, ' ').trim()
    if (!content || content.length > 90 || isSensitive(content)) continue
    const list = Array.isArray(i.lists) ? i.lists[0] : i.lists
    listSeeds.push({ kind: 'list', text: content, listTitle: list?.title })
  }

  const taste: Taste = { good: ((good.data ?? []) as { title: string | null }[]).map(r => r.title ?? '').filter(Boolean) }
  return { seeds: interleave([lineSeeds, projectSeeds, noteSeeds, listSeeds]), taste }
}

async function loadPast(supabase: SupabaseClient, userId: string): Promise<Past[]> {
  const { data, error } = await supabase.from('read_finds')
    .select('title, url, verdict, seed_text, seed_kind').eq('user_id', userId)
    .order('created_at', { ascending: false }).limit(100)
  return error ? [] : ((data ?? []) as Past[])
}

async function savedUrls(supabase: SupabaseClient, userId: string): Promise<string[]> {
  const { data } = await supabase.from('reading_queue').select('url').eq('user_id', userId).limit(300)
  return ((data ?? []) as { url: string | null }[]).map(r => r.url ?? '').filter(Boolean)
}

async function loadBank(supabase: SupabaseClient, userId: string): Promise<ReadFindPayload[]> {
  const { data, error } = await supabase.from('read_finds')
    .select('id, seed_kind, seed_text, title, why, url').eq('user_id', userId).is('verdict', null)
    .gte('created_at', new Date(Date.now() - WEEK_MS).toISOString())
    .order('created_at', { ascending: false }).limit(BANK_SIZE)
  if (error) return []
  const out: ReadFindPayload[] = []
  for (const r of (data ?? []) as { id: string; seed_kind: string; seed_text: string; title: string; why: string; url: string }[]) {
    try {
      const host = new URL(r.url).hostname.replace(/^www\./, '')
      const seed: Seed = { kind: (r.seed_kind as SeedKind) || 'note', text: r.seed_text || '' }
      out.push({ id: r.id, title: r.title, why: r.why, url: r.url, host, lead: seed.text ? seedLead(seed) : 'Picked from your notes' })
    } catch { /* a bad url is just not shown */ }
  }
  return out
}

async function store(supabase: SupabaseClient, userId: string, { seed, find }: Candidate): Promise<ReadFindPayload> {
  const row = { user_id: userId, seed_kind: seed.kind, seed_text: seed.text, title: find.title, why: find.why, url: find.url }
  let res = await supabase.from('read_finds').insert(row).select('id').maybeSingle()
  // Before 20261202 runs, a portrait-line seed breaks the CHECK; keep the find.
  if (res.error?.code === '23514') res = await supabase.from('read_finds').insert({ ...row, seed_kind: 'note' }).select('id').maybeSingle()
  return {
    id: (res.data as { id?: string } | null)?.id ?? null,
    ...find,
    lead: seedLead(seed),
    host: new URL(find.url).hostname.replace(/^www\./, ''),
  }
}

/** Resolves with the first verified candidate; if none verifies, the first unverified one; else null. */
function firstGood(tasks: Promise<Candidate | null>[]): Promise<Candidate | null> {
  return new Promise(resolve => {
    let left = tasks.length
    let fallback: Candidate | null = null
    if (left === 0) resolve(null)
    for (const t of tasks) {
      t.then(c => {
        if (c?.verified) resolve(c)
        else if (c && !fallback) fallback = c
      }, () => {}).finally(() => { if (--left === 0) resolve(fallback) })
    }
  })
}

interface Search { seeds: Seed[]; first: Promise<ReadFindPayload | null>; rest: Promise<void> }

/** Starts up to `attempts` searches in parallel. `first` is the answer; `rest` banks the others. */
async function startSearch(supabase: SupabaseClient, userId: string, avoid: string[] = [], attempts = ATTEMPTS): Promise<Search> {
  const [{ seeds, taste }, past, saved] = await Promise.all([
    loadSeeds(supabase, userId), loadPast(supabase, userId), savedUrls(supabase, userId),
  ])
  const pastForPrompt = [
    ...past.slice(0, 30).map(p => ({ title: p.title, verdict: p.verdict })),
    ...avoid.map(title => ({ title, verdict: 'dismissed' as string | null })),
  ]
  const used = past.slice(0, 30).map(p => p.seed_text ?? '').filter(Boolean)
  let lastKind = (past[0]?.seed_kind as SeedKind | undefined) ?? null
  const picked: Seed[] = []
  for (let i = 0; i < attempts; i++) {
    const tried = picked.map(s => s.text)
    const seed = pickSeed(seeds, [...used, ...tried], lastKind) ?? pickSeed(seeds, tried, lastKind)
    if (!seed) break
    picked.push(seed)
    lastKind = seed.kind
  }
  if (picked.length === 0) return { seeds: [], first: Promise.resolve(null), rest: Promise.resolve() }

  const taken = new Set<string>()
  const tasks = picked.map(async (seed): Promise<Candidate | null> => {
    const { find, reason } = parseReadFind(await askModel(buildReadFindPrompt(seed, pastForPrompt, taste), MODEL_MS))
    if (!find) { console.warn('[read-find] dropped:', reason, { seed: seed.text }); return null }
    // A page already found once (saved, waved off or still waiting) is never
    // found again under a new title.
    if (saved.some(u => sameLink(u, find.url)) || past.some(p => p.url && sameLink(p.url, find.url)) || pastForPrompt.some(p => p.title.toLowerCase() === find.title.toLowerCase())) return null
    const problem = await checkPage(find, PAGE_MS)
    if (!problem) return { seed, find, verified: true }
    console.warn('[read-find] page check:', problem, { url: find.url })
    // A real site that blocks bots is still a real article; a 404 or off-topic page isn't.
    const blocked = problem.startsWith('bot wall:') || problem.includes('403') || problem.includes('429')
    return blocked ? { seed, find, verified: false } : null
  })

  const first = firstGood(tasks).then(async c => {
    if (!c) return null
    taken.add(c.find.url)
    return store(supabase, userId, c)
  })
  const rest = (async () => {
    await first
    const done = await Promise.allSettled(tasks)
    let room = BANK_SIZE - (await loadBank(supabase, userId)).length
    for (const d of done) {
      if (room <= 0) break
      const c = d.status === 'fulfilled' ? d.value : null
      if (!c?.verified || [...taken].some(u => sameLink(u, c.find.url))) continue
      taken.add(c.find.url)
      await store(supabase, userId, c)
      room--
    }
  })().catch(e => console.warn('[read-find] banking failed:', e))

  return { seeds: picked, first, rest }
}

/** Used by the cron: one find, then the bank filled behind it. */
export async function generateAndStoreReadFind(supabase: SupabaseClient, userId: string, avoid: string[] = []): Promise<ReadFindPayload | null> {
  const s = await startSearch(supabase, userId, avoid)
  const find = await s.first
  await s.rest
  return find
}

/** Fills the bank up to BANK_SIZE. Returns whether anything was added. */
export async function prebakeReadFindIfNeeded(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const room = BANK_SIZE - (await loadBank(supabase, userId)).length
  if (room <= 0) return false
  const s = await startSearch(supabase, userId, [], Math.min(ATTEMPTS, room + 1))
  const find = await s.first
  await s.rest
  return !!find
}

export async function handleReadFind(req: VercelRequest, res: VercelResponse, supabase: SupabaseClient, userId: string) {
  if (req.method === 'GET') {
    const finds = await loadBank(supabase, userId)
    return res.status(200).json({ finds, find: finds[0] ?? null })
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
  const search = await startSearch(supabase, userId, avoid)
  waitUntil(search.rest)

  // NDJSON: what it's reading around goes out at once, so the wait shows
  // their own words; the find follows on the next line.
  res.status(200)
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Accel-Buffering', 'no')
  res.write(`${JSON.stringify({ seeking: search.seeds.map(seedTopic) })}\n`)
  const find = await search.first.catch(() => null)
  res.end(`${JSON.stringify({ find })}\n`)
  return undefined
}
