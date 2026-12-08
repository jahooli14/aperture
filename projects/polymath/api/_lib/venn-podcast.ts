/**
 * Venn Podcast Studio — on-demand two-voice audio episodes tailored to the
 * intersection of the listener's projects, notes, reading, and taste.
 *
 * Route: `utilities?resource=venn-podcast`
 *   GET                → { available, episodes: VennEpisodeView[] }
 *   GET ?id=<uuid>     → { available, episode: VennEpisodeView | null }
 *   POST { mode, length?, project_id?, project_ids?, prompt? }
 *                      → creates + brews an episode, returning the finished view
 *   DELETE ?id=<uuid>  → deletes an episode and its audio object
 *
 * Audio lives in the private `voice` bucket under `<user_id>/venn/<id>.wav`.
 * The last KEEP_AUDIO_EPISODES keep their audio in storage; older episodes keep
 * their title, summary, threads, outside_lens, carry, and script forever.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { SupabaseClient } from '@supabase/supabase-js'
import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { PLAIN_ENGLISH_RULES } from './plain-english.js'
import { cleanLine, HOSTS, type WalkTurn, type Who } from './walk-script.js'
import { speakScript } from './walk-tts.js'
import { userSaid } from './corpus-provenance.js'
import { isSensitive } from './sensitive.js'
import { VOICE_BUCKET } from './voice-audio.js'

export type VennMode = 'venn' | 'project' | 'weekly' | 'custom'
export type VennLength = 'quick' | 'deep'
export type VennStatus = 'making' | 'ready' | 'failed'

interface EpisodeRow {
  id: string
  mode: VennMode
  length: VennLength
  status: VennStatus
  stage: string | null
  title: string | null
  summary: string | null
  threads: string[] | null
  outside_lens: string | null
  carry: string | null
  project_id: string | null
  prompt: string | null
  audio_path: string | null
  seconds: number | null
  error: string | null
  created_at: string
  updated_at: string
}

const SIGNED_FOR_S = 3600
const MAKING_STALE_MS = 4 * 60_000
const KEEP_AUDIO_EPISODES = 12
const TOTAL_BUDGET_MS = 240_000
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MODES = new Set<VennMode>(['venn', 'project', 'weekly', 'custom'])

const SELECT_COLS =
  'id, mode, length, status, stage, title, summary, threads, outside_lens, carry, project_id, prompt, audio_path, seconds, error, created_at, updated_at'

function notSetUp(error: { code?: string } | null | undefined): boolean {
  return ['42P01', 'PGRST205', '42703', 'PGRST204'].includes(error?.code ?? '')
}

async function signed(supabase: SupabaseClient, path: string | null): Promise<string | null> {
  if (!path) return null
  const { data } = await supabase.storage.from(VOICE_BUCKET).createSignedUrl(path, SIGNED_FOR_S)
  return data?.signedUrl ?? null
}

async function toView(supabase: SupabaseClient, row: EpisodeRow) {
  const stale = row.status === 'making' && Date.now() - Date.parse(row.updated_at) > MAKING_STALE_MS
  const status: VennStatus = stale ? 'failed' : row.status
  const url = status === 'ready' && row.audio_path ? await signed(supabase, row.audio_path) : null
  return {
    id: row.id,
    mode: row.mode,
    length: row.length,
    status,
    stage: status === 'making' ? (row.stage ?? 'gathering') : null,
    title: row.title,
    summary: row.summary,
    threads: Array.isArray(row.threads) ? row.threads.filter((t): t is string => typeof t === 'string') : [],
    outside_lens: row.outside_lens,
    carry: row.carry,
    project_id: row.project_id,
    prompt: row.prompt,
    seconds: row.seconds,
    url,
    audio_expired: status === 'ready' && !row.audio_path,
    error: status === 'failed' ? (stale ? 'Timed out while brewing — tap to try again.' : row.error) : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

interface CorpusBundle {
  focusProjects: { id: string; title: string; stage: string; description: string; waiting: string | null; lastCloseout: string | null }[]
  otherProjects: { id: string; title: string; stage: string; description: string }[]
  recentNotes: { title: string; body: string; created_at: string }[]
  olderNotes: { title: string; body: string; created_at: string }[]
  taste: string[]
  reading: string[]
  pastEpisodes: { title: string; threads: string[]; carry: string | null; outside_lens: string | null }[]
}

async function gatherCorpus(
  supabase: SupabaseClient,
  userId: string,
  mode: VennMode,
  projectId: string | null,
  projectIds: string[],
): Promise<CorpusBundle> {
  const twoWeeksAgo = new Date(Date.now() - 14 * 86_400_000).toISOString()
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000).toISOString()

  const [projectsRes, recentNotesRes, olderNotesRes, tasteRes, readingRes, pastRes] = await Promise.all([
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
      .in('status', ['reading', 'completed'])
      .order('updated_at', { ascending: false })
      .limit(6),
    supabase
      .from('venn_episodes')
      .select('title, threads, carry, outside_lens')
      .eq('user_id', userId)
      .eq('status', 'ready')
      .order('created_at', { ascending: false })
      .limit(10),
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
      lastCloseout: p.last_closeout_text ? p.last_closeout_text.slice(0, 180) : null,
    }
  }

  const formatted = rawProjects.map(formatProj)
  const focusProjects = targetIds.size > 0
    ? formatted.filter(p => targetIds.has(p.id))
    : formatted.filter(p => p.stage === 'active' || p.stage === 'build').slice(0, 6)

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
    threads?: string[] | null
    carry?: string | null
    outside_lens?: string | null
  }[])
    .filter(e => e.title || e.carry)
    .map(e => ({
      title: e.title ?? 'Untitled',
      threads: Array.isArray(e.threads) ? e.threads : [],
      carry: e.carry?.trim() || null,
      outside_lens: e.outside_lens?.trim() || null,
    }))

  return { focusProjects, otherProjects, recentNotes, olderNotes, taste, reading, pastEpisodes }
}

function buildVennPrompt(
  mode: VennMode,
  length: VennLength,
  corpus: CorpusBundle,
  customPrompt: string | null,
): string {
  const isDeep = length === 'deep'
  const targetWords = isDeep ? 1350 : 720
  const turnRange = isDeep ? '50 to 66 turns' : '26 to 36 turns'
  const minutesLabel = isDeep ? '7-to-9-minute deep dive' : '4-to-5-minute walk'

  const modeDirective: Record<VennMode, string> = {
    venn: `MODE: MIDDLE OF THE VENN. Find the sharpest, non-obvious thread linking 2 to 3 seemingly unrelated things from their projects, notes, and taste. Do NOT pick the most obvious pairing — surface a hidden pattern they haven't named yet.`,
    project: `MODE: UNSTICK A PROJECT. Focus squarely on the FOCUS PROJECT below. Collide it with 1–2 unrelated pieces of their taste or older notes, and attack the real-world friction honestly (time, mess, setup, perfectionism) to find a surprising, low-friction way forward.`,
    weekly: `MODE: THIS WEEK'S SYNTHESIS. Weave together what they captured, worked on, and read recently. Spot the recurring question or contradiction they've been circling without realising it, and test it against an older note or favourite.`,
    custom: `MODE: BUILT AROUND ONE IDEA. Start from this: "${customPrompt ?? 'Connect the selected projects'}". It may be a request, or a thought the app showed them. Build the episode around it, pulling in their notes and taste for concrete friction.`,
  }

  const focusBlock = corpus.focusProjects
    .map(p => `- ${p.title} [${p.stage}]${p.description ? `: ${p.description}` : ''}${p.waiting ? ` (waiting on: ${p.waiting})` : ''}${p.lastCloseout ? ` | last stopped at: ${p.lastCloseout}` : ''}`)
    .join('\n')

  const otherBlock = corpus.otherProjects
    .map(p => `- ${p.title} [${p.stage}]${p.description ? `: ${p.description}` : ''}`)
    .join('\n')

  const recentNotesBlock = corpus.recentNotes
    .map(n => `- "${n.title}": ${n.body}`)
    .join('\n')

  const olderNotesBlock = corpus.olderNotes
    .map(n => `- "${n.title}" (earlier): ${n.body}`)
    .join('\n')

  const tasteBlock = corpus.taste.map(t => `- ${t}`).join('\n')
  const readingBlock = corpus.reading.map(r => `- ${r}`).join('\n')
  const pastBlock = corpus.pastEpisodes
    .map(e => `- "${e.title}"${e.threads.length ? ` (${e.threads.join(', ')})` : ''}${e.outside_lens ? ` | lens: ${e.outside_lens}` : ''}${e.carry ? ` | takeaway already used: "${e.carry}"` : ''}`)
    .join('\n')
  const pastCarries = corpus.pastEpisodes.map(e => e.carry).filter((c): c is string => !!c)

  return `Write a sharp ${minutesLabel} two-voice audio episode. It is a WINDOW INTO ONE MAKER'S WORLD, made so a curious stranger would enjoy it as much as the maker would. The maker will listen, and so might their friends. Two hosts, ${HOSTS.A} and ${HOSTS.B}, use this one person's real projects, notes and taste as the case study for a question anyone who makes things has run into.

${modeDirective[mode]}

${focusBlock ? `FOCUS PROJECTS:\n${focusBlock}\n` : ''}
${otherBlock ? `OTHER PROJECTS IN THEIR WORLD:\n${otherBlock}\n` : ''}
${recentNotesBlock ? `RECENT THOUGHTS & NOTES:\n${recentNotesBlock}\n` : ''}
${olderNotesBlock ? `OLDER NOTES (use to challenge or contrast with their current self):\n${olderNotesBlock}\n` : ''}
${tasteBlock ? `4–5★ TASTE (books, films, music, art they love):\n${tasteBlock}\n` : ''}
${readingBlock ? `RECENT READING:\n${readingBlock}\n` : ''}
${pastBlock ? `PAST EPISODES ALREADY MADE (do NOT repeat these angles, lenses, OR takeaway formats):\n${pastBlock}\n` : ''}

WHO IT'S FOR — A STRANGER CAN FOLLOW IT:
- Talk to the audience, not just the maker. Call the maker "they" or "our maker" (never invent a name). Only now and then turn to them directly as "you".
- Assume the listener has never heard of any of these projects. The first time a project, note or favourite comes up, say what it is in one plain line ("they're writing a novel about a man who gets off the internet").
- Every specific needs a door out. Tie each one to something most people have felt: putting off the thing you care about most, loving work you'd never make yourself, a hobby that quietly became a chore. The specific is the window; the shared feeling is why a stranger keeps listening.
- Pick the angle a friend would tell someone else about at dinner, not the one that only makes sense from inside their head.

NOT AN ECHO CHAMBER:
- No flattery, no wonder at how interesting they are. Bad: "What a fascinating mind — the way they connect things is incredible." Good: "Honestly, this is the most normal thing in the world. Everyone has a project they only talk about."
- Say plainly when something is ordinary, when a habit looks like avoidance, or when an idea has been done before. Then say what would make it theirs.
- The hosts disagree for real at least twice, and one of them wins at least once.
- Treat the maker's taste as evidence, not as a mirror to admire.

HOST VOICES:
- ${HOSTS.A}: the tactile maker. Concrete, physical, impatient with theory. "Okay, but what does the ten-minute version look like tonight?"
- ${HOSTS.B}: the friendly skeptic and pattern-spotter. Finds where what they love and what they avoid don't match. "Wait, why does it need X before it can start?"

OUTSIDE LENS:
- Bring in ONE real, well-known practice, person or work from a different field (printmaking, film editing, jazz, cooking, sport, architecture) that a stranger could look up. It should make the question bigger than this one person.
- Never invent studies, statistics, quotes or dates.

EPISODE ARC (${turnRange}, target ~${targetWords} words total):
1. THE HOOK: Open on the question everyone recognises, shown through one concrete thing from this person's world. No welcome, no show name, no "today we're talking about".
2. THE WINDOW: Say in plain lines what they're making and what keeps coming back in their notes and taste, so a stranger is caught up.
3. THE FRICTION: ${HOSTS.B} names the tension; ${HOSTS.A} pushes back with something physical.
4. THE OUTSIDE LENS: The real practice from another field, and what it does to the question. Try it on their actual project.${isDeep ? '\n5. GOING DEEPER: What breaks if they actually try this? What would they have to give up? Where does the outside lens stop fitting?' : ''}
${isDeep ? '6' : '5'}. THE TAKEAWAY (final 2–4 turns): ONE concrete thing to try or notice in under 15 minutes (under 22 words), said so any listener could try their own version.
   - VARIETY RULE FOR THE TAKEAWAY: Pick a genuinely fresh sensory or physical format — e.g. take one photo of a specific texture or shadow, record a 30-second voice rant, sketch one rough shape with zero words, listen to one track with a specific question in mind, notice one physical detail on your walk, rearrange an object on your desk, ask a friend one unexpected question, or deliberately leave one thing unfinished.
   - NEVER default to "write three sentences on a scrap of paper" or repeat any medium/action already used in PAST EPISODES${pastCarries.length ? ` (already used: ${pastCarries.slice(0, 5).map(c => `"${c}"`).join('; ')})` : ''}.

DELIVERY RULES:
- Natural speech with contractions, mostly 14 to 30 words a turn.
- Never say "the app", "the corpus", "this episode", "the Venn" or "notes app".
- No stage directions, no sound effects, no brackets.
- For anything about the maker's life, projects or notes, ONLY use what is written above. Never invent notes or projects.

${PLAIN_ENGLISH_RULES}

Reply with JSON only:
{
  "title": "5–9 word title a stranger would click on, about the shared question, not a project name",
  "summary": "1–2 plain sentences a stranger could read: whose world, and the question everyone has",
  "threads": ["2 to 4 short labels of the exact projects/taste/notes connected"],
  "outside_lens": "One plain-English sentence naming the outside craft principle brought in",
  "carry": "The one thing to try (under 22 words), matching the final turn, doable by any listener",
  "turns": [{"who": "A", "line": "..."}, {"who": "B", "line": "..."}]
}`
}

interface ParsedVennScript {
  title: string
  summary: string
  threads: string[]
  outside_lens: string | null
  carry: string
  turns: WalkTurn[]
}

const WORDS = (s: string) => s.split(/\s+/).filter(Boolean).length

function parseVennJson(rawText: string, maxTurns: number): ParsedVennScript | null {
  const stripped = rawText.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').trim()
  let parsed: Record<string, unknown> | null = null
  try {
    parsed = JSON.parse(stripped) as Record<string, unknown>
  } catch {
    const m = stripped.match(/\{[\s\S]*\}/)
    if (m) {
      try {
        parsed = JSON.parse(m[0]) as Record<string, unknown>
      } catch {
        return null
      }
    }
  }
  if (!parsed || !Array.isArray(parsed.turns)) return null

  const rawTurns: WalkTurn[] = []
  for (const t of (parsed.turns as unknown[]).slice(0, maxTurns)) {
    const o = (t ?? {}) as { who?: unknown; line?: unknown; speaker?: unknown; text?: unknown }
    const whoRaw = String(o.who ?? o.speaker ?? '').trim().toUpperCase()
    const who: Who | null =
      whoRaw === 'A' || whoRaw === HOSTS.A.toUpperCase()
        ? 'A'
        : whoRaw === 'B' || whoRaw === HOSTS.B.toUpperCase()
          ? 'B'
          : null
    const line = typeof (o.line ?? o.text) === 'string' ? cleanLine(String(o.line ?? o.text)) : ''
    if (!who || !line) continue
    const clipped = WORDS(line) > 75 ? line.split(/\s+/).slice(0, 75).join(' ') : line
    rawTurns.push({ who, line: clipped })
  }

  // Repair consecutive same-speaker turns so voices always alternate cleanly
  const turns: WalkTurn[] = []
  for (const t of rawTurns) {
    const prev = turns[turns.length - 1]
    const who: Who = prev && prev.who === t.who ? (prev.who === 'A' ? 'B' : 'A') : t.who
    turns.push({ who, line: t.line })
  }

  if (turns.length < 10) return null

  const title = typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim().slice(0, 120) : 'From the middle of your Venn'
  const summary = typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 320) : ''
  const threads = Array.isArray(parsed.threads)
    ? parsed.threads.filter((x): x is string => typeof x === 'string' && !!x.trim()).map(x => x.trim().slice(0, 60)).slice(0, 5)
    : []
  const outside_lens = typeof parsed.outside_lens === 'string' && parsed.outside_lens.trim() ? parsed.outside_lens.trim().slice(0, 220) : null
  const carry = typeof parsed.carry === 'string' && parsed.carry.trim()
    ? cleanLine(parsed.carry).slice(0, 200)
    : turns[turns.length - 1].line

  const last = turns[turns.length - 1]
  if (!last.line.toLowerCase().includes(carry.toLowerCase().slice(0, 24))) {
    turns.push({ who: last.who === 'A' ? 'B' : 'A', line: carry })
  }

  return { title, summary, threads, outside_lens, carry, turns }
}

async function pruneOldAudio(supabase: SupabaseClient, userId: string) {
  const { data } = await supabase
    .from('venn_episodes')
    .select('id, audio_path')
    .eq('user_id', userId)
    .eq('status', 'ready')
    .not('audio_path', 'is', null)
    .order('created_at', { ascending: false })
    .range(KEEP_AUDIO_EPISODES, KEEP_AUDIO_EPISODES + 50)

  const old = (data ?? []) as { id: string; audio_path: string | null }[]
  if (!old.length) return
  const paths = old.map(o => o.audio_path).filter((p): p is string => !!p)
  if (paths.length) await supabase.storage.from(VOICE_BUCKET).remove(paths)
  await supabase
    .from('venn_episodes')
    .update({ audio_path: null })
    .eq('user_id', userId)
    .in('id', old.map(o => o.id))
}

export async function handleVennPodcast(
  req: VercelRequest,
  res: VercelResponse,
  supabase: SupabaseClient,
  userId: string,
) {
  if (req.method === 'GET') {
    const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : ''
    if (rawId) {
      if (!UUID_RE.test(rawId)) return res.status(400).json({ error: 'bad episode id' })
      const { data, error } = await supabase
        .from('venn_episodes')
        .select(SELECT_COLS)
        .eq('user_id', userId)
        .eq('id', rawId)
        .maybeSingle()
      if (notSetUp(error)) return res.status(200).json({ available: false, episode: null })
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({
        available: true,
        episode: data ? await toView(supabase, data as EpisodeRow) : null,
      })
    }

    const { data, error } = await supabase
      .from('venn_episodes')
      .select(SELECT_COLS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20)
    if (notSetUp(error)) return res.status(200).json({ available: false, episodes: [] })
    if (error) return res.status(500).json({ error: error.message })
    const rows = (data ?? []) as EpisodeRow[]
    const episodes = await Promise.all(rows.map(r => toView(supabase, r)))
    return res.status(200).json({ available: true, episodes })
  }

  if (req.method === 'DELETE') {
    const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : ''
    if (!UUID_RE.test(rawId)) return res.status(400).json({ error: 'bad episode id' })
    const { data } = await supabase
      .from('venn_episodes')
      .select('audio_path')
      .eq('user_id', userId)
      .eq('id', rawId)
      .maybeSingle()
    const path = (data as { audio_path?: string | null } | null)?.audio_path
    if (path) await supabase.storage.from(VOICE_BUCKET).remove([path]).catch(() => {})
    const { error } = await supabase.from('venn_episodes').delete().eq('user_id', userId).eq('id', rawId)
    if (error) return res.status(500).json({ error: error.message })
    return res.status(200).json({ deleted: true })
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'GET, POST, or DELETE' })

  const body = (req.body ?? {}) as {
    mode?: string
    length?: string
    project_id?: string | null
    project_ids?: string[]
    prompt?: string | null
  }

  const mode: VennMode = MODES.has(body.mode as VennMode) ? (body.mode as VennMode) : 'venn'
  const length: VennLength = body.length === 'deep' ? 'deep' : 'quick'
  const projectId = typeof body.project_id === 'string' && UUID_RE.test(body.project_id) ? body.project_id : null
  const projectIds = Array.isArray(body.project_ids)
    ? body.project_ids.filter((id): id is string => typeof id === 'string' && UUID_RE.test(id)).slice(0, 4)
    : []
  const customPrompt = typeof body.prompt === 'string' && body.prompt.trim() ? body.prompt.trim().slice(0, 300) : null

  // Guard: prevent accidental double-taps from brewing two episodes at once.
  const { data: activeMaking, error: checkErr } = await supabase
    .from('venn_episodes')
    .select(SELECT_COLS)
    .eq('user_id', userId)
    .eq('status', 'making')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (notSetUp(checkErr)) return res.status(200).json({ available: false })
  if (activeMaking) {
    const row = activeMaking as EpisodeRow
    if (Date.now() - Date.parse(row.updated_at) <= MAKING_STALE_MS) {
      return res.status(200).json({ available: true, already_making: true, episode: await toView(supabase, row) })
    }
    // Mark stale row as failed before starting a fresh one
    await supabase
      .from('venn_episodes')
      .update({ status: 'failed', error: 'Timed out while brewing.', updated_at: new Date().toISOString() })
      .eq('id', row.id)
  }

  const started = Date.now()
  const deadline = started + TOTAL_BUDGET_MS
  const trace: string[] = []

  const { data: inserted, error: insertErr } = await supabase
    .from('venn_episodes')
    .insert({
      user_id: userId,
      mode,
      length,
      status: 'making',
      stage: 'gathering',
      project_id: projectId,
      prompt: customPrompt,
    })
    .select(SELECT_COLS)
    .single()

  if (insertErr || !inserted) {
    return res.status(500).json({ error: insertErr?.message ?? 'Could not start episode' })
  }

  const episodeId = (inserted as EpisodeRow).id
  const updateRow = (fields: Record<string, unknown>) =>
    supabase
      .from('venn_episodes')
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq('id', episodeId)

  try {
    const corpus = await gatherCorpus(supabase, userId, mode, projectId, projectIds)
    trace.push(`corpus: ${corpus.focusProjects.length} focus, ${corpus.recentNotes.length} recent notes, ${corpus.olderNotes.length} older, ${corpus.taste.length} taste`)

    await updateRow({ stage: 'writing' })
    const prompt = buildVennPrompt(mode, length, corpus, customPrompt)
    const maxTurns = length === 'deep' ? 74 : 44

    let parsed: ParsedVennScript | null = null
    for (let attempt = 1; attempt <= 2; attempt++) {
      const left = deadline - Date.now()
      if (left < 50_000) break
      const raw = await generateText(prompt, {
        model: MODELS.FLASH,
        responseFormat: 'json',
        thinkingLevel: 'minimal',
        maxTokens: length === 'deep' ? 8192 : 4096,
        timeoutMs: Math.min(45_000, left - 35_000),
      })
      parsed = parseVennJson(raw, maxTurns)
      if (parsed) break
      trace.push(`script attempt ${attempt} unreadable`)
    }
    if (!parsed) throw new Error('Could not shape a clean script — try again in a moment.')

    await updateRow({
      stage: 'recording',
      title: parsed.title,
      summary: parsed.summary,
      threads: parsed.threads,
      outside_lens: parsed.outside_lens,
      carry: parsed.carry,
    })

    const { wav, seconds, model } = await speakScript(parsed.turns, deadline - Date.now(), trace)

    await updateRow({ stage: 'uploading' })
    const path = `${userId}/venn/${episodeId}.wav`
    const { error: upErr } = await supabase.storage
      .from(VOICE_BUCKET)
      .upload(path, wav, { contentType: 'audio/wav', upsert: true })
    if (upErr) throw new Error(`Audio upload failed: ${upErr.message}`)

    const { data: readyRow, error: readyErr } = await supabase
      .from('venn_episodes')
      .update({
        status: 'ready',
        stage: null,
        audio_path: path,
        seconds: Math.round(seconds),
        script: { turns: parsed.turns, model },
        error: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', episodeId)
      .select(SELECT_COLS)
      .single()

    if (readyErr || !readyRow) throw new Error(readyErr?.message ?? 'Could not finalise episode')

    await pruneOldAudio(supabase, userId).catch(() => {})
    return res.status(200).json({ available: true, episode: await toView(supabase, readyRow as EpisodeRow), trace })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error('[venn-podcast]', message, trace.join(' | '))
    const { data: failedRow } = await supabase
      .from('venn_episodes')
      .update({ status: 'failed', stage: null, error: message.slice(0, 400), updated_at: new Date().toISOString() })
      .eq('id', episodeId)
      .select(SELECT_COLS)
      .single()
    return res.status(200).json({
      available: true,
      episode: failedRow ? await toView(supabase, failedRow as EpisodeRow) : null,
      error: message,
      trace,
    })
  }
}
