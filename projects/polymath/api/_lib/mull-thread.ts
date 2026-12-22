/**
 * "Go further": the take on the card is one step of a thread, and the
 * person can pull it.
 *
 * A take used to be a dead end -- read, maybe tapped, gone in four days. Now
 * it can be followed: each press writes the next step from the steps before
 * it (and from what they said back, when they answered), adds one new true
 * thing from the world, and ends on a sharper open end. Measured on the
 * owner's corpus (Nov 2026), three steps from "zebras are a bit like dazzle
 * ships" went to horseflies and polarised light, then to Japanese farmers
 * painting stripes on cows; three from their replaced-people book idea went
 * to change blindness, Martin Guerre and Parfit on identity.
 *
 * Every step's fact is checked against the web (fact-check.ts), like a
 * nightly take's. A step is a new `sparks` row: `subject_kind = 'thread'`,
 * `subject_id` = the step before, so the chain is rebuilt by walking back.
 * The one before is marked answered -- pulling the thread is the opposite of
 * ignoring it.
 *
 * Every step is pulled against line 1 (where it started: the take, or a
 * note's own words), never just the line before, and ends on a turn: one
 * line saying what the fact does to their thing (thread-turn.ts). Dry-run
 * on the owner's 10 real threads (Dec 2026), a blind judge scored "could
 * they use this in the work" 4.9 → 7.0 and steps that had wandered off
 * 8 of 20 → 3 of 19.
 */

import { GoogleGenAI } from '@google/genai'
import type { SupabaseClient } from '@supabase/supabase-js'
import { parseModelJson } from './schemas.js'
import { PLAIN_ENGLISH_RULES, findVoiceViolations } from './plain-english.js'
import { checkFactSafely } from './fact-check.js'
import { pickCheckedStep } from './thread-check.js'
import { SHELF_LIFE_HOURS } from './mull-generator.js'
import { loadFastThreadContext, loadProjectWithNotes, loadProjectContext, loadNoteAnchor, buildProjectSeedLine, mergeProjectNotesIntoContext, type ThreadPromptContext } from './thread-context.js'
import { MODELS } from './models.js'
import { repeatsAFact, fetchShownSparkTexts } from './fact-repeat.js'
import { readTurn, stepText, wantsTurn, type TurnGround } from './thread-turn.js'

export { loadFastThreadContext, buildProjectSeedLine, mergeProjectNotesIntoContext, type ThreadPromptContext, type ProjectSeedInput } from './thread-context.js'
export { collisionPrompt, parseCollision, startProjectCollision } from './project-collision.js'

const MODEL = MODELS.FLASH
/** How many steps back the prompt sees. Enough to not repeat itself. */
export const THREAD_MEMORY = 6
/** One press, whole: a grounded draft (~3-8s) plus an independent check of its candidates (~4-8s, in parallel). */
const BUDGET_MS = 24_000
/** The check needs at least this long to be worth starting. */
const CHECK_MIN_MS = 3_000

/**
 * Pure: should this press come back to their own world? Every second line:
 * one out into the world, one back to what they make.
 * Left alone, the thread walks away for good: on 11 Dec a thread filed under
 * the DJ series "Zebra Crossing — Stripes" went dazzle ships → striped cows →
 * the Road Research Laboratory → James Callaghan naming the road crossing.
 */
export function comesBack(chain: string[], answer?: string): boolean {
  if (answer?.trim()) return false // what they said steers it already
  return chain.length >= 2 && chain.length % 2 === 0
}

export const THREAD_SYSTEM_INSTRUCTION = `You are a curious, well-read friend following one thread with someone, a line at a time.
- Every fact you propose is checked against the web: only state concrete, verifiable facts (a named person, place, year, or experiment).
- Never give advice, tasks, or moralising. Never mention health or family.
- Use <portrait>, <corpus_anchors>, <taste_signals> and <their_project> to know what they make. The fact is about the world; the turn is where it lands back on their thing.
${PLAIN_ENGLISH_RULES}`

export function threadPrompt(chain: string[], answer?: string, retryNote?: string, context?: ThreadPromptContext): string {
  const contextBlocks = [
    context?.portrait ? `<portrait>\n${context.portrait}\n</portrait>` : '',
    context?.corpusAnchors ? `<corpus_anchors>\n${context.corpusAnchors}\n</corpus_anchors>` : '',
    context?.tasteSignals ? `<taste_signals>\n${context.tasteSignals}\n</taste_signals>` : '',
    context?.project ? `<their_project>\n${context.project}\n</their_project>\nThe thread is filed under this project. Its title is a name they chose, not a subject: never follow the words of the title (a mix series called "Zebra Crossing" is not about roads).` : '',
  ].filter(Boolean).join('\n\n')
  const back = comesBack(chain, answer)

  return `A curious friend is following one thread with someone, a line at a time.
${contextBlocks ? `\n${contextBlocks}\n` : ''}
WHERE IT STARTED (line 1${context?.project ? ', and <their_project>' : ''}): this is the thing they care about. The thread exists to open it up, not to collect facts.

THE THREAD SO FAR:
<thread_history>
${numbered(chain)}
</thread_history>
${answer ? `\nWHAT THEY SAID BACK TO THE LAST STEP, in their words -- build on this, it matters more than anything above:\n<user_reply>\n${answer}\n</user_reply>\n` : ''}
Write THREE different candidates for the NEXT LINE, best first. Each is one plain, surprising fact that a curious person would not guess, found by pulling this thread${answer ? ', starting from what they just said' : ''}.
- Pick each fact for what it does to WHERE IT STARTED, reached by way of the last line. A fact that only follows the last line's topic (striped cows, then who named the road crossing) has wandered off: drop it.
- Each candidate goes a different way: a different field, place or person. Not three versions of one fact, and not the same kind of case as the line before (another loyal dog after a loyal dog).
- Do NOT answer the question the last line asks. If it wonders how many, or whether, leave that open. Open a door next to it instead, with something that makes the question stranger.
- The fact: one sentence, under 20 words, naming the specific thing (a person, place, year or experiment). Like: "Horseflies crash into the stripes and can't land." Then: "Japanese farmers painted stripes on cows, and fly bites halved."
- Not a general finding ("readers miss changes"). A named, concrete case.
- In the fact: no question, no "you", no moral, no wondering, no "what if".
- Only facts you are certain are true; each is checked against the web. Encyclopedia wording, no absolutes ("halved", not "stopped").
- Never clever: no big ideas, no debunking. A fact about the thing itself.
- Never a fact already in the thread, in new words. Each line must tell them something the lines above did not.
${back
    ? `- THIS LINE COMES BACK. The thread has been away for a while. The FIRST candidate must be a true, named case about the kind of thing they make${context?.project ? ' in <their_project>' : ''} or one of their notes (for a DJ mix: a real mix, record, DJ or cover; for a book: a real book or writer), that sits next to where the thread has got to. Still a fact about the world, still no "you". The other two may go on.\n`
    : ''}
THE TURN. Each candidate also gets a "turn": one plain sentence, under 18 words, that puts the fact next to their thing and says what it shows about it, in their own words for their thing.
- It says something about THEIR thing (line 1${context?.project ? ' or <their_project>' : ''}), not about the fact again, and not about some other project of theirs. Say it to them: "your book", "your mix".
- No advice, no "try", no "should", no task, no question. "could" is fine.
- No new names, numbers or dates: only ones already in the fact or in their own words above.
- Plain, not clever. Bad (on a pottery series of cracked cups): "This reframes your relationship with imperfection." Good: "The crack in each of your cups could be the brightest line on it." (after a fact about kintsugi menders filling cracks with gold).
- No advice, no tasks, nothing about their health or family.
${retryNote ? `- ${retryNote}\n` : ''}${PLAIN_ENGLISH_RULES}

JSON only: {"steps": [{"take": "the fact", "outside": "the same fact, said plainly enough to check", "turn": "what it shows about their thing"}, {...}, {...}]}`
}

/** One drafted step: the fact, the same fact said plainly to check, and the unchecked turn. */
export interface StepDraft { take: string; outside: string; turn?: string }

/** Pure: the model's answer, or null if it isn't usable. */
export function readStep(raw: unknown): StepDraft | null {
  const r = (raw ?? {}) as Record<string, unknown>
  const take = typeof r.take === 'string' ? r.take.trim() : ''
  const outside = typeof r.outside === 'string' ? r.outside.trim() : ''
  const turn = typeof r.turn === 'string' ? r.turn.trim() : ''
  // One line: a fact, not a paragraph and not a question.
  const words = take.split(/\s+/).length
  if (!take || words < 4 || words > 28 || take.includes('?')) return null
  if (findVoiceViolations(take).length > 0) return null
  return turn ? { take, outside, turn } : { take, outside }
}

/** Pure: every usable candidate, in the model's order. Accepts the old single-step shape too. */
export function readSteps(raw: unknown): StepDraft[] {
  const r = (raw ?? {}) as Record<string, unknown>
  const list = Array.isArray(r.steps) ? r.steps : [r]
  return list.map(readStep).filter((x): x is StepDraft => x !== null).slice(0, 3)
}

interface SparkRow {
  id: string
  text: string
  project_id: string | null
  subject_id: string | null
  subject_kind: string | null
  sources: { kind: string; title: string; at?: string; url?: string }[] | null
  answered_at: string | null
}

/** The lines before this one, oldest first, for the card. Empty for a fresh take. */
export async function earlierLines(
  supabase: SupabaseClient, userId: string, spark: { text: string; subject_id?: string | null; subject_kind?: string | null },
): Promise<string[]> {
  if (spark.subject_kind !== 'thread' || !spark.subject_id) return []
  const { lines } = await loadChain(supabase, userId, spark as SparkRow)
  return lines.slice(0, -1)
}

/** Most rows walked back to find where a thread started. */
const MAX_WALK = 24

/** The steps up to and including this one, oldest first, and the row it started from. */
async function loadChain(supabase: SupabaseClient, userId: string, start: SparkRow): Promise<{ lines: string[]; root: SparkRow }> {
  const lines = [start.text]
  let root = start
  let at: SparkRow | null = start
  // Walk all the way back: line 1 is what every step is pulled against.
  while (at && at.subject_kind === 'thread' && at.subject_id && lines.length < MAX_WALK) {
    const { data }: { data: SparkRow[] | null } = await supabase.from('sparks')
      .select('id, text, project_id, subject_id, subject_kind, sources, answered_at')
      .eq('user_id', userId).eq('id', at.subject_id).limit(1) as never
    at = data?.[0] ?? null
    if (at) { lines.unshift(at.text); root = at }
  }
  return { lines, root }
}

/** Pure: the thread as the prompt sees it: line 1 always, then the last few steps, numbered as they really are. */
export function numbered(chain: string[]): string {
  const line = (t: string, i: number) => `${i + 1}. ${t}`
  if (chain.length <= THREAD_MEMORY) return chain.map(line).join('\n')
  const tail = chain.length - (THREAD_MEMORY - 1)
  return [line(chain[0], 0), `(${tail - 1} more steps)`, ...chain.slice(tail).map((t, i) => line(t, tail + i))].join('\n')
}

export type FurtherResult =
  | { ok: true; spark: Record<string, unknown> }
  | { ok: false; status: number; error: string; slow?: boolean }

export type LatestProjectThreadResult =
  | { ok: true; spark: Record<string, unknown> | null }
  | { ok: false; status: number; error: string }

/** Single Google-Search-grounded generation call shared by goFurther and startProjectThread. */
export async function generateGroundedStep(
  chain: string[],
  answer: string | undefined,
  threadContext: ThreadPromptContext,
  deadline: number,
  trace: string[],
  shown: string[] = [],
): Promise<{ step: StepDraft; link?: { title: string; url: string } } | null> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  let step: StepDraft | null = null
  let link: { title: string; url: string } | undefined
  let retryNote: string | undefined

  // A search-grounded draft finds the facts; a second, independent call
  // checks them (thread-check.ts): live, the draft's own "verify" let a
  // false step through. An unchecked fact never ships.
  for (let attempt = 0; attempt < 2 && !step && deadline - Date.now() > 3_500 + CHECK_MIN_MS; attempt++) {
    const left = Math.max(3_000, deadline - Date.now() - 1_000 - CHECK_MIN_MS)
    try {
      const prompt = `${THREAD_SYSTEM_INSTRUCTION}\n\n${threadPrompt(chain, answer?.trim() || undefined, retryNote, threadContext)}\n\nOnly cite a real, well-documented fact you are certain of before writing the JSON.`
      const response = await ai.models.generateContent({
        model: MODEL,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: 'low' } as never,
          maxOutputTokens: 1200,
          abortSignal: AbortSignal.timeout(Math.min(11_000, left)),
        },
      })
      const rawText = (response.text ?? '').replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').trim()
      const raw = parseModelJson(rawText)
      const candidates = readSteps(raw)
      if (!candidates.length) {
        trace.push('draft unusable')
        retryNote = 'Keep each under 28 words and in plain words.'
        continue
      }
      // A fact the thread or a recent take already told is not a next step
      // (fact-repeat.ts): live, af Klint and the Black Square X-ray each came
      // back one press after they were shown.
      const avoid = [...chain, ...shown]
      const fresh = candidates.filter(c => !repeatsAFact(c.take, avoid))
      if (!fresh.length) {
        trace.push(`all ${candidates.length} candidates repeat a fact already shown`)
        retryNote = `These were already shown, find something new: ${candidates.map(c => c.take).join(' / ')}`
        continue
      }
      const checkMs = Math.min(10_000, deadline - Date.now() - 500)
      if (checkMs < CHECK_MIN_MS) {
        trace.push('no time left to check the facts')
        break
      }
      const outcome = await pickCheckedStep(fresh, checkFactSafely, checkMs)
      if (!outcome.checked) {
        trace.push(`all ${fresh.length} failed the check: ${outcome.failed.join(' / ')}`)
        retryNote = `These failed a fact check, write different, plainly true facts: ${outcome.failed.join(' / ')}`
        continue
      }
      step = outcome.checked.step
      link = outcome.checked.link
      trace.push(`checked step${outcome.failed.length ? ` after ${outcome.failed.length} failed: ${outcome.failed.join(' / ')}` : ''}`)
    } catch (e) {
      trace.push(`draft failed: ${e instanceof Error ? e.message : String(e)}`)
      continue
    }
  }
  if (!step) return null
  // The fact is checked; the turn is gated (thread-turn.ts). A turn that
  // fails is dropped and the fact ships alone.
  const ground = turnGround(chain, threadContext)
  const turn = wantsTurn(chain.length, step.take, ground.anchor) ? readTurn(step.turn, step.take, ground) : null
  if (step.turn && !turn) trace.push(`turn dropped: ${step.turn}`)
  const { turn: _raw, ...fact } = step
  return { step: turn ? { ...fact, turn } : fact, link }
}

/** Pure: what the turn may stand on. Line 1 and the project are the anchor. */
export function turnGround(chain: string[], context: ThreadPromptContext): TurnGround {
  return {
    anchor: [chain[0] ?? '', context.project ?? ''].join('\n'),
    hasProject: !!context.project,
    theirs: [...chain.slice(1), context.corpusAnchors ?? '', context.tasteSignals ?? '', context.portrait ?? ''].join('\n'),
  }
}

/** Look up the latest thread spark (initial project_thread or a continuation) for a project. */
export async function getLatestProjectThread(
  supabase: SupabaseClient,
  userId: string,
  projectId: string,
): Promise<LatestProjectThreadResult> {
  const select = 'id, type, text, project_id, subject_id, subject_kind, shown_at, answered_at, expires_at, sources, projects(title)'
  const selectBare = 'id, type, text, project_id, subject_id, subject_kind, shown_at, answered_at, expires_at, projects(title)'
  let res: { data: unknown; error: { code?: string; message: string } | null } = await supabase
    .from('sparks')
    .select(select)
    .eq('user_id', userId)
    .eq('project_id', projectId)
    .in('subject_kind', ['project_thread', 'thread'])
    .order('created_at', { ascending: false })
    .limit(1)
  if (res.error && (res.error.code === '42703' || res.error.code === 'PGRST204')) {
    res = await supabase
      .from('sparks')
      .select(selectBare)
      .eq('user_id', userId)
      .eq('project_id', projectId)
      .in('subject_kind', ['project_thread', 'thread'])
      .order('created_at', { ascending: false })
      .limit(1)
  }
  if (res.error) return { ok: false, status: 500, error: res.error.message }
  const row = (res.data as (SparkRow & Record<string, unknown>)[] | null)?.[0] ?? null
  if (!row) return { ok: true, spark: null }
  const { lines } = await loadChain(supabase, userId, row)
  const earlier = lines.slice(0, -1)
  return { ok: true, spark: { ...row, earlier } }
}

/** Start a fresh thread directly on any project or idea, cross-pollinated with the rest of their corpus. */
export async function startProjectThread(
  supabase: SupabaseClient,
  userId: string,
  projectId: string,
  focusNote?: string,
  trace: string[] = [],
): Promise<FurtherResult> {
  const deadline = Date.now() + BUDGET_MS
  const [{ project, error: projectErr, notes: projectNotes }, fastContext, shown] = await Promise.all([
    loadProjectWithNotes(supabase, userId, projectId),
    loadFastThreadContext(supabase, userId),
    fetchShownSparkTexts(supabase, userId),
  ])

  if (projectErr) return { ok: false, status: 500, error: projectErr.message }
  if (!project) return { ok: false, status: 404, error: 'project not found' }

  const seedLine = buildProjectSeedLine({
    title: project.title,
    description: project.description,
    metadata: project.metadata,
    focusNote,
  })
  const chain = [seedLine]
  const threadContext = { ...mergeProjectNotesIntoContext(fastContext, project.title, projectNotes), project: seedLine }

  const generated = await generateGroundedStep(chain, undefined, threadContext, deadline, trace, shown)
  if (!generated) return { ok: false, status: 200, error: 'nothing held up', slow: true }
  const { step, link } = generated

  const now = new Date()
  const row: Record<string, unknown> = {
    user_id: userId,
    type: 'mull',
    text: stepText(step),
    project_id: project.id,
    subject_id: project.id,
    subject_kind: 'project_thread',
    sources: [
      { kind: 'project', title: project.title },
      ...(link ? [{ kind: 'link', ...link }] : []),
    ],
    shown_at: now.toISOString(),
    expires_at: new Date(now.getTime() + SHELF_LIFE_HOURS * 3600_000).toISOString(),
  }
  const select = 'id, type, text, project_id, shown_at, answered_at, expires_at, sources, projects(title)'
  let ins = await supabase.from('sparks').insert(row).select(select)
  if (ins.error && (ins.error.code === '42703' || ins.error.code === 'PGRST204')) {
    const { sources: _s, ...bare } = row
    ins = await supabase.from('sparks').insert(bare).select(select.replace(', sources', ''))
  }
  if (ins.error) return { ok: false, status: 500, error: ins.error.message }

  return { ok: true, spark: { ...(ins.data as Record<string, unknown>[])[0], earlier: [seedLine] } }
}

export interface FurtherInput {
  spark: SparkRow
  /** What the draft is pulled against: line 1 (a note's words, when it came from a note), then every step. */
  chain: string[]
  /** The steps alone, for the card. */
  lines: string[]
  threadContext: ThreadPromptContext
  shown: string[]
}

/** Everything one press reads, before any model call. Exported so a dry run can draft without writing. */
export async function prepareFurther(
  supabase: SupabaseClient, userId: string, sparkId: string,
): Promise<{ ok: true; input: FurtherInput } | { ok: false; status: number; error: string }> {
  const { data, error } = await supabase.from('sparks')
    .select('id, text, project_id, subject_id, subject_kind, sources, answered_at')
    .eq('user_id', userId).eq('id', sparkId).limit(1)
  if (error) return { ok: false, status: 500, error: error.message }
  const spark = (data as SparkRow[] | null)?.[0]
  if (!spark) return { ok: false, status: 404, error: 'take not found' }

  const [{ lines, root }, fastContext, shown] = await Promise.all([
    loadChain(supabase, userId, spark),
    loadFastThreadContext(supabase, userId),
    fetchShownSparkTexts(supabase, userId),
  ])
  // A thread pulled from a note keeps the note as line 1 on every press,
  // and carries the project the note is filed under.
  const note = root.subject_kind === 'note_thread' && root.subject_id
    ? await loadNoteAnchor(supabase, userId, root.subject_id)
    : null
  const chain = note ? [note.line, ...lines] : lines
  // The project rides beside the thread, never as its first line: as line 1
  // its title was read as the subject ("Zebra Crossing" → road history).
  const threadContext = await loadProjectContext(supabase, userId, fastContext, spark.project_id ?? note?.projectId ?? null)
  return { ok: true, input: { spark, chain, lines, threadContext, shown } }
}

export async function goFurther(
  supabase: SupabaseClient, userId: string, sparkId: string, answer?: string, trace: string[] = [],
): Promise<FurtherResult> {
  const deadline = Date.now() + BUDGET_MS
  const prepared = await prepareFurther(supabase, userId, sparkId)
  if (!prepared.ok) return prepared
  const { spark, chain, lines, threadContext, shown } = prepared.input

  const generated = await generateGroundedStep(chain, answer, threadContext, deadline, trace, shown)
  if (!generated) return { ok: false, status: 200, error: 'nothing held up', slow: true }
  const { step, link } = generated

  // The origin stays with every step, so "from" still says where it started.
  const origin = (spark.sources ?? []).filter(x => x.kind !== 'link')
  const now = new Date()
  // A thread pulled from a note (note-thread.ts) lives on the note, not on
  // Home: answered at birth so `today` never serves it as the take.
  const fromNote = spark.subject_kind === 'note_thread' || origin.some(x => x.kind === 'note')
  const row: Record<string, unknown> = {
    user_id: userId,
    type: 'mull',
    text: stepText(step),
    project_id: spark.project_id,
    subject_id: spark.id,
    subject_kind: 'thread',
    ...(fromNote ? { answered_at: now.toISOString() } : {}),
    sources: [...origin, ...(link ? [{ kind: 'link', ...link }] : [])],
    shown_at: now.toISOString(),
    expires_at: new Date(now.getTime() + SHELF_LIFE_HOURS * 3600_000).toISOString(),
  }
  const select = 'id, type, text, project_id, shown_at, answered_at, expires_at, sources, projects(title)'
  let ins = await supabase.from('sparks').insert(row).select(select)
  if (ins.error && (ins.error.code === '42703' || ins.error.code === 'PGRST204')) {
    const { sources: _s, ...bare } = row
    ins = await supabase.from('sparks').insert(bare).select(select.replace(', sources', ''))
  }
  if (ins.error) return { ok: false, status: 500, error: ins.error.message }

  if (!spark.answered_at) {
    await supabase.from('sparks').update({ answered_at: now.toISOString() }).eq('id', spark.id).eq('user_id', userId)
  }
  return { ok: true, spark: { ...(ins.data as Record<string, unknown>[])[0], earlier: lines } }
}
