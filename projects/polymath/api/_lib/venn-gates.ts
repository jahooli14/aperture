/**
 * The checks an episode script passes before anyone records it. Pure + tested,
 * apart from the one judge call. See venn-insight.ts for why.
 *
 * Code catches what code can (a read-back of their words, a made-up
 * comparison, a chapter nobody mentioned); one cheap read catches the rest
 * (a claim no source supports, a line that contradicts another). A script that
 * fails after one redraft is never recorded.
 */

import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { parseModelJson } from './schemas.js'
import { checkFactSafely, type FactCheck } from './fact-check.js'
import { HOSTS } from './walk-script.js'
import {
  isChecked, mindReading, parseVennJson, stagedFight, strayFigure,
  type ParsedVennScript,
} from './venn-script.js'
import { cutAtWord } from './venn-insight.js'

const bare = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const NUMBER_WORDS: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', sixteen: '16', seventeen: '17',
  eighteen: '18', nineteen: '19', twenty: '20',
}
const NUM = `\\d+|${Object.keys(NUMBER_WORDS).join('|')}`
// Things that say how far along the work is. "parts", "pieces" and "steps" are
// left out: hosts use them for anything ("two parts to this").
const NOUNS = 'chapters?|pages?|scenes?|tracks?|mix(?:es)?|canvas(?:es)?|paintings?|drafts?|sections?|verses?|photos?|songs?'

/** "chapter five" and "chapter 5" read the same. Pure. */
function digits(text: string): string {
  return text.toLowerCase().replace(new RegExp(`\\b(${Object.keys(NUMBER_WORDS).join('|')})\\b`, 'g'), w => NUMBER_WORDS[w])
}

// ---------------------------------------------------------------------------
// Hard checks: any one of these and the script is redrafted.

/**
 * A turn that reads their words back: a run of six of their own words in a
 * row, or a quoted span of five or more. Pure.
 * Why: raw notes carry "like", "yeah", "I guess"; quoted back they sound sloppy
 * (owner, 20 Dec 2026). Say the sense instead.
 */
export function readsBack(script: ParsedVennScript, theirWords: string[], run = 6): string | null {
  const grams = new Set<string>()
  for (const t of theirWords) {
    const w = bare(t).split(' ').filter(Boolean)
    for (let i = 0; i + run <= w.length; i++) grams.add(w.slice(i, i + run).join(' '))
  }
  for (const turn of script.turns) {
    for (const m of turn.line.matchAll(/[“"]([^”"]{12,})[”"]/g)) {
      if (bare(m[1]).split(' ').length >= 5) return turn.line.trim()
    }
    const w = bare(turn.line).split(' ').filter(Boolean)
    for (let i = 0; i + run <= w.length; i++) if (grams.has(w.slice(i, i + run).join(' '))) return turn.line.trim()
  }
  return null
}

/** Their own comparisons and stock phrases. Never wanted, whatever the outside cases say. */
const OWN_COMPARISON = new RegExp([
  String.raw`\b(?:it'?s|that'?s|this is|is|are|was|were|looks?|sounds?)\s+(?:a bit |kind of |sort of |just |exactly |basically |almost |much )?like\s+(?:a|an|the|someone|trying|when|polishing|building|painting|putting|cooking|driving)\b`,
  String.raw`\bimagine\b`,
  String.raw`\bpicture (?:this|a|an|the|yourself)\b`,
  String.raw`\bthink of (?:it|this|that) as\b`,
  String.raw`\bthe equivalent of\b`,
  String.raw`\b(?:polishing the (?:front )?(?:door|doorknob|brass|silver)|plumbing(?:'s| is| isn't)? (?:not|even)|cart before the horse|elephant in the room|tip of the iceberg|at the end of the day|move the needle|game[- ]changer|low[- ]hanging fruit|rabbit hole|deep dive|double down|silver bullet|north star|paradigm|a recipe for)\b`,
  String.raw`\b(?:the (?:insight|point|takeaway) (?:here )?is|the central question is|all (?:three|two) (?:of (?:these|them) )?(?:focus|come down|center|centre|share|test|track)|both (?:moments|notes|things) come down|that raises (?:a|the) (?:basic|central|big) )\b`,
  String.raw`\bas if you (?:were|had)\b`,
  String.raw`\bit'?s (?:a )?(?:bit )?(?:like|as though)\b`,
].join('|'), 'i')

/**
 * A closing question that is a this-or-that ("A, or B?"). A reviewer heard four
 * episodes and every one ended that way, sorting her notes into the hosts' two
 * boxes. A question to mull is open: why, what would, how. Pure.
 */
export function eitherOrEnding(script: ParsedVennScript): string | null {
  const last = script.turns[script.turns.length - 1]?.line.trim() ?? ''
  const q = [script.carry ?? '', last].find(t => /\?["”')]*\s*$/.test(t.trim()))
  if (!q) return null
  const sentence = q.trim().split(/(?<=[.!?])\s+/).pop() ?? q
  return /\b(?:or|versus|vs\.?)\b/i.test(sentence) ? sentence : null
}

export function ownComparison(script: ParsedVennScript): string | null {
  for (const t of script.turns) if (OWN_COMPARISON.test(t.line)) return t.line.trim()
  return null
}

/**
 * A chapter, page, track, number of things that nobody wrote. Pure.
 * Why: "You recently finished rewriting the first four chapters and moved on to
 * chapter five", when the last Update said chapter 1 done, chapter 2 next.
 * `allowed` is their words, the project state and the outside cases.
 */
export function inventedSpecific(script: ParsedVennScript, allowed: string[]): string | null {
  const ok = ` ${bare(digits(allowed.join(' ')))} `
  const after = new RegExp(`\\b(${NOUNS})\\s+(${NUM})\\b`, 'gi')
  const before = new RegExp(`\\b(${NUM})\\s+(?:more\\s+|full\\s+|whole\\s+)?(${NOUNS})\\b`, 'gi')
  // Is this number said near this kind of thing anywhere in the sources?
  const said = (noun: string, n: string) => {
    const stem = noun.slice(0, 4)
    return new RegExp(`\\b${stem}\\w*(?:\\s+\\w+){0,3}?\\s+${n}\\b|\\b${n}\\b(?:\\s+\\w+){0,3}?\\s+${stem}\\w*`).test(ok)
  }
  for (const turn of script.turns) {
    const line = digits(turn.line)
    for (const m of line.matchAll(after)) if (!said(m[1], m[2])) return turn.line.trim()
    // "one chapter" is just a way of speaking; a bigger count is a claim.
    for (const m of line.matchAll(before)) if (m[1] !== '1' && !said(m[2], m[1])) return turn.line.trim()
  }
  return null
}

const NOT_NAMES = new Set(['i', 'i\'m', 'i\'ll', 'i\'ve', 'i\'d', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'english', 'british', 'american', 'french', 'german', 'latin', 'god', 'christmas', 'a', 'the'])

/**
 * A name mid-sentence that is in none of the sources: "Oscar the dog" (Oscar is
 * the owner's child; the dog is a character in the novel). Softer than the
 * checks above: a real proper noun from general knowledge can trip it, so it
 * only costs one redraft. Pure.
 */
export function strayName(script: ParsedVennScript, allowed: string[]): string | null {
  const known = new Set(bare(allowed.join(' ')).split(' '))
  for (const h of Object.values(HOSTS)) known.add(h.toLowerCase())
  for (const turn of script.turns) {
    const line = turn.line
    for (const m of line.matchAll(/(?<![.!?]\s)(?<!^)(?<!["“]\s?)\b([A-Z][a-z]{2,})\b/g)) {
      const w = m[1].toLowerCase()
      if (NOT_NAMES.has(w) || known.has(w)) continue
      return `${m[1]}: ${line.trim()}`
    }
  }
  return null
}

export type Problem =
  | { kind: 'reads_back' | 'comparison' | 'invented' | 'figure' | 'mind' | 'fight' | 'name' | 'either_or'; line: string }

/** The first thing wrong with a script, in order of how much it matters. Pure. */
export function scriptProblem(
  script: ParsedVennScript,
  ctx: { theirWords: string[]; allowed: string[] },
): Problem | null {
  const quote = readsBack(script, ctx.theirWords)
  if (quote) return { kind: 'reads_back', line: quote }
  const cmp = ownComparison(script)
  if (cmp) return { kind: 'comparison', line: cmp }
  const inv = inventedSpecific(script, ctx.allowed)
  if (inv) return { kind: 'invented', line: inv }
  const fig = strayFigure(script, ctx.allowed)
  if (fig) return { kind: 'figure', line: fig }
  // A question can ask "is it because you…" without claiming it: only statements count.
  const mind = mindReading({ ...script, turns: script.turns.filter(t => !/\?["”')]*\s*$/.test(t.line.trim())) }, ctx.allowed)
  if (mind) return { kind: 'mind', line: mind }
  const fight = stagedFight(script)
  if (fight) return { kind: 'fight', line: fight }
  const either = eitherOrEnding(script)
  if (either) return { kind: 'either_or', line: either }
  const name = strayName(script, ctx.allowed)
  if (name) return { kind: 'name', line: name }
  return null
}

/** Told to the redraft. Pure. */
export function problemNote(p: Problem): string {
  const line = p.line.slice(0, 140)
  switch (p.kind) {
    case 'reads_back':
      return `\n\nYOUR LAST DRAFT READ THEIR WORDS BACK: "${line}". Never quote or copy their notes. Say what each one is about in your own words, one clause, without their "like" and "yeah". Same rules as above.`
    case 'comparison':
      return `\n\nYOUR LAST DRAFT MADE ITS OWN COMPARISON OR USED A STOCK PHRASE: "${line}". Cut it. No "it's like", no "imagine", no metaphor of the hosts' own: say the plain thing instead. Same rules as above.`
    case 'invented':
      return `\n\nYOUR LAST DRAFT STATED A CHAPTER, PAGE, TRACK OR COUNT NOBODY WROTE: "${line}". Say nothing about where they are in the work beyond PROJECT STATE and their own words. Same rules as above.`
    case 'figure':
      return `\n\nYOUR LAST DRAFT STATED A FIGURE NOBODY CHECKED: "${p.line}". Use no number, height, distance or date that is not in an outside view or in their words. Same rules as above.`
    case 'mind':
      return `\n\nYOUR LAST DRAFT SAID WHAT THEY DID OR FELT: "${line}". Only they can say that. Say what they wrote, and what the outside views show. Same rules as above.`
    case 'fight':
      return `\n\nYOUR LAST DRAFT STAGED AN ARGUMENT: "${line}". Cut every "I disagree", "fair enough", "you win that". The disagreement is between the two outside cases, not the hosts. Same rules as above.`
    case 'either_or':
      return `\n\nYOUR LAST DRAFT ENDED ON A THIS-OR-THAT QUESTION: "${line}". Rewrite the ending as an open question with no "or" in it: a why, a what would have to be true, or a what would you lose. Same rules as above.`
    case 'name':
      return `\n\nYOUR LAST DRAFT USED A NAME THAT IS IN NONE OF THE SOURCES: "${line}". Use only names written in THEIR THINGS, PROJECT STATE or OUTSIDE VIEWS, and never give a character or person a name or role that is not written there. Same rules as above.`
  }
}

// ---------------------------------------------------------------------------
// The judge: one cheap read before the voice step.

export interface JudgeResult {
  unsupported: { line: number; why: string }[]
  filler: { line: number; why: string }[]
  contradicts: { line: number; why: string }[]
  newView: number
  /** How differently the two outside views answer the question, 0 to 10. Null when there are not two. */
  contrast: number | null
}

export interface JudgeSources {
  things: string[]
  state: string | null
  outside: string[]
}

export function judgePrompt(script: ParsedVennScript, src: JudgeSources): string {
  return `You are checking a short two-host podcast script before it is recorded. Be strict: a listener will trust the whole thing less for one false line.

THE ONLY SOURCES (nothing else is known to be true):
THEIR THINGS (what the listener said or saved):
${src.things.map(t => `- ${t}`).join('\n')}
PROJECT STATE:
${src.state ?? '(none: any claim about how far along the work is, or what is in it, is unsupported)'}
OUTSIDE CASES (checked):
${src.outside.length ? src.outside.map(t => `- ${t}`).join('\n') : '(none)'}

SCRIPT:
${script.turns.map((t, i) => `[${i + 1}] ${t.who === 'A' ? HOSTS.A : HOSTS.B}: ${t.line}`).join('\n')}

List, by line number, ONLY lines that would mislead the listener. At most the three worst in each list. A line is fine if a fair reader of the sources would agree with it, even in other words.
- "unsupported": a made-up fact, event, number, name, deed or relationship about the listener, their work, a person in their book, or the world. Check names, numbers, what they did, how far along they are, who a character is. NOT unsupported: rewording, a small obvious inference (a dog is a pet), a link or transition between lines, a host's opinion, reaction or question, a plain retelling of a source.
- "filler": an analogy, metaphor or scene the hosts made up, or a stock idiom. NOT filler: a short transition ("so what does that mean?"), a retold outside case, a plain restatement.
- "contradicts": a line that contradicts another line or a source.
Then "contrast": 0 to 10, how differently the two outside cases answer the question in what they DID (two cases that both end up saying the same thing is 2); null if there are not two cases. Then "new_view": 0 to 10, how much the script shows them about their own question that rereading their own notes would not (a recap of their notes is 2).

Reply with JSON only: {"unsupported": [{"line": 3, "why": "short"}], "filler": [], "contradicts": [], "contrast": 7, "new_view": 6}`
}

function readList(v: unknown): { line: number; why: string }[] {
  if (!Array.isArray(v)) return []
  const out: { line: number; why: string }[] = []
  for (const x of v) {
    const o = (x ?? {}) as { line?: unknown; why?: unknown }
    const line = typeof o.line === 'number' ? o.line : parseInt(String(o.line ?? ''), 10)
    if (Number.isFinite(line)) out.push({ line, why: typeof o.why === 'string' ? o.why.slice(0, 160) : '' })
  }
  return out
}

/** Reads the judge. An unreadable answer is null: a check that can't run never costs the episode. Pure. */
export function parseJudge(text: string): JudgeResult | null {
  try {
    const p = parseModelJson(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').trim())
    if (!p || typeof p !== 'object') return null
    const o = p as Record<string, unknown>
    const n = typeof o.new_view === 'number' ? o.new_view : parseFloat(String(o.new_view ?? ''))
    return {
      unsupported: readList(o.unsupported),
      filler: readList(o.filler),
      contradicts: readList(o.contradicts),
      newView: Number.isFinite(n) ? n : 5,
      contrast: typeof o.contrast === 'number' && Number.isFinite(o.contrast) ? o.contrast : null,
    }
  } catch {
    return null
  }
}

export const MIN_NEW_VIEW = 4
export const MIN_CONTRAST = 5

/** Does it ship? Pure. */
export function judgeShips(j: JudgeResult): boolean {
  return !j.unsupported.length && !j.filler.length && !j.contradicts.length && j.newView >= MIN_NEW_VIEW && (j.contrast === null || j.contrast >= MIN_CONTRAST)
}

/** Told to the redraft. Pure. */
export function judgeNote(j: JudgeResult, script: ParsedVennScript): string {
  const at = (l: { line: number; why: string }) => {
    const t = script.turns[l.line - 1]
    return `"${(t?.line ?? '').slice(0, 110)}"${l.why ? ` (${l.why})` : ''}`
  }
  const parts: string[] = []
  if (j.unsupported.length) parts.push(`UNSUPPORTED, cut or say only what the sources say: ${j.unsupported.slice(0, 3).map(at).join('; ')}`)
  if (j.filler.length) parts.push(`FILLER OR AN INVENTED COMPARISON, cut: ${j.filler.slice(0, 3).map(at).join('; ')}`)
  if (j.contradicts.length) parts.push(`CONTRADICTION: ${j.contradicts.slice(0, 2).map(at).join('; ')}`)
  if (j.newView < MIN_NEW_VIEW) parts.push(`TOO MUCH A RECAP OF THEIR NOTES: the middle must show them something about their own question that rereading would not, by setting the two outside views against it`)
  if (j.contrast !== null && j.contrast < MIN_CONTRAST) parts.push(`THE TWO VIEWS DO NOT DIFFER ENOUGH: say plainly what each one did differently, and make the difference the middle of the episode`)
  return `\n\nA READER CHECKED YOUR LAST DRAFT AND FOUND: ${parts.join(' | ')}. Fix exactly this and keep every other rule above.`
}

// ---------------------------------------------------------------------------
// The loop.

export interface InsightDraftDeps {
  draft: (prompt: string, timeoutMs: number) => Promise<string>
  judge: (script: ParsedVennScript, src: JudgeSources, timeoutMs: number) => Promise<JudgeResult | null>
  check: (claim: string, timeoutMs: number) => Promise<FactCheck>
}

export const liveInsightDraftDeps = (maxTokens: number): InsightDraftDeps => ({
  draft: (prompt, timeoutMs) =>
    generateText(prompt, { model: MODELS.FLASH, responseFormat: 'json', thinkingLevel: 'low', maxTokens, timeoutMs }),
  judge: async (script, src, timeoutMs) => {
    try {
      return parseJudge(await generateText(judgePrompt(script, src), { model: MODELS.FLASH, responseFormat: 'json', thinkingLevel: 'low', maxTokens: 900, timeoutMs }))
    } catch {
      return null
    }
  },
  check: checkFactSafely,
})

const LEAVE_FOR_AUDIO_MS = 35_000
/** A redraft only with room for a whole new draft and the read after it. */
const REDRAFT_ROOM_MS = 70_000
const MAX_DRAFTS = 4

export interface InsightDraftOpts {
  maxTurns: number
  deadline: number
  trace: string[]
  /** Their notes as said: nothing may be read back from these. */
  theirWords: string[]
  /** What may be named or counted: their words, the project state, the outside cases. */
  allowed: string[]
  /** Outside cases checked on the web already; a draft that copies one needn't be checked again. */
  known: string[]
  sources: JudgeSources
  /** Seconds taken by each step, for the trace. */
  lap?: (label: string) => void
}

/**
 * Drafts until a script passes every check, or runs out of tries. A script
 * that fails the judge twice is never recorded: no episode is better than one
 * that makes them trust the rest less.
 */
export async function draftInsightScript(
  prompt: string,
  opts: InsightDraftOpts,
  deps: InsightDraftDeps,
): Promise<ParsedVennScript> {
  const { deadline, trace } = opts
  // Every fix asked for so far rides on each redraft, so a fix for one thing doesn't undo another.
  const notes: string[] = []
  const addNote = (n: string) => { if (!notes.includes(n)) notes.push(n); if (notes.length > 3) notes.shift() }
  let unreadable = 0
  let softUsed = false
  let lastWhy = ''
  for (let draftNo = 1; draftNo <= MAX_DRAFTS; draftNo++) {
    const left = deadline - Date.now()
    if (left < 45_000) break
    const raw = await deps.draft(prompt + notes.join(''), Math.min(45_000, left - LEAVE_FOR_AUDIO_MS))
    opts.lap?.(`draft${draftNo}`)
    const script = parseVennJson(raw, opts.maxTurns)
    if (!script) {
      unreadable++
      trace.push(`script unreadable (${unreadable})`)
      if (unreadable >= 2) break
      continue
    }
    const room = deadline - Date.now() > REDRAFT_ROOM_MS && draftNo < MAX_DRAFTS

    const problem = scriptProblem(script, { theirWords: opts.theirWords, allowed: opts.allowed })
    if (problem) {
      trace.push(`${problem.kind}: ${problem.line.slice(0, 90)}${room ? ' → redrafting' : ''}`)
      lastWhy = problem.kind
      // A name from general knowledge may be fine: one redraft for it, then the read decides.
      if (problem.kind === 'name') {
        if (room && !softUsed) { softUsed = true; addNote(problemNote(problem)); continue }
      } else {
        if (room) { addNote(problemNote(problem)); continue }
        throw new Error("Couldn't make one that holds up — try again in a moment.")
      }
    }

    // Any outside claim that isn't one of the checked cases gets checked now.
    const toCheck = script.outside_facts.filter(f => !isChecked(f, opts.known))
    if (toCheck.length) {
      const budget = Math.min(20_000, deadline - Date.now() - LEAVE_FOR_AUDIO_MS)
      const checks = await Promise.all(toCheck.map(f => deps.check(f, budget)))
      opts.lap?.('factcheck')
      toCheck.forEach((f, i) => trace.push(`fact ${checks[i].verdict}: ${f.slice(0, 80)}`))
      const bad = checks.findIndex(c => c.verdict !== 'true')
      if (bad >= 0) {
        lastWhy = 'fact'
        if (room) {
          addNote(`\n\nYOUR LAST DRAFT'S OUTSIDE FACT WAS NOT CONFIRMED: "${toCheck[bad].slice(0, 160)}". Use only the OUTSIDE VIEWS above, copied exactly, and no other fact about the world. Same rules as above.`)
          continue
        }
        throw new Error("Couldn't check the outside facts in time — try again in a moment.")
      }
    }

    const verdict = await deps.judge(script, opts.sources, Math.min(15_000, Math.max(5_000, deadline - Date.now() - LEAVE_FOR_AUDIO_MS)))
    opts.lap?.('judge')
    if (!verdict) {
      trace.push('judge could not run: shipping on the code checks')
      return finish(script)
    }
    trace.push(`judge: ${verdict.unsupported.length} unsupported, ${verdict.filler.length} filler, ${verdict.contradicts.length} contradicts, new view ${verdict.newView}`)
    for (const l of [...verdict.unsupported, ...verdict.filler, ...verdict.contradicts].slice(0, 4)) {
      trace.push(`  line ${l.line}: "${(script.turns[l.line - 1]?.line ?? '').slice(0, 90)}"${l.why ? ` (${l.why})` : ''}`)
    }
    if (judgeShips(verdict)) return finish(script)
    lastWhy = 'judge'
    if (room) {
      addNote(judgeNote(verdict, script))
      continue
    }
    throw new Error("Couldn't make one that holds up — try again in a moment.")
  }
  throw new Error(
    lastWhy === 'fact'
      ? "Couldn't check the outside facts in time — try again in a moment."
      : 'Could not shape a clean script — try again in a moment.',
  )
}

/** What the card shows is one whole sentence, never cut mid-word. */
function finish(script: ParsedVennScript): ParsedVennScript {
  return { ...script, outside_lens: script.outside_lens ? cutAtWord(script.outside_lens, 220) : null }
}
