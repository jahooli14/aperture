/**
 * The mull channel: questions that bring a revelation, built from the
 * whole corpus.
 *
 * The rebuild's one idea: a revelation is something the person already
 * knows and has never said, and it only shows when things they captured
 * apart are put side by side. The old channel grounded every question in
 * ONE row and checked it by regex, so it could only ever read a note back
 * with a question mark on the end -- live: "What is 'a piece they need to
 * create'?". Honest, and empty.
 *
 * Three steps now:
 *
 *   1. DRAFT. Flash reads the whole corpus and proposes up to four
 *      candidates, each built on two or more rows, cited by ref with
 *      verbatim quotes.
 *   2. GATE. mull.ts checks honesty only: every quote really in its row,
 *      every name/number/date in the question present in the cited rows,
 *      plain voice, not yes/no. Nothing about taste.
 *   3. JUDGE. One call reads each survivor against its FULL evidence rows
 *      and scores revelation, truth, specificity and answerability --
 *      harshly. Only what the judge ships, ships.
 *
 * Up to three per run: one to show, two banked behind it, so "ask me
 * something else" is instant and free most of the time.
 *
 * Everything reports into the trace, which `bake?explain=1` prints: every
 * candidate with its evidence, every gate rejection by name, every judge
 * score with its reason.
 */

import { readThemes } from './project-themes.js'
import { readSeason, leadsWithFun, tellsToStartNow, type Season, type SeasonProject } from './season.js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { generateText } from './gemini-chat.js'
import { parseModelJson } from './schemas.js'
import { repeatsAFact, fetchShownSparkTexts } from './fact-repeat.js'
import { echoesRecent, fetchRecentSparkTexts, fetchRecentSparkProjectIds, fetchRecentSparkSubjectIds, fetchLastShownProjectId } from './spark-echo.js'
import { SPARK_CORRECTION_TAG, isAppAuthored, isElicitedAnswer } from './corpus-provenance.js'
import { isSensitive } from './sensitive.js'
import { loadCorpus, normaliseTitle, type Corpus, type CorpusRow } from './mull-corpus.js'
import { checkCandidate, crossingDepth, CROSSING_BONUS, TRIFECTA_BONUS, slotOf, orderBySlots, type Slot, judgePercent, judgeRank, pickSeeds, pickLinePairs, claimSentence, parseJudgeScores, type Candidate, type Grounded, type JudgeScore } from './mull.js'
import { draftPrompt, judgePrompt } from './mull-prompts.js'
import { checkFactSafely, checkFactsBatchSafely } from './fact-check.js'
import { repairTake } from './fact-repair.js'
import { loadPortrait, type Portrait } from './portrait.js'
import { MODELS } from './models.js'
import { loadFormStats, loadLandedLines } from './carry-signal.js'
import { readForm, varyForms, circlesOf, sourceOf, touchesProject, formPenalty, ONE_CIRCLE_PENALTY, LIVE_BONUS, MAX_LIFT, type TakeForm } from './take-form.js'
import { shapeOf, shapePenalty, freshShapes, shapesForDraft, type AskedShape } from './take-shape.js'
import { loadSpotlight, type Spotlight } from './spotlight-load.js'

/**
 * Four days.
 *
 * The whole value of a mull is that it gets to sit -- you read it, you
 * don't answer it, and three days later on a walk the answer turns up.
 */
export const SHELF_LIFE_HOURS = 96

/** One to show, two banked behind it. */
const QUESTIONS_PER_RUN = 3
/** Single full-corpus draft per bake: sending the entire ~17k-token notebook
 *  twice in parallel doubles input spend for marginal variety gain. */
const PARALLEL_DRAFT_MIN_MS = Number.POSITIVE_INFINITY
const PARALLEL_CALLS = 1
const CANDIDATES_PER_CALL = 4

/** Candidates per draft call; the judge sees all that pass the gates. */
const CANDIDATES_PER_RUN = 4

/** Flash throughout. Pro was tried in the rebuild and pulled: too slow
 *  for a reroll someone is waiting on, several times the cost, and Flash
 *  is close to as good here.
 *
 *  Both calls run at `low`, which on this model means NO hidden thinking
 *  (measured: 0 thinking tokens). The old draft ran at `medium` and took
 *  ~24s, almost all of it hidden reasoning before a word of the answer.
 *  The draft reasons in the open instead -- `noticing` and `doubt` per
 *  candidate. `minimal` is not supported on this model: it 400s. */
const MODEL = MODELS.FLASH

/**
 * The whole run -- history, corpus, draft, judge -- inside ten seconds,
 * the owner's ceiling. Measured on a corpus this size (~17k input tokens):
 * corpus ~2.5s, draft 2.6-5.2s, judge ~1.5s. Each call gets whatever the
 * budget has left; a judge with no time left is skipped, and the draft's
 * first honest candidate ships alone.
 */
export const TOTAL_BUDGET_MS = 10_000
/** "Ask me something else" with an empty bank. Kept below PARALLEL_DRAFT_MIN_MS
 *  so a live press runs ONE fast draft call (~6-9s) instead of waiting on the
 *  slowest of four parallel drafts + eight-candidate judge + four fact checks.
 *  Background topup-bank refills the bank right after. 17s leaves the fact
 *  check room: at 14s it was skipped or aborted on two taps in two (Dec 2026). */
export const LIVE_BUDGET_MS = 17_000
/** The nightly bake and the cron retire-and-rebake have nobody waiting on
 *  them, so they get room to finish: the draft is the slow part and a bigger
 *  corpus plus a season made it miss ten seconds. The reroll button keeps
 *  the ten-second ceiling. Vercel's limit for the route is 90s. */
export const NIGHTLY_BUDGET_MS = 30_000
/** The judge needs about this long; below it, it isn't started. */
const MIN_JUDGE_MS = 1_200
/** Left for everything after the judge: gates, ranking, the insert. */
const TAIL_MS = 300

/** Every `sparks.type` this channel can write. A runtime array rather than
 *  a bare union because `sparks_type_check` has to list the same values.
 *  `spark-type-schema.test.ts` checks this against the migration. */
export const SPARK_TYPES_WRITTEN = ['mull'] as const

export type SparkType = (typeof SPARK_TYPES_WRITTEN)[number]

export interface BakedSpark {
  type: SparkType
  text: string
  project_id: string | null
  expires_at: string
  /** What they would do differently once they've answered. Stored so a
   *  question that shipped can be diagnosed afterwards. */
  stake?: string
  /** The first row the question was built on -- a real project / memory /
   *  fragment / list_item / article id -- so the next run can avoid it. */
  subject_id?: string
  subject_kind?: string
  /** Every row the question was built on, by plain title -- what was put
   *  next to what. Shown under the question. */
  sources?: { kind: string; title: string; at?: string }[]
  /** The judge's backing, 0-100 (mean of its four scores). Absent when unjudged. */
  score?: number
  /** Written now, shown later. */
  banked?: boolean
  /** Which of the four forms (take-form.ts); `sparks.form`. */
  form?: TakeForm
}

/** Why a run produced what it did. See the header. */
export type MullTrace = string[]

export interface EchoContext {
  recentTexts: string[]
  /** Every take shown in the last month, for the repeated-fact check. */
  shownTexts?: string[]
  /** Projects a recent question was already about, by id. */
  recentProjectIds?: Set<string>
  /** The project of the last take shown (spark-echo.ts); the live one
   *  gets no head start two takes running. */
  lastShownProjectId?: string | null
  /** Rows a recent question was built on, by id. */
  recentSubjectIds?: Set<string>
  /** Questions this person actually answered, and what they said back. */
  resonance: string
  /** Premises earlier questions got wrong. Context, never corpus. */
  corrections: string
  /** Takes they tapped "no" on, verbatim. The judge reads these. */
  saidNo?: string[]
  /** The picture of them (portrait.ts), by row id. */
  lines?: { name: string; rowIds: string[]; touchesProject?: boolean }[]
  /** Where they are now; see loadFocus. */
  focus?: string
  /** Their own words about what they want from takes (Settings). */
  brief?: string
  /** The project they're working on, for the crossing (mull.ts). */
  live?: { id: string; title: string } | null
  /** What matters this stretch (season.ts): the main project, the others, the date. */
  season?: Season | null
  /** This week's spotlight idea (spotlight.ts); one draft leans on it. */
  spotlight?: Spotlight | null
}

/**
 * What has actually landed with THIS person, and what hasn't.
 *
 * `sparks.response_memory_id` is set only when a question got a real voice
 * answer, and that answer is a row in `memories`. Generic advice about what
 * makes a good question is worth much less than six examples of the ones
 * that worked on them.
 */
async function loadResonance(supabase: SupabaseClient, userId: string): Promise<string> {
  const [{ data: answered }, { data: ignored }, { data: tapped, error: tapErr }, breakthroughs] = await Promise.all([
    supabase
      .from('sparks')
      .select('text, response_memory_id')
      .eq('user_id', userId)
      .not('response_memory_id', 'is', null)
      .order('answered_at', { ascending: false })
      .limit(6),
    supabase
      .from('sparks')
      .select('text')
      .eq('user_id', userId)
      .not('shown_at', 'is', null)
      .is('response_memory_id', null)
      // A bare yes / no / sort of leaves no memory but is an answer, not a miss.
      .is('answered_at', null)
      .lt('expires_at', new Date().toISOString())
      .order('shown_at', { ascending: false })
      .limit(6),
    // A bare tap on a take: yes, no or sort of, with nothing said. The
    // cheapest answer there is, and the most common -- a "no" is a take
    // that was wrong about them, which the next draft should know.
    // `stance` arrives with 20261004_spark_stance.sql; before that this
    // query fails and is simply left out.
    supabase
      .from('sparks')
      .select('text, stance')
      .eq('user_id', userId)
      .not('answered_at', 'is', null)
      .is('response_memory_id', null)
      .order('answered_at', { ascending: false })
      .limit(8),
    loadLandedLines(supabase, userId),
  ])

  const memoryIds = (answered ?? []).map((s: any) => s.response_memory_id).filter(Boolean)
  const replies = new Map<string, string>()
  if (memoryIds.length > 0) {
    const memoriesRes = await supabase
      .from('memories')
      .select('id, body')
      .eq('user_id', userId)
      .in('id', memoryIds)
    if (memoriesRes.error) {
      console.warn('[mull] could not read past answers:', memoriesRes.error.message)
    }
    for (const m of memoriesRes.data ?? []) {
      if (typeof (m as any).body === 'string') replies.set((m as any).id, (m as any).body)
    }
  }

  const landed = (answered ?? [])
    .map((s: any) => {
      const reply = replies.get(s.response_memory_id)
      return reply ? `  Shown: "${s.text}"\n  They said back: "${reply.slice(0, 400)}"` : null
    })
    .filter(Boolean)

  const missed = (ignored ?? []).map((s: any) => `  - "${s.text}"`)
  const taps = tapErr ? [] : tapLines(tapped ?? [])
  if (landed.length === 0 && missed.length === 0 && taps.length === 0 && breakthroughs.length === 0) return ''

  return `
${breakthroughs.length > 0 ? `THESE LANDED -- they marked each one a breakthrough, the strongest sign there is. Do more of what they did, never the same subject twice:\n${breakthroughs.join('\n')}\n\n` : ''}${landed.length > 0 ? `THESE ONES WORKED — they stopped and answered out loud:\n${landed.join('\n\n')}\n` : ''}${missed.length > 0 ? `\nTHESE ONES DIDN'T — read, and left to expire without a word:\n${missed.join('\n')}\n` : ''}${taps.length > 0 ? `\nTHEY TAPPED AN ANSWER, NO WORDS. "no" means the claim was wrong about them -- don't make it again in new words:\n${taps.join('\n')}\n` : ''}
Whatever made the first group worth answering is what matters. Not their
subject or their wording -- what they put in front of the person, and how sharp
the claim was.
`
}

const STANCE_WORDS: Record<string, string> = { yes: 'yes', no: 'no', sort_of: 'sort of' }

/** One line per tapped take: what they tapped, then the take. A row with
 *  no stance (an old question, or one answered before the column) says
 *  nothing about agreement and is left out. */
export function tapLines(rows: { text?: unknown; stance?: unknown }[]): string[] {
  return rows
    .filter(s => typeof s.text === 'string' && typeof s.stance === 'string' && STANCE_WORDS[s.stance])
    .map(s => `  - ${STANCE_WORDS[s.stance as string]}: "${s.text}"`)
}

/**
 * Corrections a follow-up caught — a wrong premise, put right, in their own
 * words (spark-followup.ts, corpus-provenance.ts's SPARK_CORRECTION_TAG).
 *
 * These notes are excluded from `loadCorpus` for the same reason every
 * spark response is: dated today, filed as a "capture," they'd fake the
 * exact "just came back to it" signal the exclusion exists to prevent. But
 * throwing the correction away entirely means the channel can ask the same
 * wrong-premise question again — the whole point of the one follow-up was
 * to catch that. So it's handed to the draft prompt separately, as plain
 * context with no date attached: not material to quote from or build a new
 * question around, just a standing note of what's actually true now.
 */
async function loadCorrections(supabase: SupabaseClient, userId: string): Promise<string> {
  const [tagged, legacy] = await Promise.all([
    supabase
      .from('memories')
      .select('body, source_reference')
      .eq('user_id', userId)
      .contains('tags', [SPARK_CORRECTION_TAG])
      .order('created_at', { ascending: false })
      .limit(15),
    // Answers saved before answers were tagged ("Spark response - ..."):
    // out of the corpus (isElicitedAnswer), but what they put right still
    // has to reach the draft.
    supabase
      .from('memories')
      .select('body, source_reference')
      .eq('user_id', userId)
      .ilike('body', 'spark response%')
      .order('created_at', { ascending: false })
      .limit(10),
  ])
  const error = tagged.error
  const seen = new Set<string>()
  const data = [...(tagged.data ?? []), ...(legacy.error ? [] : legacy.data ?? [])]
    .filter((m: any) => !seen.has(m.body) && !!seen.add(m.body))
  if (error) {
    console.warn('[mull] could not read past corrections:', error.message)
    return ''
  }

  const rows = (data ?? [])
    .map((m: any) => {
      const said = typeof m.body === 'string' ? m.body.trim() : ''
      if (!said) return null
      const asked = m.source_reference?.type === 'spark' ? m.source_reference.title : null
      return asked ? `  Asked: "${asked}"\n  They corrected it: "${said}"` : `  They corrected: "${said}"`
    })
    .filter((r): r is string => !!r)
  if (rows.length === 0) return ''

  return `
THEY'VE CORRECTED US BEFORE — premises earlier questions got wrong, now on record (${rows.length}):
${rows.join('\n\n')}
Don't build a new question on a premise one of these already corrected. These
are not material to quote from or ask about directly — just don't repeat the
mistake.
`
}

/** Takes they said "no" to. The draft already sees the latest few; the
 *  judge needs them too -- measured, it scored 50% a take repeating a claim
 *  they had tapped no on and corrected out loud. Empty on any failure. */
async function loadSaidNo(supabase: SupabaseClient, userId: string): Promise<string[]> {
  try {
    const { data, error } = await supabase.from('sparks').select('text')
      .eq('user_id', userId).eq('stance', 'no')
      .order('answered_at', { ascending: false }).limit(15)
    if (error) return []
    return (data ?? []).map((s: any) => s.text).filter((t: unknown): t is string => typeof t === 'string')
  } catch {
    return []
  }
}

/** What the judge is told they have already said: corrections, then the
 *  takes they said no to. */
export function judgeHistory(echo: Pick<EchoContext, 'corrections' | 'saidNo'>): string {
  const no = (echo.saidNo ?? []).map(t => `  - they said no to: "${t}"`).join('\n')
  return [echo.corrections.trim(), no].filter(Boolean).join('\n\n')
}

/** The picture as the draft reads it. */
export function linesFrom(portrait: Portrait): NonNullable<EchoContext['lines']> {
  return portrait.lines.map(l => ({ name: l.name, rowIds: l.rows.map(r => r.id), touchesProject: l.rows.some(r => r.kind === 'project') }))
}

/**
 * What they're on right now: the live project and its next move, plus the
 * last few things they captured. The draft leans toward these so the
 * question meets them where they are, instead of landing anywhere in the
 * corpus. Context only -- never quotable, evidence still comes from rows.
 */
export async function loadFocus(supabase: SupabaseClient, userId: string): Promise<string> {
  try {
    return await readFocus(supabase, userId)
  } catch (e) {
    // A garnish: never costs the run.
    console.warn('[mull] could not read focus:', e instanceof Error ? e.message : String(e))
    return ''
  }
}

async function readFocus(supabase: SupabaseClient, userId: string): Promise<string> {
  const [{ data: proj, error: projErr }, { data: notes, error: notesErr }] = await Promise.all([
    supabase.from('projects').select('title, metadata')
      .eq('user_id', userId).eq('status', 'active')
      .or('state.eq.live,is_priority.eq.true')
      .order('last_active', { ascending: false }).limit(1),
    supabase.from('memories').select('title, body, tags')
      .eq('user_id', userId).eq('processed', true)
      .order('created_at', { ascending: false }).limit(15),
  ])
  if (projErr) console.warn('[mull] focus: projects query failed:', projErr.message)
  if (notesErr) console.warn('[mull] focus: memories query failed:', notesErr.message)
  const p = (proj ?? [])[0] as { title?: string; metadata?: { next_move?: { text?: string } } } | undefined
  const move = p?.metadata?.next_move?.text
  // What the live project is steering by (project-themes.ts): weeks-long,
  // in their own words, so a question can point at where the work is
  // actually heading rather than at one step of it.
  const themes = readThemes(p?.metadata).map(t => t.text)
  // Notes the app elicited (spark answers, corrections) aren't fresh
  // capture -- same rule as the corpus. Filtered in JS: `tags` is nullable.
  const recent = (notes ?? [])
    .filter((n: any) => !isAppAuthored(n) && !isElicitedAnswer(n.body) && !isSensitive(`${n.title ?? ''} ${n.body ?? ''}`))
    .map((n: any) => n.title)
    .filter((t: unknown): t is string => typeof t === 'string' && !!t)
    .slice(0, 5)
  if (!p?.title && recent.length === 0) return ''
  return `
WHERE THEY ARE RIGHT NOW (context -- never quote it, evidence still comes from rows):
${p?.title ? `- Live project: "${p.title}"${move ? `. Next move: ${move}` : ''}\n` : ''}${p?.title && themes.length ? `- What it's steering by (their words): ${themes.map(t => `"${t}"`).join('; ')}\n` : ''}${recent.length ? `- Just captured: ${recent.map(t => `"${t}"`).join('; ')}\n` : ''}What they're thinking about lately is a good place to start. Nothing has to be
about the project.
`
}

/** What matters this stretch (season.ts). The main project is the live
 *  one, the same pick as the home card. Null is fine: no aim is asked for. */
export async function loadSeason(supabase: SupabaseClient, userId: string): Promise<Season | null> {
  try {
    const { data, error } = await supabase.from('projects')
      .select('id, title, state, status, is_priority, metadata')
      .eq('user_id', userId)
      // Not just the newest: declare-live doesn't touch last_active, so a
      // live but idle project could fall off a short list.
      .order('created_at', { ascending: false }).limit(500)
    if (error) {
      console.warn('[mull] could not read the season:', error.message)
      return null
    }
    const season = readSeason((data ?? []) as SeasonProject[])
    return season.main ? season : null
  } catch (e) {
    // A garnish: never costs the run.
    console.warn('[mull] could not read the season:', e instanceof Error ? e.message : String(e))
    return null
  }
}

/** `user_settings.take_brief` (20261017). Absent column, no row or empty all read as none. */
export async function loadTakeBrief(supabase: SupabaseClient, userId: string): Promise<string> {
  const { data, error } = await supabase.from('user_settings').select('take_brief').eq('user_id', userId).limit(1)
  if (error) return ''
  const raw = (data as { take_brief?: unknown }[] | null)?.[0]?.take_brief
  return typeof raw === 'string' ? raw.trim().slice(0, 1200) : ''
}

const NON_CREATIVE_LIST_TYPES = new Set([
  'place', 'places', 'travel', 'todo', 'task', 'tasks',
  'shopping', 'groceries', 'errand', 'errands', 'gift', 'gifts',
  'wishlist', 'restaurant', 'restaurants', 'food', 'skill', 'skills',
])

const NON_CREATIVE_LIST_TITLE = /\b(places?\s+to\s+go|travel|bucket\s*list|to[\s-]?do|shopping|grocer(?:y|ies)|errands?|gifts?|wish\s*list|restaurants?|cafes?|bars?|hotels?|chores?|to\s+buy|packing)\b/i

/** True when a list_item represents creative/aesthetic taste (books, films,
 *  music, art, games, essays) rather than a travel bucket-list or utility list. Pure. */
export function isCreativeTasteRow(r: CorpusRow): boolean {
  if (r.kind !== 'list_item') return false
  if (r.listType && NON_CREATIVE_LIST_TYPES.has(r.listType.trim().toLowerCase())) return false
  if (r.title && NON_CREATIVE_LIST_TITLE.test(r.title)) return false
  return true
}

/** Surface 5★ creative taste items (plus make/sparked reactions) and stage='idea'
 *  building blocks at the top of the draft context so the model weights them as
 *  primary Venn ingredients without shoehorning travel/utility lists. Pure. */
export function buildTasteAndIdeaSignals(corpus: Corpus): string {
  const tasteRows = corpus.rows
    .filter(r => isCreativeTasteRow(r) && ((r.userRating ?? 0) >= 5 || r.reaction === 'make' || r.reaction === 'sparked'))
    .slice(0, 12)
  const ideaRows = corpus.rows
    .filter(r => r.kind === 'project' && r.stage === 'idea')
    .slice(0, 12)

  const parts: string[] = []
  if (tasteRows.length > 0) {
    parts.push(
      `HIGH-SIGNAL CREATIVE TASTE (5★ favourites & make/sparked works — strong aesthetic anchors; only cross one if it honestly illuminates their work):\n` +
      tasteRows.map(r => `- [${r.ref}] ${r.text} (${r.meta})`).join('\n'),
    )
  }
  if (ideaRows.length > 0) {
    parts.push(
      `IDEA BUILDING BLOCKS (stage='idea' projects — seeds not yet started; good material to cross with taste or notes):\n` +
      ideaRows.map(r => `- [${r.ref}] "${r.title}"${r.text ? `: ${r.text.slice(0, 160)}` : ''}`).join('\n'),
    )
  }
  return parts.length > 0 ? `${parts.join('\n\n')}\n\n` : ''
}

/** The draft prompt for one call. Shared by the real run and the A/B test
 *  (mull-experiment.ts) so both ask exactly the same thing. `corpusText`
 *  overrides the corpus for a small slice. */
export function buildDraftPrompt(
  corpus: Corpus, echo: EchoContext, recentIds: Set<string>, recentTexts: string[],
  o: { howMany: number; lens?: 'live' | 'elsewhere' | 'awe'; seedRef?: string; corpusText?: string; liveTitle?: string | null; recentRefs?: string[]; lean?: boolean; linePair?: [string, string]; withSpotlight?: boolean; ownFallback?: boolean; shapes?: AskedShape[] },
): string {
  const spotRef = o.withSpotlight && echo.spotlight
    ? corpus.rows.find(r => r.kind === 'project' && r.id === echo.spotlight!.id)?.ref
    : undefined
  const refById = new Map(corpus.rows.map(r => [r.id, r.ref]))
  const lines = (echo.lines ?? [])
    .map(l => ({ name: l.name, refs: l.rowIds.map(id => refById.get(id)).filter((x): x is string => !!x) }))
    .filter(l => l.refs.length > 0)
  const signals = buildTasteAndIdeaSignals(corpus)
  return draftPrompt({
    lines,
    linePair: o.linePair,
    ownFallback: o.ownFallback,
    shapes: o.shapes,
    spotlight: spotRef && echo.spotlight ? { title: echo.spotlight.title, ref: spotRef } : undefined,
    corpusText: o.corpusText ?? corpus.text,
    howMany: o.howMany,
    lens: o.lens,
    seedRef: o.seedRef,
    lean: o.lean,
    recentQuestions: recentTexts,
    recentRefs: o.recentRefs ?? corpus.rows.filter(r => recentIds.has(r.id)).map(r => r.ref),
    resonance: echo.resonance,
    corrections: echo.corrections,
    focus: `${signals}${echo.focus ?? ''}`,
    brief: echo.brief,
    liveTitle: o.liveTitle !== undefined ? o.liveTitle : echo.season?.main?.title ?? echo.live?.title ?? null,
    alsoTitles: echo.season?.active ? echo.season.also.map(p => p.title) : [],
    waitingTitles: echo.season?.active ? echo.season.also.filter(p => p.blocked).map(p => p.title) : [],
    seasonActive: !!echo.season?.active,
  })
}

export async function loadEchoContext(
  supabase: SupabaseClient, userId: string,
): Promise<EchoContext> {
  const [recentTexts, recentProjectIds, recentSubjectIds, resonance, corrections, focus, season, brief, saidNo, portrait, spotlight, lastShownProjectId, shownTexts] = await Promise.all([
    fetchRecentSparkTexts(supabase, userId),
    fetchRecentSparkProjectIds(supabase, userId),
    fetchRecentSparkSubjectIds(supabase, userId),
    loadResonance(supabase, userId),
    loadCorrections(supabase, userId),
    loadFocus(supabase, userId),
    loadSeason(supabase, userId),
    loadTakeBrief(supabase, userId),
    loadSaidNo(supabase, userId),
    loadPortrait(supabase, userId).catch(() => null),
    loadSpotlight(supabase, userId, new Date(), { withCollision: false }),
    fetchLastShownProjectId(supabase, userId),
    fetchShownSparkTexts(supabase, userId),
  ])
  const lines = portrait ? linesFrom(portrait) : undefined
  return { recentTexts, recentProjectIds, recentSubjectIds, resonance, corrections, focus, brief, saidNo, lines, live: season?.main ?? null, season, spotlight, lastShownProjectId, shownTexts }
}

function expiresAt(hours: number): string {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString()
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')

/** Model output read leniently: absent, null or malformed all read as absent. */
export function readCandidates(raw: unknown): Candidate[] {
  const list = (raw as { candidates?: unknown })?.candidates
  if (!Array.isArray(list)) return []
  return list.map((c: any): Candidate => ({
    // `take` is the key the prompt asks for; `question` is still read, so a
    // model that falls back to the old shape loses nothing.
    question: str(c?.take) || str(c?.question),
    noticing: str(c?.noticing),
    doubt: str(c?.doubt) || undefined,
    stake: str(c?.stake),
    project: str(c?.project) || null,
    outside: str(c?.outside) || undefined,
    form: readForm(c?.form),
    evidence: Array.isArray(c?.evidence)
      ? c.evidence.map((e: any) => ({ ref: str(e?.ref), quote: str(e?.quote) })).filter((e: { quote: string }) => e.quote)
      : [],
  })).filter(c => c.question)
}

type Usage = { input: number; output: number; thinking: number; model?: string; total?: number } | null

const tokens = (u: Usage) =>
  u ? ` (tokens: ${u.input} in, ${u.thinking} thinking, ${u.output} out${u.model ? `, model ${u.model}` : ''}${u.total != null ? `, API total ${u.total}, unaccounted ${u.total - u.input - u.output - u.thinking}` : ''})` : ''

async function draft(prompt: string, timeoutMs: number, trace: MullTrace): Promise<Candidate[]> {
  const start = Date.now()
  let usage: Usage = null
  // Background/nightly bakes (30s budget) have nobody waiting, so let the model
  // actually reason across the corpus before drafting. Interactive rerolls stay
  // on 'low' to keep tap latency snappy.
  const thinkingLevel = timeoutMs >= 20_000 ? 'medium' : 'low'
  try {
    const raw = await generateText(prompt, {
      responseFormat: 'json', model: MODEL, maxTokens: 16384,
      thinkingLevel, timeoutMs, onUsage: u => { usage = u },
    })
    const candidates = readCandidates(parseModelJson(raw))
    trace.push(`draft (${thinkingLevel}): ${candidates.length} candidates in ${Date.now() - start}ms${tokens(usage)}`)
    return candidates
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    trace.push(`!! draft FAILED after ${Date.now() - start}ms: ${message}`)
    console.warn('[mull] draft failed:', message)
    return []
  }
}

async function judge(grounded: Grounded[], timeoutMs: number, trace: MullTrace, liveTitle?: string | null, history = ''): Promise<Map<number, JudgeScore> | null> {
  const start = Date.now()
  let usage: Usage = null
  try {
    const raw = await generateText(judgePrompt(grounded, liveTitle, history), {
      responseFormat: 'json', model: MODEL, maxTokens: 4096,
      thinkingLevel: 'low', timeoutMs, onUsage: u => { usage = u },
    })
    const scores = parseJudgeScores(parseModelJson(raw), grounded.length)
    trace.push(`judge: scored ${scores.size} of ${grounded.length} in ${Date.now() - start}ms${tokens(usage)}`)
    return scores.size > 0 ? scores : null
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    trace.push(`!! judge FAILED after ${Date.now() - start}ms: ${message}`)
    console.warn('[mull] judge failed:', message)
    return null
  }
}

/** The project a question is about: the model's own answer, matched
 *  against real titles (never trusted as an id), else the first project
 *  its evidence cites or sits under. */
function projectFor(c: Grounded, corpus: Corpus): string | null {
  const named = c.project ? corpus.projectIdByTitle.get(normaliseTitle(c.project)) : undefined
  if (named) return named
  return c.rows.find(r => r.kind === 'project')?.id ?? c.rows.find(r => r.projectId)?.projectId ?? null
}

/** Titles of the distinct captures behind a question, for display. */
export function sourcesOf(rows: CorpusRow[]): { kind: string; title: string; at?: string }[] {
  const seen = new Set<string>()
  const out: { kind: string; title: string; at?: string }[] = []
  for (const r of rows) {
    const title = (r.title || r.text).replace(/\s+/g, ' ').trim().slice(0, 60)
    if (!title || seen.has(r.captureId)) continue
    seen.add(r.captureId)
    out.push(r.at ? { kind: r.kind, title, at: r.at } : { kind: r.kind, title })
  }
  return out.slice(0, 4)
}

const label = (c: Grounded) => `"${c.question}" <- ${c.rows.map(r => r.ref).join(', ')}`

// ─── The channel ──────────────────────────────────────────────────────

export async function generateMull(
  supabase: SupabaseClient,
  userId: string,
  /** A promise is fine: bakeMull loads it alongside the corpus. */
  echoIn: EchoContext | Promise<EchoContext>,
  trace: MullTrace = [],
  /** "Get more creative" -- reroll's fallback once the strict pass came
   *  back empty. Recent ground is allowed again, the shape gates stand
   *  down and the judge's bar drops. Honesty (quotes, specifics, truth)
   *  never relaxes. */
  creative = false,
  /** When the whole run must be finished by. */
  deadline = Date.now() + TOTAL_BUDGET_MS,
  /** The last pass of a press that found nothing: one draft that stays away
   *  from the live project and goes for the furthest-apart pair it can find.
   *  Honesty gates unchanged. */
  reach = false,
): Promise<BakedSpark[]> {
  const corpusStart = Date.now()
  const [corpus, echo, formStats] = await Promise.all([loadCorpus(supabase, userId, trace), echoIn, loadFormStats(supabase, userId)])
  if (corpus.rows.length === 0) {
    trace.push('corpus: nothing to draw from -- no project, note, fragment, list item or article qualified')
    return []
  }
  trace.push(`corpus + history: ${corpus.rows.length} rows, ${corpus.text.length} chars, loaded in ${Date.now() - corpusStart}ms`)

  // The live project's own row is never "used recently": it is the map's
  // default place to start, so it is in nearly every recent take. Measured
  // on the real corpus (Dec 2026), this rule threw out every take the live
  // draft wrote. The echo check below still stops the same claim twice.
  const liveRowId = echo.season?.main?.id ?? echo.live?.id ?? null
  const recentIds = new Set<string>(creative ? [] : [
    ...(echo.recentSubjectIds ?? []),
    ...corpus.rows.filter(r => r.kind === 'project' && echo.recentProjectIds?.has(r.id)).map(r => r.id),
  ].filter(id => id !== liveRowId))
  const recentTexts = creative ? [] : echo.recentTexts

  const parallel = !reach && deadline - Date.now() >= PARALLEL_DRAFT_MIN_MS
  // How each candidate is built is set in code (take-shape.ts), least seen
  // lately first, dealt round the parallel drafts so between them they
  // cover every shape. Left to the prompt, three of three shipped as a
  // set-up and a question.
  const recentShapes = recentTexts.map(t => shapeOf(t))
  const fresh = freshShapes(recentShapes)
  const perCall = parallel ? CANDIDATES_PER_CALL : CANDIDATES_PER_RUN
  const shapesFor = (call: number, lens?: 'live' | 'elsewhere' | 'awe') =>
    shapesForDraft(fresh, call, perCall, lens === 'awe' ? ['one_line', 'side_by_side'] : [])
  // The map (take-form.ts): the material picks the form, never the day.
  // The live project is the default place to start, so one draft always
  // starts there; the rest cover the other places on the map.
  const promptFor = (call: number, lens?: 'live' | 'elsewhere' | 'awe', seedRef?: string, linePair?: [string, string]) => buildDraftPrompt(corpus, echo, recentIds, recentTexts, {
    // After the live and awe-hunt drafts, so it lands on a pair or seed draft.
    withSpotlight: call === (parallel ? (echo.live ? 2 : 1) : 0),
    // Never more, season or not: every extra candidate is output the model
    // has to write inside the ceiling.
    howMany: perCall,
    lens,
    seedRef,
    linePair,
    ownFallback: !parallel,
    shapes: shapesFor(call, lens),
  })
  const prompt = promptFor(0, reach ? 'elsewhere' : echo.live ? 'live' : undefined)
  trace.push(`draft prompt: ${prompt.length} chars${echo.live ? `; live "${echo.live.title}"` : ''}${echo.spotlight ? `; spotlight "${echo.spotlight.title}"` : ''}`)

  const draftBudget = deadline - Date.now() - MIN_JUDGE_MS - TAIL_MS
  if (draftBudget < 1_000) {
    trace.push(`!! out of time before the draft (${deadline - Date.now()}ms left)`)
    return []
  }
  // Parallel path: one draft on the live project (when there is one) and
  // the rest each starting from a different row picked in code.
  const callsWanted = PARALLEL_CALLS
  // With a picture of them, each parallel draft crosses a different pair of
  // lines (picked in code, like the seeds were); without one, seeds.
  // Every pair has a line that touches a project of theirs: two lines about
  // life alone made "your shoes × your dreams" (measured, judged 26%).
  // The live draft always runs, pairs or seeds: before Dec 2026, with a
  // picture of them every draft crossed line pairs and none was aimed at
  // what they're making, so the card could go days without touching it.
  const liveDraft = parallel && !!echo.live
  // One draft hunts only real cases (Dec 2026): left to mix, some runs had
  // no real case at all and an invented scene led.
  const aweDraft = parallel
  const fixed = (liveDraft ? 1 : 0) + (aweDraft ? 1 : 0)
  const pairs = parallel ? pickLinePairs(
    (echo.lines ?? []).map(l => l.name), callsWanted - fixed, Math.random,
    new Set((echo.lines ?? []).filter(l => l.touchesProject).map(l => l.name)),
  ) : []
  const seeds = parallel && pairs.length === 0 ? pickSeeds(corpus, recentIds, callsWanted - fixed) : []
  const offset = fixed
  const drafted = parallel
    ? (await Promise.all([
        ...(liveDraft ? [draft(prompt, draftBudget, trace)] : []),
        ...(aweDraft ? [draft(promptFor(liveDraft ? 1 : 0, 'awe'), draftBudget, trace)] : []),
        ...(pairs.length
          ? pairs.map((p, i) => draft(promptFor(i + offset, undefined, undefined, p), draftBudget, trace))
          : seeds.map((r, i) => draft(promptFor(i + offset, 'elsewhere', r.ref), draftBudget, trace))),
      ])).flat()
    : await draft(prompt, draftBudget, trace)
  if (pairs.length) trace.push(`crossing lines: ${pairs.map(p => `${p[0]} × ${p[1]}`).join('; ')}`)
  if (parallel) trace.push(`${pairs.length + seeds.length + offset} drafts in parallel (seeds ${seeds.map(r => r.ref).join(', ') || 'none'}): ${drafted.length} candidates between them`)

  // Drop a question written twice in one response.
  const seenQuestions = new Set<string>()
  const pool = drafted.filter(c => {
    const key = c.question.toLowerCase().replace(/\W+/g, ' ').trim()
    if (seenQuestions.has(key)) return false
    seenQuestions.add(key)
    return true
  })

  const grounded: Grounded[] = []
  for (const c of pool) {
    const check = checkCandidate(c, corpus, creative)
    if (!check.ok) {
      trace.push(`dropped: ${check.reason} -- "${c.question.slice(0, 90)}"`)
      continue
    }
    const g = check.grounded
    if (g.rows.some(r => recentIds.has(r.id))) {
      trace.push(`dropped: built on a row a recent question used -- ${label(g)}`)
      continue
    }
    // The claim is what repeats, not the facts. Comparing whole takes, a
    // word two recent ones shared was banned outright -- measured, that was
    // "book", which killed every take on the book they're writing.
    if (echoesRecent(claimSentence(g.question), recentTexts.map(claimSentence))) {
      trace.push(`dropped: echoes a recent question -- ${label(g)}`)
      continue
    }
    // The same fact they were shown in the last month, in new words
    // (fact-repeat.ts). Wilkinson's dazzle ships came back banked five days
    // after they'd answered it, outside the six-row echo window.
    if (!creative && repeatsAFact(g.question, echo.shownTexts ?? [])) {
      trace.push(`dropped: a fact they were already shown -- ${label(g)}`)
      continue
    }
    grounded.push(g)
  }
  if (grounded.length === 0) {
    trace.push('nothing survived the honesty gates')
    return []
  }

  const judgeBudget = deadline - Date.now() - TAIL_MS
  const scores = judgeBudget >= MIN_JUDGE_MS
    ? await judge(grounded, judgeBudget, trace, echo.live?.title ?? null, judgeHistory(echo))
    : (trace.push(`judge skipped: ${judgeBudget}ms left`), null)
  // The Venn: a take that crosses the live project outranks one that stays
  // inside it (mull.ts, CROSSING_BONUS). Judged by the rows it cites, and
  // by the judge's own read as a second opinion.
  const mainId = echo.season?.main?.id ?? echo.live?.id ?? null
  const liveId = mainId
  // Season-shaped behaviour (the order, the others, the wild one) only when
  // a season has actually been set. A live project alone is just that.
  const seasonOn = !!echo.season?.active
  const alsoIds = seasonOn ? echo.season!.also.map(p => p.id) : []
  const slotFor = (g: Grounded) => slotOf(
    g.rows, mainId, alsoIds, g.project ? corpus.projectIdByTitle.get(normaliseTitle(g.project)) ?? null : null,
  )
  const depths = new Map<Grounded, 0 | 1 | 2>()
  const ranks = new Map<Grounded, number>()
  const percents = new Map<Grounded, number>()
  // The judge never blocks, but a take it would kill isn't worth a rewrite.
  const killed = new Set<Grounded>()
  // The judge's own read ("crosses") can lift a 0 to a 1 -- and only for a
  // take about the main project, never past it. Only the cited rows can
  // prove the trifecta.
  const depthOf = (g: Grounded, s?: JudgeScore): 0 | 1 | 2 => {
    const d = crossingDepth(g.rows, corpus, liveId)
    return d === 0 && liveId && s?.crosses === true && slotFor(g).slot === 'main' ? 1 : d
  }
  const bonus = (d: 0 | 1 | 2) => (d >= 1 ? CROSSING_BONUS : 0) + (d === 2 ? TRIFECTA_BONUS : 0)
  const mark = (d: 0 | 1 | 2) => (d === 2 ? ' TRIFECTA' : d === 1 ? ' CROSSES' : '')
  let ranked: Grounded[]
  if (scores) {
    grounded.forEach((g, i) => {
      const s = scores.get(i + 1)
      trace.push(s
        ? `judge ${s.verdict.toUpperCase()} r${s.revelation} t${s.truth} s${s.specific} a${s.answerable}${s.awe != null ? ` awe${s.awe}` : ''}${s.plain != null ? ` plain${s.plain}` : ''}${s.overreach ? ' OVERREACH' : ''}${mark(depthOf(g, s))}: ${s.reason} -- ${label(g)}`
        : `judge: no score -- ${label(g)}`)
    })
    const scored = grounded
      .map((g, i) => ({ g, s: scores.get(i + 1) }))
      .filter((x): x is { g: Grounded; s: JudgeScore } => !!x.s)
      .map(x => {
        const d = depthOf(x.g, x.s)
        depths.set(x.g, d)
        // At least two circles of theirs (take-form.ts); one alone is shown
        // only when nothing better exists.
        const oneCircle = circlesOf(x.g.rows, new Date(Date.now())).size < 2
        // The map's default cell is the live project; a form their own taps
        // say keeps missing is marked down (take-form.ts).
        // Not stacked on the crossing bonus: a take elsewhere that is
        // clearly better (by CROSSING_BONUS) still leads.
        const onLive = d === 0 && touchesProject(x.g.rows, liveId)
        // The book leads most days, not every day: no head start (crossing
        // or live) when the last take shown was already about it.
        const rested = !!liveId && echo.lastShownProjectId === liveId && touchesProject(x.g.rows, liveId)
        // Where it's from only breaks ties among takes the judge would ship.
        // Measured (Dec 2026): a killed take on the book (awe 3) led over a
        // shipped one, on bonuses alone.
        const lift = x.s.verdict === 'ship' && !rested ? Math.min(MAX_LIFT, Math.round((bonus(d) + (onLive ? LIVE_BONUS : 0)) / 5)) : 0
        const rank = judgeRank(x.s) + lift
          - (oneCircle ? ONE_CIRCLE_PENALTY : 0) - formPenalty(x.g.form, formStats)
          - shapePenalty(shapeOf(x.g.question, x.g.form, x.g.outside), recentShapes)
        ranks.set(x.g, rank)
        percents.set(x.g, judgePercent(x.s))
        if (x.s.verdict !== 'ship') killed.add(x.g)
        return { ...x, rank }
      })
      .sort((a, b) => b.rank - a.rank)

    // Never pollute the bank with judge-killed or overreaching takes when
    // shipped takes exist. Only if every single candidate was killed do we
    // ship the single least-bad fallback so the card doesn't go empty.
    const shipped = scored.filter(x => x.s.verdict === 'ship' && !x.s.overreach)
    if (shipped.length > 0) {
      ranked = shipped.map(x => x.g)
    } else {
      const fallback = scored.find(x => !x.s.overreach) ?? scored[0]
      ranked = fallback ? [fallback.g] : []
    }
  } else {
    // No judge, no taste check -- so only the drafter's own first choice,
    // never a queue of unjudged ones banked for days. The deepest crossing
    // goes first.
    trace.push('judge unavailable -- shipping the first honest candidate only')
    const best = [...grounded].sort((a, b) => depthOf(b) - depthOf(a))[0]
    depths.set(best, depthOf(best))
    ranked = [best]
  }

  // Shipped questions never share a row. Settled in rank order, BEFORE the
  // season reorders anything, so a wild take that shares a row with a
  // better one can't bury it.
  // A project that can't be started yet gets thinking, never "go and make it".
  const blockedIds = new Set(seasonOn ? echo.season!.also.filter(p => p.blocked).map(p => p.id) : [])
  if (blockedIds.size > 0) {
    ranked = ranked.filter(g => {
      const sl = slotFor(g)
      if (sl.slot !== 'also' || !sl.projectId || !blockedIds.has(sl.projectId)) return true
      const bad = tellsToStartNow(g.stake, g.question)
      if (bad) trace.push(`dropped, tells you to start something that is still waiting -- ${label(g)}`)
      return !bad
    })
  }
  const used = new Set<string>()
  ranked = ranked.filter(g => {
    if (g.rows.some(r => used.has(r.id))) return false
    g.rows.forEach(r => used.add(r.id))
    return true
  })

  // The season decides the order, but never over quality (mull.ts,
  // orderBySlots): main, then the others, then the wild one; the wild one
  // first about one run in three.
  const slots = new Map<Grounded, { slot: Slot; projectId: string | null }>()
  if (seasonOn) {
    for (const g of ranked) slots.set(g, slotFor(g))
    ranked = orderBySlots(ranked, g => slots.get(g)!.slot, leadsWithFun(new Date(Date.now())), g => ranks.get(g) ?? 0)
    trace.push(`season: ${ranked.map(g => slots.get(g)!.slot).join(' > ') || 'nothing shipped'}`)
  } else if (!echo.season) {
    trace.push('season: no live project found, so nothing is aimed at')
  }
  // Best first, then the forms vary -- never over quality. Skipped when a
  // season has ordered them: the season's order already holds quality.
  // Keyed on how each is built, which is finer than the form: four
  // set-up-and-question takes were all one form, "A question".
  const shapeKey = (g: Grounded) => shapeOf(g.question, g.form, g.outside)
  if (!seasonOn) ranked = varyForms(ranked, shapeKey, g => ranks.get(g) ?? 0, CROSSING_BONUS)
  const now = new Date(Date.now())
  trace.push(`map: ${ranked.map(g => `${sourceOf(g.rows, g.outside, liveId, now)}/${g.form ?? '?'}/${shapeKey(g)}`).join(' > ') || 'none'}`)
  if (liveId) {
    const n = (d: number) => ranked.filter(g => (depths.get(g) ?? 0) >= d).length
    trace.push(`crossing: ${n(1)} of ${ranked.length} shipped candidates cross "${echo.season?.main?.title ?? echo.live?.title}" (${n(2)} with a note and a list item)`)
  }

  // Four slots (main, two others, wild) need four takes; otherwise three.
  const perRun = parallel || (seasonOn && alsoIds.length > 1) ? QUESTIONS_PER_RUN + 1 : QUESTIONS_PER_RUN
  const checked = await checkOutsideFacts(ranked, perRun, deadline, trace, g => !killed.has(g))
  ranked = checked.ranked
  const baked: BakedSpark[] = []
  for (const g of ranked) {
    if (baked.length >= perRun) break
    baked.push({
      type: 'mull',
      text: g.question,
      // A crossing is about the live project, whatever else it leans on.
      project_id: slots.get(g)?.slot === 'also'
        ? slots.get(g)!.projectId
        : (depths.get(g) ?? 0) > 0 && liveId ? liveId : projectFor(g, corpus),
      // Each banked one lives a shelf-life longer than the one in front of
      // it, so the queue order is carried by expiry and nothing expires
      // unseen while it waits.
      expires_at: expiresAt(SHELF_LIFE_HOURS * (baked.length + 1)),
      stake: g.stake || undefined,
      subject_id: g.rows[0].id,
      subject_kind: g.rows[0].kind,
      sources: [...sourcesOf(g.rows), ...(checked.sources.get(g) ? [{ kind: 'link', ...checked.sources.get(g)! }] : [])],
      score: percents.get(g),
      banked: baked.length > 0,
      form: g.form,
    })
  }
  if (baked.length === 0) trace.push('the judge shipped nothing')
  return baked
}

/** Below this there is no time for a search, so takes resting on an
 *  outside fact are left out: only a checked fact ships. */
const MIN_CHECK_MS = 3_000

/**
 * The outside facts of the takes about to ship, checked against the web in
 * parallel (fact-check.ts). False or unsure drops the take; the next one in
 * rank order takes its place. A take with no outside fact needs no check.
 */
export async function checkOutsideFacts(
  ranked: Grounded[], want: number, deadline: number, trace: MullTrace,
  worthRepair: (g: Grounded) => boolean = () => true,
): Promise<{ ranked: Grounded[]; sources: Map<Grounded, { title: string; url: string }> }> {
  const sources = new Map<Grounded, { title: string; url: string }>()
  const budget = deadline - Date.now() - TAIL_MS
  // A few spares, so a dropped one has a replacement already checked.
  const head = ranked.slice(0, want + 2)
  if (!head.some(g => g.outside)) return { ranked, sources }
  if (budget < MIN_CHECK_MS) {
    trace.push(`fact check skipped: ${budget}ms left -- takes with an outside fact held back`)
    return { ranked: ranked.filter(g => !g.outside), sources }
  }
  const claimIndices: number[] = []
  const claims: string[] = []
  head.forEach((g, i) => {
    if (g.outside) {
      claimIndices.push(i)
      claims.push(g.outside)
    }
  })
  const batchVerdicts = await checkFactsBatchSafely(claims, budget)
  const verdicts: (Awaited<ReturnType<typeof checkFactSafely>> | null)[] = head.map(() => null)
  claimIndices.forEach((headIdx, j) => {
    verdicts[headIdx] = batchVerdicts[j] ?? null
  })
  const dropped = new Set<Grounded>()
  const fixable: { g: Grounded; why: string }[] = []
  head.forEach((g, i) => {
    const v = verdicts[i]
    if (!v) return
    trace.push(`fact ${v.verdict.toUpperCase()}${v.source ? ` (${v.source.url})` : ''}: ${v.why ?? ''} -- "${g.outside!.slice(0, 80)}"`)
    if (v.verdict !== 'true') {
      dropped.add(g)
      // A "false" names what is true; an "unsure" doesn't, so only a false
      // near the top is worth a rewrite (fact-repair.ts).
      if (v.verdict === 'false' && v.why && i < want && worthRepair(g)) fixable.push({ g, why: v.why })
    } else if (v.source) sources.set(g, v.source)
  })
  if (fixable.length > 0) {
    const left = deadline - Date.now() - TAIL_MS
    const fixes = await Promise.all(fixable.map(f => repairTake(f.g, f.why, left)))
    fixes.forEach((fix, i) => {
      const was = fixable[i].g
      if (!fix) { trace.push(`fact repair: none -- "${was.question.slice(0, 60)}"`); return }
      trace.push(`fact repair TRUE: "${fix.g.question.slice(0, 120)}"`)
      // In place: the score, depth and slot maps are keyed by this object.
      was.question = fix.g.question
      was.outside = fix.g.outside
      dropped.delete(was)
      if (fix.check.source) sources.set(was, fix.check.source)
    })
  }
  // Unchecked spares past the head are left out rather than shipped on trust.
  const rest = ranked.slice(head.length).filter(g => !g.outside)
  return { ranked: [...head.filter(g => !dropped.has(g)), ...rest], sources }
}

/**
 * Where the time goes, measured on its own (bake-explain only): a one-word
 * answer to a tiny prompt (the fixed cost of a call), a one-word answer to
 * your real notes (reading them), and a long answer to a tiny prompt (how
 * fast it writes). The draft is some mix of the three.
 */
export async function probeLatency(supabase: SupabaseClient, userId: string, trace: MullTrace): Promise<void> {
  const run = async (label: string, prompt: string, maxTokens: number) => {
    const start = Date.now()
    let usage: Usage = null
    try {
      await generateText(prompt, { model: MODEL, maxTokens, thinkingLevel: 'low', timeoutMs: 30_000, onUsage: u => { usage = u } })
      const ms = Date.now() - start
      const rate = usage && (usage as NonNullable<Usage>).output > 50 ? `, ${Math.round((usage as NonNullable<Usage>).output / (ms / 1000))} tokens/s overall` : ''
      trace.push(`probe ${label}: ${ms}ms${tokens(usage)}${rate}`)
    } catch (e) {
      trace.push(`probe ${label} FAILED after ${Date.now() - start}ms: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  await run('tiny prompt, one word out', 'Reply with the single word OK.', 8)
  const corpus = await loadCorpus(supabase, userId, [])
  await run(`your notes (${corpus.text.length} chars) in, one word out`, `${corpus.text}\n\nReply with the single word OK.`, 8)
  await run('tiny prompt, ~600 tokens out', 'Write about 450 words on why a small wooden toy takes longer to finish than it looks. Plain prose.', 2048)
  await run('your notes in, one word out (again)', `${corpus.text}\n\nReply with the single word OK.`, 8)

  // Is the ~1.5s floor the model, the SDK, or the network? Same tiny prompt
  // three more ways: straight over HTTP, the Lite model, and streamed.
  const key = process.env.GEMINI_API_KEY
  trace.push(`probe region: ${process.env.VERCEL_REGION ?? 'unknown'}`)
  const raw = async (label: string, model: string, stream: boolean) => {
    const start = Date.now()
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:${stream ? 'streamGenerateContent?alt=sse&' : 'generateContent?'}key=${key}`
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: 'Reply with the single word OK.' }] }], generationConfig: { maxOutputTokens: 8 } }),
        signal: AbortSignal.timeout(30_000),
      })
      const headersMs = Date.now() - start
      await r.text()
      trace.push(`probe ${label}: ${Date.now() - start}ms (status ${r.status}, headers after ${headersMs}ms)`)
    } catch (e) {
      trace.push(`probe ${label} FAILED after ${Date.now() - start}ms: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  if (key) {
    await raw('raw HTTP, flash, tiny', MODEL, false)
    await raw('raw HTTP, flash, tiny (again)', MODEL, false)
    await raw('raw HTTP, flash-lite, tiny', 'gemini-flash-lite-latest', false)
    await raw('raw HTTP, flash, streamed', MODEL, true)
  }
}

export async function bakeMull(
  supabase: SupabaseClient,
  userId: string,
  echo?: EchoContext,
  trace: MullTrace = [],
  creative = false,
  /** Whole-run budget. Defaults to the reroll's ten seconds. */
  budgetMs = TOTAL_BUDGET_MS,
  reach = false,
  /** A picture built this run, for when it can't be stored yet (portrait.ts). */
  portrait?: Portrait | null,
): Promise<BakedSpark[]> {
  const echoed = (echo ? Promise.resolve(echo) : loadEchoContext(supabase, userId))
    .then(e => (!e.lines?.length && portrait ? { ...e, lines: linesFrom(portrait) } : e))
  const mulls = await generateMull(
    supabase, userId, echoed, trace, creative, Date.now() + budgetMs, reach,
  )
  if (mulls.length === 0) trace.push('nothing worth asking -- empty slot')
  return mulls
}
