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
 */

import { GoogleGenAI } from '@google/genai'
import { SchemaType, type ResponseSchema } from '@google/generative-ai'
import type { SupabaseClient } from '@supabase/supabase-js'
import { parseModelJson } from './schemas.js'
import { PLAIN_ENGLISH_RULES, findVoiceViolations } from './plain-english.js'
import { checkFactSafely } from './fact-check.js'
import { pickCheckedStep } from './thread-check.js'
import { SHELF_LIFE_HOURS } from './mull-generator.js'
import { loadPortrait, type Portrait } from './portrait.js'
import { filedProjectId, summaryText, type Corpus } from './mull-corpus.js'
import { isOutOfCorpus } from './project-state.js'
import { userSaid, isElicitedAnswer } from './corpus-provenance.js'
import { isSensitive } from './sensitive.js'
import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { repeatsAFact, fetchShownSparkTexts } from './fact-repeat.js'

const MODEL = MODELS.FLASH
/** How many steps back the prompt sees. Enough to not repeat itself. */
export const THREAD_MEMORY = 6
/** One press, whole: a grounded draft (~3-8s) plus an independent check of its candidates (~4-8s, in parallel). */
const BUDGET_MS = 24_000
/** The check needs at least this long to be worth starting. */
const CHECK_MIN_MS = 3_000

export interface ThreadStep { text: string }

export interface ThreadPromptContext {
  portrait?: string
  corpusAnchors?: string
  tasteSignals?: string
  /** The project the thread is filed under, as one line (title, what it is, their last words). */
  project?: string
}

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
- Use <portrait>, <corpus_anchors>, and <taste_signals> when present to occasionally land a line back on their real projects, notes, or 5★ tastes — never force it.
${PLAIN_ENGLISH_RULES}`

const THREAD_RESPONSE_SCHEMA: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    steps: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          take: { type: SchemaType.STRING },
          outside: { type: SchemaType.STRING },
        },
        required: ['take', 'outside'],
      },
    },
  },
  required: ['steps'],
}

export function buildThreadContext(portrait: Portrait | null, corpus: Corpus | null): ThreadPromptContext {
  const portraitText = portrait?.lines?.length
    ? portrait.lines.map(l => `- ${l.name}`).join('\n')
    : undefined

  if (!corpus) return { portrait: portraitText }

  const projects = corpus.rows
    .filter(r => r.kind === 'project')
    .slice(0, 12)
    .map(r => `- [${r.ref}] "${r.title}"${r.stage === 'idea' ? ' [stage: idea]' : ''}${r.text ? `: ${r.text.slice(0, 120)}` : ''}`)
  const notes = corpus.rows
    .filter(r => r.kind === 'memory' || r.kind === 'fragment')
    .slice(0, 12)
    .map(r => `- [${r.ref}] ${r.title ? `"${r.title}": ` : ''}${r.text.slice(0, 140)}`)
  const corpusAnchors = [...projects, ...notes].length > 0
    ? [...projects, ...notes].join('\n')
    : undefined

  const tasteRows = corpus.rows
    .filter(r => r.kind === 'list_item' && ((r.userRating ?? 0) >= 4 || r.reaction === 'make' || r.reaction === 'sparked'))
    .slice(0, 10)
    .map(r => `- [${r.ref}] ${r.text} (${r.meta})`)
  const tasteSignals = tasteRows.length > 0 ? tasteRows.join('\n') : undefined

  return { portrait: portraitText, corpusAnchors, tasteSignals }
}

export function threadPrompt(chain: string[], answer?: string, retryNote?: string, context?: ThreadPromptContext): string {
  const contextBlocks = [
    context?.portrait ? `<portrait>\n${context.portrait}\n</portrait>` : '',
    context?.corpusAnchors ? `<corpus_anchors>\n${context.corpusAnchors}\n</corpus_anchors>` : '',
    context?.tasteSignals ? `<taste_signals>\n${context.tasteSignals}\n</taste_signals>` : '',
    context?.project ? `<their_project>\n${context.project}\n</their_project>\nThe thread is filed under this project. Its title is a name they chose, not a subject: never follow the words of the title (a mix series called "Zebra Crossing" is not about roads).` : '',
  ].filter(Boolean).join('\n\n')
  const back = comesBack(chain, answer)

  return `A curious friend is following one thread with someone, a line at a time. It started from something they said, in line 1.
${contextBlocks ? `\n${contextBlocks}\n` : ''}
THE THREAD SO FAR:
<thread_history>
${chain.map((t, i) => `${i + 1}. ${t}`).join('\n')}
</thread_history>
${answer ? `\nWHAT THEY SAID BACK TO THE LAST STEP, in their words -- build on this, it matters more than anything above:\n<user_reply>\n${answer}\n</user_reply>\n` : ''}
Write THREE different candidates for the NEXT LINE, best first. Each is one plain, surprising fact that a curious person would not guess, found by pulling this thread${answer ? ', starting from what they just said' : ''}.
- Each candidate goes a different way: a different field, place or person. Not three versions of one fact.
- Do NOT answer the question the last line asks. If it wonders how many, or whether, leave that open. Open a door next to it instead, with something that makes the question stranger.
- One sentence, under 20 words, naming the specific thing (a person, place, year or experiment). Like: "Horseflies crash into the stripes and can't land." Then: "Japanese farmers painted stripes on cows, and fly bites halved."
- Not a general finding ("readers miss changes"). A named, concrete case.
- No question. No "you". No moral, no wondering, no "what if".
- Only facts you are certain are true; each is checked against the web. Encyclopedia wording, no absolutes ("halved", not "stopped").
- Never clever: no big ideas, no debunking. A fact about the thing itself.
- Never a fact already in the thread, in new words. Each line must tell them something the lines above did not.
${back
    ? `- THIS LINE COMES BACK. The thread has been away for a while. The FIRST candidate must be a true, named case about the kind of thing they make${context?.project ? ' in <their_project>' : ''} or one of their notes (for a DJ mix: a real mix, record, DJ or cover; for a book: a real book or writer), that sits next to where the thread has got to. Still a fact about the world, still no "you". The other two may go on.\n`
    : '- Every few lines, one may land back on something of theirs -- a note, project, or taste anchor from <corpus_anchors> / <taste_signals> -- in one plain line. Never force it.\n'}- No advice, no tasks, nothing about their health or family.
${retryNote ? `- ${retryNote}\n` : ''}${PLAIN_ENGLISH_RULES}

JSON only: {"steps": [{"take": "the line", "outside": "the same fact, said plainly enough to check"}, {...}, {...}]}`
}

/** Pure: the model's answer, or null if it isn't usable. */
export function readStep(raw: unknown): { take: string; outside: string } | null {
  const r = (raw ?? {}) as Record<string, unknown>
  const take = typeof r.take === 'string' ? r.take.trim() : ''
  const outside = typeof r.outside === 'string' ? r.outside.trim() : ''
  // One line: a fact, not a paragraph and not a question.
  const words = take.split(/\s+/).length
  if (!take || words < 4 || words > 28 || take.includes('?')) return null
  if (findVoiceViolations(take).length > 0) return null
  return { take, outside }
}

/** Pure: every usable candidate, in the model's order. Accepts the old single-step shape too. */
export function readSteps(raw: unknown): { take: string; outside: string }[] {
  const r = (raw ?? {}) as Record<string, unknown>
  const list = Array.isArray(r.steps) ? r.steps : [r]
  return list.map(readStep).filter((x): x is { take: string; outside: string } => x !== null).slice(0, 3)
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
  const chain = await loadChain(supabase, userId, spark as SparkRow)
  return chain.slice(0, -1)
}

/** The steps up to and including this one, oldest first. */
async function loadChain(supabase: SupabaseClient, userId: string, start: SparkRow): Promise<string[]> {
  const chain = [start.text]
  let at: SparkRow | null = start
  while (at && at.subject_kind === 'thread' && at.subject_id && chain.length < THREAD_MEMORY) {
    const { data }: { data: SparkRow[] | null } = await supabase.from('sparks')
      .select('id, text, project_id, subject_id, subject_kind, sources, answered_at')
      .eq('user_id', userId).eq('id', at.subject_id).limit(1) as never
    at = data?.[0] ?? null
    if (at) chain.unshift(at.text)
  }
  return chain
}

export type FurtherResult =
  | { ok: true; spark: Record<string, unknown> }
  | { ok: false; status: number; error: string; slow?: boolean }

export type LatestProjectThreadResult =
  | { ok: true; spark: Record<string, unknown> | null }
  | { ok: false; status: number; error: string }

export interface ProjectSeedInput {
  title: string
  description?: string | null
  metadata?: Record<string, unknown> | null
  focusNote?: string | null
}

/** Pure: combine a project's title, summary/description, and optional focus note into a seed line. */
export function buildProjectSeedLine(input: ProjectSeedInput): string {
  const title = input.title.trim()
  const metaSummary = (input.metadata?.summary as { text?: unknown } | null | undefined)?.text
  const rawSummary = typeof metaSummary === 'string' && metaSummary.trim()
    ? metaSummary.trim()
    : (typeof input.description === 'string' ? input.description.trim() : '')
  const summary = rawSummary && rawSummary.toLowerCase() !== title.toLowerCase()
    ? rawSummary.slice(0, 240)
    : ''
  const focus = typeof input.focusNote === 'string' && input.focusNote.trim()
    ? input.focusNote.trim().slice(0, 160)
    : ''
  return [title, summary, focus].filter(Boolean).join(' — ')
}

/** Pure: prepend up to 5 recent notes filed under this project into the thread context anchors. */
export function mergeProjectNotesIntoContext(
  context: ThreadPromptContext,
  projectTitle: string,
  notes: { title?: string | null; body?: string | null }[],
): ThreadPromptContext {
  const projectLines = notes
    .slice(0, 5)
    .map((m, i) => {
      const title = typeof m.title === 'string' && m.title.trim() ? `"${m.title.trim()}": ` : ''
      const body = typeof m.body === 'string' ? m.body.trim().slice(0, 140) : ''
      const text = `${title}${body}`.trim()
      return text ? `- [PN${i + 1}] (${projectTitle}) ${text}` : ''
    })
    .filter(Boolean)
  if (projectLines.length === 0) return context
  const combined = [projectLines.join('\n'), context.corpusAnchors].filter(Boolean).join('\n')
  return { ...context, corpusAnchors: combined }
}

/**
 * Lightweight context fetch for "Go further" (~150ms instead of full loadCorpus).
 * Fetches only the tiny slice that buildThreadContext actually uses.
 */
export async function loadFastThreadContext(
  supabase: SupabaseClient,
  userId: string,
): Promise<ThreadPromptContext> {
  const [portrait, projectsRes, memoriesRes, tasteRes] = await Promise.all([
    loadPortrait(supabase, userId).catch(() => null),
    supabase
      .from('projects')
      .select('id, title, description, metadata')
      .eq('user_id', userId)
      .neq('status', 'archived')
      .order('updated_at', { ascending: false })
      .limit(10),
    supabase
      .from('memories')
      .select('id, title, body, tags')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('list_items')
      .select('content, user_rating')
      .eq('user_id', userId)
      .gte('user_rating', 4)
      .order('updated_at', { ascending: false })
      .limit(8),
  ])

  const portraitText = portrait?.lines?.length
    ? portrait.lines.map(l => `- ${l.name}`).join('\n')
    : undefined

  const projects = (projectsRes.data || []).map((p: any, i: number) => {
    const stage = p.metadata?.stage === 'idea' ? ' [stage: idea]' : ''
    const desc = typeof p.description === 'string' && p.description.trim() ? `: ${p.description.trim().slice(0, 120)}` : ''
    return `- [P${i + 1}] "${p.title}"${stage}${desc}`
  })
  const notes = userSaid((memoriesRes.data || []) as any[])
    .filter((m: any) => !isElicitedAnswer(m.body) && !isSensitive(m.title) && !isSensitive(m.body))
    .slice(0, 10)
    .map((m: any, i: number) => {
      const title = m.title ? `"${m.title}": ` : ''
      const body = typeof m.body === 'string' ? m.body.trim().slice(0, 140) : ''
      return `- [N${i + 1}] ${title}${body}`
    })
  const corpusAnchors = [...projects, ...notes].length > 0
    ? [...projects, ...notes].join('\n')
    : undefined

  const tasteRows = (tasteRes.data || [])
    .filter((t: any) => typeof t.content === 'string' && t.content.trim())
    .map((t: any, i: number) => `- [L${i + 1}] ${t.content.trim()} (${t.user_rating}★)`)
  const tasteSignals = tasteRows.length > 0 ? tasteRows.join('\n') : undefined

  return { portrait: portraitText, corpusAnchors, tasteSignals }
}

/** Single Google-Search-grounded generation call shared by goFurther and startProjectThread. */
export async function generateGroundedStep(
  chain: string[],
  answer: string | undefined,
  threadContext: ThreadPromptContext,
  deadline: number,
  trace: string[],
  shown: string[] = [],
): Promise<{ step: { take: string; outside: string }; link?: { title: string; url: string } } | null> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  let step: { take: string; outside: string } | null = null
  let link: { title: string; url: string } | undefined
  let retryNote: string | undefined

  // A search-grounded draft finds the facts; a second, independent call
  // checks them (thread-check.ts): live, the draft's own "verify" let a
  // false step through. An unchecked fact never ships.
  for (let attempt = 0; attempt < 2 && !step && deadline - Date.now() > 3_500 + CHECK_MIN_MS; attempt++) {
    const left = Math.max(3_000, deadline - Date.now() - 1_000 - CHECK_MIN_MS)
    try {
      const prompt = `${THREAD_SYSTEM_INSTRUCTION}\n\n${threadPrompt(chain, answer?.trim() || undefined, retryNote, threadContext)}\n\nUse Google Search right now to verify your best candidate fact before writing the JSON.`
      const response = await ai.models.generateContent({
        model: MODEL,
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          thinkingConfig: { thinkingLevel: 'low' } as never,
          maxOutputTokens: 512,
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
  return step ? { step, link } : null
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
  const chain = await loadChain(supabase, userId, row)
  const earlier = chain.slice(0, -1)
  return { ok: true, spark: { ...row, earlier } }
}

/** Fetch a project and up to 5 most recent notes filed under it. */
async function loadProjectWithNotes(
  supabase: SupabaseClient,
  userId: string,
  projectId: string,
) {
  const memoriesQuery = () => supabase.from('memories').select('id, title, body, created_at').eq('user_id', userId)
  const [projectRes, pinnedRes, linkedRes, triagedRes] = await Promise.all([
    supabase
      .from('projects')
      .select('id, title, description, metadata')
      .eq('id', projectId)
      .eq('user_id', userId)
      .maybeSingle(),
    memoriesQuery()
      .filter('source_reference', 'eq', JSON.stringify(`project:${projectId}`))
      .order('created_at', { ascending: false })
      .limit(5),
    memoriesQuery()
      .filter('source_reference->>type', 'eq', 'project')
      .filter('source_reference->>id', 'eq', projectId)
      .order('created_at', { ascending: false })
      .limit(5),
    memoriesQuery()
      .filter('triage->>project_id', 'eq', projectId)
      .order('created_at', { ascending: false })
      .limit(5),
  ])

  const project = projectRes.data as {
    id: string
    title: string
    description: string | null
    metadata: Record<string, unknown> | null
  } | null

  // Dedupe up to 5 most recent notes filed under this project.
  const seen = new Set<string>()
  const notes = [
    ...(pinnedRes.data ?? []),
    ...(linkedRes.data ?? []),
    ...(triagedRes.data ?? []),
  ]
    .filter((m: any) => {
      if (!m?.id || seen.has(m.id)) return false
      seen.add(m.id)
      return true
    })
    .sort((a: any, b: any) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
    .slice(0, 5)

  return { project, error: projectRes.error, notes }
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
    text: step.take,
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

const COLLISION_RESPONSE_SCHEMA: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    take: { type: SchemaType.STRING },
    borrowedFrom: { type: SchemaType.STRING },
  },
  required: ['take', 'borrowedFrom'],
}

/** Pure: prompt for borrowing one concrete structure, constraint, or observation from another world. */
export function collisionPrompt(
  targetTitle: string,
  targetContext: string,
  otherWorldsText: string,
  retryNote?: string,
): string {
  return `You are a sharp, observant friend helping someone cross-pollinate their own work.

TARGET PROJECT:
<target_project>
Title: ${targetTitle}
${targetContext.trim() || '(no extra notes yet)'}
</target_project>

OTHER WORLDS (their other projects, top-rated tastes, and recent notes from elsewhere):
<other_worlds>
${otherWorldsText.trim()}
</other_worlds>

Pick ONE specific item from <other_worlds> (a different project, a top-rated book/film/album/taste item, or a voice note from elsewhere) and write a concrete, plain-English 1–2 sentence bridge showing how a specific structure, constraint, or observation from that other world opens up "${targetTitle}".
- Ground it strictly in what is actually written in <other_worlds> — never invent details, quotes, or items not listed there.
- Put the exact short title or label of the item you picked from <other_worlds> in "borrowedFrom".
- Under 45 words total. One or two crisp sentences.
- Zero filler, zero preamble, zero advice, zero tasks, zero moralising, zero "you should" or "try to".
- State the structural connection directly — show how the piece from the other world reframes or opens up "${targetTitle}".
${retryNote ? `- ${retryNote}\n` : ''}${PLAIN_ENGLISH_RULES}

JSON only: {"take": "1-2 concrete plain-English sentences under 45 words", "borrowedFrom": "Exact short title from <other_worlds>"}`
}

/** Pure: parse and validate a collision response (plain English, under 45 words, non-empty borrowedFrom). */
export function parseCollision(raw: unknown): { take: string; borrowedFrom: string } | null {
  const parsed = typeof raw === 'string' ? parseModelJson(raw) : raw
  if (!parsed || typeof parsed !== 'object') return null
  const r = parsed as Record<string, unknown>
  const take = typeof r.take === 'string' ? r.take.trim() : ''
  const rawBorrowed = typeof r.borrowedFrom === 'string'
    ? r.borrowedFrom
    : (typeof r.borrowed_from === 'string' ? r.borrowed_from : '')
  const borrowedFrom = rawBorrowed.trim()
  if (!take || !borrowedFrom) return null
  const words = take.split(/\s+/).filter(Boolean).length
  if (words < 4 || words >= 45) return null
  if (findVoiceViolations(take).length > 0) return null
  return { take, borrowedFrom }
}

/** Borrow from another world: cross-pollinate this project with one specific item from the rest of their corpus. */
export async function startProjectCollision(
  supabase: SupabaseClient,
  userId: string,
  projectId: string,
  trace: string[] = [],
): Promise<FurtherResult> {
  const deadline = Date.now() + BUDGET_MS
  const memoriesQuery = () => supabase.from('memories').select('id, title, body, created_at').eq('user_id', userId)

  const [
    projectRes,
    pinnedRes,
    linkedRes,
    triagedRes,
    otherProjectsRes,
    tasteRes,
    otherNotesRes,
  ] = await Promise.all([
    supabase
      .from('projects')
      .select('id, title, description, last_closeout_text, metadata')
      .eq('id', projectId)
      .eq('user_id', userId)
      .maybeSingle(),
    memoriesQuery()
      .filter('source_reference', 'eq', JSON.stringify(`project:${projectId}`))
      .order('created_at', { ascending: false })
      .limit(5),
    memoriesQuery()
      .filter('source_reference->>type', 'eq', 'project')
      .filter('source_reference->>id', 'eq', projectId)
      .order('created_at', { ascending: false })
      .limit(5),
    memoriesQuery()
      .filter('triage->>project_id', 'eq', projectId)
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('projects')
      .select('id, title, description, last_closeout_text, state, status, metadata')
      .eq('user_id', userId)
      .neq('id', projectId)
      .order('updated_at', { ascending: false })
      .limit(25),
    supabase
      .from('list_items')
      .select('id, content, user_rating, lists(title, type)')
      .eq('user_id', userId)
      .gte('user_rating', 4)
      .order('user_rating', { ascending: false })
      .limit(8),
    supabase
      .from('memories')
      .select('id, title, body, created_at, source_reference, triage, tags')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30),
  ])

  if (projectRes.error) return { ok: false, status: 500, error: projectRes.error.message }
  const project = projectRes.data as {
    id: string
    title: string
    description: string | null
    last_closeout_text: string | null
    metadata: Record<string, unknown> | null
  } | null
  if (!project) return { ok: false, status: 404, error: 'project not found' }

  // Dedupe up to 5 most recent notes filed under this target project.
  const seenTarget = new Set<string>()
  const targetNotes = [
    ...(pinnedRes.data ?? []),
    ...(linkedRes.data ?? []),
    ...(triagedRes.data ?? []),
  ]
    .filter((m: any) => {
      if (!m?.id || seenTarget.has(m.id)) return false
      seenTarget.add(m.id)
      return true
    })
    .sort((a: any, b: any) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
    .slice(0, 5)

  const targetSummary = summaryText(project) ?? (typeof project.description === 'string' ? project.description.trim() : '')
  const targetParts: string[] = []
  if (targetSummary) targetParts.push(`Summary: ${targetSummary.slice(0, 260)}`)
  if (typeof project.last_closeout_text === 'string' && project.last_closeout_text.trim()) {
    targetParts.push(`Last closeout: ${project.last_closeout_text.trim().slice(0, 200)}`)
  }
  if (targetNotes.length > 0) {
    const noteLines = targetNotes
      .map((m: any) => {
        const t = typeof m.title === 'string' && m.title.trim() ? `"${m.title.trim()}": ` : ''
        const b = typeof m.body === 'string' ? m.body.trim().slice(0, 160) : ''
        return `${t}${b}`.trim()
      })
      .filter(Boolean)
      .map(line => `- ${line}`)
    if (noteLines.length > 0) targetParts.push(`Recent notes:\n${noteLines.join('\n')}`)
  }
  const targetContext = targetParts.join('\n')

  // Build <other_worlds> strictly excluding projectId.
  const otherProjects = ((otherProjectsRes.data ?? []) as any[])
    .filter(p => p?.id && p.id !== projectId && !isOutOfCorpus(p))
    .slice(0, 10)
    .map(p => {
      const sum = summaryText(p) ?? (typeof p.description === 'string' ? p.description.trim() : '')
      const closeout = typeof p.last_closeout_text === 'string' && p.last_closeout_text.trim()
        ? ` | last closeout: ${p.last_closeout_text.trim().slice(0, 120)}`
        : ''
      return `- [Project] ${p.title}${sum ? `: ${sum.slice(0, 160)}` : ''}${closeout}`
    })

  const tasteItems = ((tasteRes.data ?? []) as any[])
    .filter(t => typeof t?.content === 'string' && t.content.trim())
    .slice(0, 8)
    .map(t => {
      const listMeta = Array.isArray(t.lists) ? t.lists[0] : t.lists
      const listLabel = listMeta?.title ? ` (${listMeta.title})` : ''
      return `- [Taste ${t.user_rating}★] ${t.content.trim()}${listLabel}`
    })

  const otherNotes = userSaid((otherNotesRes.data ?? []) as any[])
    .filter(m =>
      m?.id &&
      !seenTarget.has(m.id) &&
      filedProjectId(m) !== projectId &&
      !isElicitedAnswer(m.body) &&
      typeof m.body === 'string' &&
      m.body.trim(),
    )
    .slice(0, 10)
    .map(m => {
      const title = typeof m.title === 'string' && m.title.trim() ? `"${m.title.trim()}": ` : ''
      return `- [Note] ${title}${m.body.trim().slice(0, 160)}`
    })

  const sections: string[] = []
  if (otherProjects.length > 0) sections.push(`Other projects:\n${otherProjects.join('\n')}`)
  if (tasteItems.length > 0) sections.push(`Top-rated tastes:\n${tasteItems.join('\n')}`)
  if (otherNotes.length > 0) sections.push(`Recent notes from elsewhere:\n${otherNotes.join('\n')}`)

  if (sections.length === 0) {
    return { ok: false, status: 200, error: 'nothing in other worlds yet', slow: true }
  }

  const otherWorldsText = sections.join('\n\n')
  let parsed: { take: string; borrowedFrom: string } | null = null
  let retryNote: string | undefined

  for (let attempt = 0; attempt < 2 && !parsed && deadline - Date.now() > 3_000; attempt++) {
    const left = Math.max(3_000, deadline - Date.now() - 1_000)
    try {
      const raw = await generateText(
        collisionPrompt(project.title, targetContext, otherWorldsText, retryNote),
        {
          model: MODELS.FLASH,
          thinkingLevel: 'low',
          responseFormat: 'json',
          responseSchema: COLLISION_RESPONSE_SCHEMA,
          maxTokens: 320,
          timeoutMs: Math.min(11_000, left),
        },
      )
      parsed = parseCollision(raw)
      if (!parsed) {
        trace.push('collision draft unusable')
        retryNote = 'Keep "take" under 45 words in plain everyday English, and include "borrowedFrom".'
      }
    } catch (e) {
      trace.push(`collision draft failed: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  if (!parsed) return { ok: false, status: 200, error: 'nothing held up', slow: true }

  const now = new Date()
  const row: Record<string, unknown> = {
    user_id: userId,
    type: 'mull',
    text: parsed.take,
    project_id: project.id,
    subject_id: project.id,
    subject_kind: 'project_thread',
    sources: [
      { kind: 'project', title: project.title },
      { kind: 'borrow', title: parsed.borrowedFrom },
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

  return { ok: true, spark: { ...(ins.data as Record<string, unknown>[])[0], earlier: [] } }
}

export async function goFurther(
  supabase: SupabaseClient, userId: string, sparkId: string, answer?: string, trace: string[] = [],
): Promise<FurtherResult> {
  const deadline = Date.now() + BUDGET_MS
  const { data, error } = await supabase.from('sparks')
    .select('id, text, project_id, subject_id, subject_kind, sources, answered_at')
    .eq('user_id', userId).eq('id', sparkId).limit(1)
  if (error) return { ok: false, status: 500, error: error.message }
  const spark = (data as SparkRow[] | null)?.[0]
  if (!spark) return { ok: false, status: 404, error: 'take not found' }

  const [chain, fastContext, projectData, shown] = await Promise.all([
    loadChain(supabase, userId, spark),
    loadFastThreadContext(supabase, userId),
    spark.project_id ? loadProjectWithNotes(supabase, userId, spark.project_id) : Promise.resolve(null),
    fetchShownSparkTexts(supabase, userId),
  ])

  // The project rides beside the thread, never as its first line: as line 1
  // its title was read as the subject ("Zebra Crossing" → road history).
  let threadContext = fastContext
  if (projectData?.project) {
    const seedLine = buildProjectSeedLine({
      title: projectData.project.title,
      description: projectData.project.description,
      metadata: projectData.project.metadata,
    })
    threadContext = {
      ...mergeProjectNotesIntoContext(fastContext, projectData.project.title, projectData.notes),
      project: seedLine || undefined,
    }
  }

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
    text: step.take,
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
  return { ok: true, spark: { ...(ins.data as Record<string, unknown>[])[0], earlier: chain } }
}
