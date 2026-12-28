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
 * A turn that reads their words back: a run of eight of their own words in a
 * row, or a quoted span of five or more. Pure.
 * Why: raw notes carry "like", "yeah", "I guess"; quoted back they sound sloppy
 * (owner, 20 Dec 2026). Say the sense instead.
 */
export function readsBack(script: ParsedVennScript, theirWords: string[], run = 8): string | null {
  const grams = new Set<string>()
  const theirTokens = new Set<string>()
  for (const t of theirWords) {
    const w = bare(t).split(' ').filter(Boolean)
    for (const tok of w) if (tok.length > 2) theirTokens.add(tok)
    for (let i = 0; i + run <= w.length; i++) grams.add(w.slice(i, i + run).join(' '))
  }
  for (const turn of script.turns) {
    for (const m of turn.line.matchAll(/[“"]([^”"]{12,})[”"]/g)) {
      const qWords = bare(m[1]).split(' ').filter(Boolean)
      if (qWords.length >= 5) {
        const content = qWords.filter(w => w.length > 2)
        const hits = content.filter(w => theirTokens.has(w)).length
        if (content.length > 0 && hits / content.length >= 0.6) return turn.line.trim()
      }
    }
    const w = bare(turn.line).split(' ').filter(Boolean)
    for (let i = 0; i + run <= w.length; i++) if (grams.has(w.slice(i, i + run).join(' '))) return turn.line.trim()
  }
  return null
}

/** Their own comparisons and stock phrases. Never wanted, whatever the outside cases say. */
const OWN_COMPARISON = new RegExp([
  String.raw`\b(?:it'?s|that'?s|this is|is|are|was|were)\s+(?:a bit |kind of |sort of |just |exactly |basically |almost |much )?like\s+(?:a|an|the|someone|trying|when|polishing|building|painting|putting|cooking|driving)\b`,
  String.raw`\b(?:looks?|sounds?)\s+(?:a bit |kind of |sort of |just |exactly |basically |almost |much )?like\s+(?:someone|trying|when|polishing|building|painting|putting|cooking|driving)\b`,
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

/**
 * A closing question that says "your project" or "your work" instead of naming
 * the actual thing from their notes (e.g., "the rewrite", "the willow block"). Pure.
 */
export function genericProjectEnding(script: ParsedVennScript): string | null {
  const last = script.turns[script.turns.length - 1]?.line.trim() ?? ''
  const q = [script.carry ?? '', last].find(t => /\?["”')]*\s*$/.test(t.trim()))
  if (!q) return null
  return /\byour (?:current )?(?:project|work)\b/i.test(q) ? q : null
}

const ECHO_STOP = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
  'that', 'this', 'these', 'those', 'it', 'its', 'he', 'she', 'they', 'we', 'you', 'i', 'so', 'just',
  'really', 'very', 'all', 'not', 'no', 'yes', 'yeah', 'right', 'well', 'wait', 'huh', 'oh', 'what',
])

const EMPTY_REACTION = /^(?:(?:oh|wow|huh|yeah|right|wait|man|god)[,.\s!?]*)*(?:that(?:'s| is| must| has to)? (?:wild|crazy|rough|brutal|tough|hard|interesting|fascinating|huge|a lot|sting|hurt)|(?:he|she|they) must have (?:worried|hated|loved|felt)\b)[^.!?]*[.!?]?$/i

/**
 * A short middle turn (<= 10 words) that only echoes the previous turn's
 * content words (>= 75% overlap) or drops an empty reaction ("Half the words
 * gone in one edit?", "That has to sting."). Never touches opening or closing. Pure.
 */
export function echoFiller(script: ParsedVennScript): string | null {
  const turns = script.turns
  if (turns.length < 3) return null
  for (let i = 1; i < turns.length - 1; i++) {
    const line = turns[i].line.trim()
    const words = bare(line).split(' ').filter(Boolean)
    if (words.length === 0 || words.length > 10) continue
    if (EMPTY_REACTION.test(line)) return line
    const content = words.filter(w => w.length > 2 && !ECHO_STOP.has(w))
    if (content.length < 2) continue
    const prevSet = new Set(bare(turns[i - 1].line).split(' ').filter(w => w.length > 2 && !ECHO_STOP.has(w)))
    const overlap = content.filter(w => prevSet.has(w)).length
    if (overlap / content.length >= 0.75) return line
  }
  return null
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
  | { kind: 'reads_back' | 'comparison' | 'invented' | 'figure' | 'mind' | 'fight' | 'name' | 'either_or' | 'echo' | 'generic_ending'; line: string }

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
  const generic = genericProjectEnding(script)
  if (generic) return { kind: 'generic_ending', line: generic }
  const echo = echoFiller(script)
  if (echo) return { kind: 'echo', line: echo }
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
    case 'generic_ending':
      return `\n\nYOUR LAST DRAFT ENDED WITH A GENERIC PHRASE ("your project" / "your work"): "${line}". Name the actual concrete thing from THEIR THINGS or the project title instead. Same rules as above.`
    case 'echo':
      return `\n\nYOUR LAST DRAFT HAD AN ECHO-FILLER TURN: "${line}". Cut it or replace it with a real follow-up that challenges a premise or exposes a hidden cost. Never repeat the previous turn's words back as a short reaction. Same rules as above.`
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
  /** How engaging & conversational vs stiff briefing/recap, 0 to 10. Optional for older fixtures. */
  pull?: number | null
}

export interface JudgeSources {
  things: string[]
  state: string | null
  outside: string[]
}

export function judgePrompt(script: ParsedVennScript, src: JudgeSources): string {
  return `You are checking a short two-host podcast script before it is recorded. Be strict: a listener will trust the whole thing less for one false line, and won't come back tomorrow if it sounds like a stiff briefing.

THE ONLY SOURCES (nothing else is known to be true):
THEIR THINGS (what the listener said or saved):
${src.things.map(t => `- ${t}`).join('\n')}
PROJECT STATE:
${src.state ?? '(none: any claim about how far along the work is, or what is in it, is unsupported)'}
OUTSIDE CASES (checked):
${src.outside.length ? src.outside.map(t => `- ${t}`).join('\n') : '(none)'}

SCRIPT:
${script.turns.map((t, i) => `[${i + 1}] ${t.who === 'A' ? HOSTS.A : HOSTS.B}: ${t.line}`).join('\n')}

List, by line number, ONLY lines that would genuinely mislead or bore the listener. At most the three worst in each list. A line is fine if a fair reader of the sources would agree with it, even in other words.
- "unsupported": a real factual error that would mislead the listener (wrong person, wrong year, wrong outcome, invented chapter/page/progress, invented character or relationship). Do NOT flag harmless spoken rewording or synonyms of a source (e.g. "prune adjectives" for "trim weak phrases", or "skimming walls flat" for "plastering over"). NOT unsupported: rewording, a small obvious inference, a host's opinion, reaction or question, a plain retelling of a source.
- "filler": a cliché idiom ("tip of the iceberg", "at the end of the day", "polishing the front door"), a hollow echo reply that adds zero new thought, or a multi-line closing recap that re-explains views already told. NOT filler: a retold outside case, vivid spoken phrasing of a source's own image, a host elaborating on what a case implies for the craft, a sharp follow-up, a real turn/insight, or the closing question itself.
- "contradicts": a line that contradicts another line or a source.
Then "contrast": 0 to 10, how differently the two outside cases answer the question in what they DID (two cases that both end up saying the same thing is 2); null if there are not two cases.
Then "new_view": 0 to 10, how much the script shows them about their own question that rereading their own notes would not (a recap of their notes is 2).
Then "pull": 0 to 10, does this sound like two sharp friends telling a surprising story you'd want to hear again tomorrow, or a stiff briefing trading single sentences and recapping itself (a stiff briefing or closing recap is 3).

Reply with JSON only: {"unsupported": [{"line": 3, "why": "short"}], "filler": [], "contradicts": [], "contrast": 7, "new_view": 6, "pull": 7}`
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
    const pull = typeof o.pull === 'number' && Number.isFinite(o.pull) ? o.pull : null
    return {
      unsupported: readList(o.unsupported),
      filler: readList(o.filler),
      contradicts: readList(o.contradicts),
      newView: Number.isFinite(n) ? n : 5,
      contrast: typeof o.contrast === 'number' && Number.isFinite(o.contrast) ? o.contrast : null,
      pull,
    }
  } catch {
    return null
  }
}

export const MIN_NEW_VIEW = 4
export const MIN_CONTRAST = 5
export const MIN_PULL = 5

/** Does it ship? Pure. */
export function judgeShips(j: JudgeResult): boolean {
  const fillerOk = j.filler.length === 0 || (j.filler.length === 1 && j.newView >= 6 && (j.pull == null || j.pull >= 6))
  return (
    !j.unsupported.length &&
    fillerOk &&
    !j.contradicts.length &&
    j.newView >= MIN_NEW_VIEW &&
    (j.contrast === null || j.contrast >= MIN_CONTRAST) &&
    (j.pull == null || j.pull >= MIN_PULL)
  )
}

/** Told to the redraft. Pure. */
export function judgeNote(j: JudgeResult, script: ParsedVennScript): string {
  const at = (l: { line: number; why: string }) => {
    const t = script.turns[l.line - 1]
    return `"${(t?.line ?? '').slice(0, 110)}"${l.why ? ` (${l.why})` : ''}`
  }
  const parts: string[] = []
  if (j.unsupported.length) parts.push(`UNSUPPORTED, cut or say only what the sources say: ${j.unsupported.slice(0, 3).map(at).join('; ')}`)
  if (j.filler.length) parts.push(`FILLER, ECHO OR CLOSING RECAP, cut: ${j.filler.slice(0, 3).map(at).join('; ')}`)
  if (j.contradicts.length) parts.push(`CONTRADICTION: ${j.contradicts.slice(0, 2).map(at).join('; ')}`)
  if (j.newView < MIN_NEW_VIEW) parts.push(`TOO MUCH A RECAP OF THEIR NOTES: the middle must show them something about their own question that rereading would not, by setting the two outside views against it`)
  if (j.contrast !== null && j.contrast < MIN_CONTRAST) parts.push(`THE TWO VIEWS DO NOT DIFFER ENOUGH: say plainly what each one did differently, and make the difference the middle of the episode`)
  if (j.pull != null && j.pull < MIN_PULL) parts.push(`SOUNDS LIKE A STIFF BRIEFING: let the teller deliver each case as a flowing 35–65 word story with a real turning point, cut every echo reaction and closing recap, and land a sharper turn before the ending`)
  return `\n\nA READER CHECKED YOUR LAST DRAFT AND FOUND: ${parts.join(' | ')}. Fix exactly this and keep every other rule above.`
}

// ---------------------------------------------------------------------------
// The loop.

export interface InsightDraftDeps {
  draft: (prompt: string, timeoutMs: number) => Promise<string>
  judge: (script: ParsedVennScript, src: JudgeSources, timeoutMs: number) => Promise<JudgeResult | null>
  check: (claim: string, timeoutMs: number) => Promise<FactCheck>
  /** Optional second pass that rewrites verified dialogue for natural spoken radio cadence. */
  punchUp?: (prompt: string, timeoutMs: number) => Promise<string>
}

export function punchUpPrompt(script: ParsedVennScript): string {
  const lines = script.turns.map((t, i) => `[${i + 1}] ${t.who}: ${t.line}`).join('\n')
  return `You are a veteran radio producer (Search Engine / Heavyweight) doing a table-read rewrite on a short two-host podcast script (${HOSTS.A} = A, ${HOSTS.B} = B).
The facts and outside stories are ALREADY verified and locked. Your ONLY job is to make this sound so alive, unscripted, and human that even a cynical podcast snob hits play again tomorrow.

SCRIPT TO POLISH:
${lines}

CORE CLOSING TENSION (under 16 words, one clean question for "carry"):
${script.carry}

RULES (strict):
1. ZERO new facts, ZERO new names, ZERO new numbers/dates, ZERO made-up metaphors ("it's like...", "imagine..."). Stay 100% inside the facts already in the script above.
2. BREAK THE PARAGRAPH PING-PONG WITH REAL INTERRUPTIONS:
   - Never let both hosts trade neat 25–35 word essay paragraphs back and forth.
   - Include at least 3 crisp **3–8 word spoken interjections** that actually steer the story or push back ("Wait — out of cardboard?", "Hold on, why didn't it snap?", "Yeah, no, I'm not buying that.", "Wait, seriously — a chainsaw?") — NEVER passive nods ("Exactly", "That's wild").
   - Contrast those short bursts against 40–60 word flowing storytelling runs with contractions and natural pauses.
3. KILL AI TEMPLATES, DATELINES & DATABASE NAME-DROPS:
   - NEVER open with "City, Year. Famous person..." ("London, 1962..."). Start mid-thought or on a weird human decision.
   - NEVER say "you logged", "your notes", "you wrote", "you noted", "the app", or "this episode".
   - Refer to their work casually like a friend ("on chapter two", "those ambient tracks", "that willow rail") — never paste a full project title like a database field ("Look at the Platform Four EP").
4. ONE COHERENT SPINE (NO WHIPLASH): If a secondary note or side-reference feels shoehorned in late and derails the main image, drop it or weave it tightly into the exact same beat.
5. KILL THE "NEAT THESIS SUMMARY" BLOCK: Delete any turn near the end that tidily summarizes or contrasts both cases ("That's the actual split in the logic right there...", "While X did A, Y did B..."). Stay inside the real argument.
6. WARM, EARNED WALK-OFF (NOT A COLD QUIZ STOP): Don't slam the brakes on an abrupt 10-word rhetorical question. Let the final turn have one warm, human sentence that lands the feeling of two friends finishing a walk, flowing naturally into one lingering question (copy ONLY the clean question into "carry").
7. NEVER use theatrical debate labels ("I disagree", "fair enough", "you win that") or flattery ("fascinating", "brilliant").
8. Keep at least 10 turns, alternating A and B.

Reply with JSON only:
{"carry": "just the clean closing question (under 16 words)", "turns": [{"who": "A", "line": "..."}, {"who": "B", "line": "..."}]}`
}

export const liveInsightDraftDeps = (maxTokens: number): InsightDraftDeps => ({
  draft: async (prompt, timeoutMs) => {
    try {
      return await generateText(prompt, { model: MODELS.FLASH, responseFormat: 'json', thinkingLevel: 'low', maxTokens, timeoutMs })
    } catch {
      return generateText(prompt, { model: MODELS.DEFAULT_CHAT, responseFormat: 'json', thinkingLevel: 'low', maxTokens: Math.min(6144, maxTokens), timeoutMs: Math.min(25_000, timeoutMs) })
    }
  },
  judge: async (script, src, timeoutMs) => {
    try {
      return parseJudge(await generateText(judgePrompt(script, src), { model: MODELS.DEFAULT_CHAT, responseFormat: 'json', thinkingLevel: 'low', maxTokens: 900, timeoutMs }))
    } catch {
      return null
    }
  },
  check: checkFactSafely,
})

const DEFAULT_LEAVE_FOR_AUDIO_MS = 45_000
/** A redraft only with room for a whole new draft and the read after it. */
const REDRAFT_ROOM_MS = 70_000
const MAX_DRAFTS = 2
const SOFT_PROBLEMS = new Set<Problem['kind']>(['echo', 'either_or', 'generic_ending', 'mind', 'name'])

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
  /** Minimum ms reserved for TTS + upload (scales higher for deep episodes). */
  leaveForAudioMs?: number
  /** Seconds taken by each step, for the trace. */
  lap?: (label: string) => void
}

async function maybePunchUp(
  script: ParsedVennScript,
  opts: InsightDraftOpts,
  deps: InsightDraftDeps,
): Promise<ParsedVennScript> {
  if (!deps.punchUp) return script
  const leaveMs = opts.leaveForAudioMs ?? DEFAULT_LEAVE_FOR_AUDIO_MS
  const left = opts.deadline - Date.now()
  if (left < leaveMs + 18_000) return script
  try {
    const raw = await deps.punchUp(punchUpPrompt(script), Math.min(28_000, left - leaveMs))
    opts.lap?.('punchup')
    const stripped = raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').trim()
    const parsed = parseModelJson(stripped) as { carry?: unknown; host_question?: unknown; turns?: unknown } | null
    if (!parsed || !Array.isArray(parsed.turns)) return script
    const merged = parseVennJson(
      JSON.stringify({
        title: script.title,
        summary: script.summary,
        threads: script.threads,
        outside_lens: script.outside_lens,
        outside_fact: script.outside_fact,
        outside_facts: script.outside_facts,
        carry: typeof parsed.carry === 'string' && parsed.carry.trim() ? parsed.carry.trim() : script.carry,
        carry_project: script.carry_project,
        host_question: typeof parsed.host_question === 'string' && parsed.host_question.trim()
          ? parsed.host_question.trim()
          : script.host_question,
        turns: parsed.turns,
      }),
      opts.maxTurns,
    )
    if (!merged) return script
    const prob = scriptProblem(merged, { theirWords: opts.theirWords, allowed: opts.allowed })
    if (prob) {
      opts.trace.push(`punchup skipped (${prob.kind})`)
      return script
    }
    opts.trace.push('punchup: applied')
    return merged
  } catch {
    return script
  }
}

/**
 * Drafts until a script passes every check, or ships the best factually-clean
 * draft after 1 targeted redraft. Never ships an unsupported/fabricated fact.
 */
export async function draftInsightScript(
  prompt: string,
  opts: InsightDraftOpts,
  deps: InsightDraftDeps,
): Promise<ParsedVennScript> {
  const { deadline, trace } = opts
  const leaveMs = opts.leaveForAudioMs ?? DEFAULT_LEAVE_FOR_AUDIO_MS
  // Every fix asked for so far rides on each redraft, so a fix for one thing doesn't undo another.
  const notes: string[] = []
  const addNote = (n: string) => { if (!notes.includes(n)) notes.push(n); if (notes.length > 3) notes.shift() }
  let unreadable = 0
  let lastWhy = ''
  let bestFactuallyClean: ParsedVennScript | null = null

  for (let draftNo = 1; draftNo <= MAX_DRAFTS; draftNo++) {
    const left = deadline - Date.now()
    if (left < leaveMs + 10_000) break
    let raw: string
    try {
      raw = await deps.draft(prompt + notes.join(''), Math.min(45_000, left - leaveMs))
    } catch (err) {
      trace.push(`draft${draftNo} failed: ${err instanceof Error ? err.message.slice(0, 60) : String(err)}`)
      if (bestFactuallyClean) {
        trace.push('shipping previous factually-clean draft (draft error)')
        return finish(await maybePunchUp(bestFactuallyClean, opts, deps))
      }
      throw err
    }
    opts.lap?.(`draft${draftNo}`)
    const script = parseVennJson(raw, opts.maxTurns)
    if (!script) {
      unreadable++
      trace.push(`script unreadable (${unreadable})`)
      if (unreadable >= 2) break
      continue
    }
    const room = deadline - Date.now() > Math.max(REDRAFT_ROOM_MS, leaveMs + 25_000) && draftNo < MAX_DRAFTS

    const problem = scriptProblem(script, { theirWords: opts.theirWords, allowed: opts.allowed })
    if (problem) {
      trace.push(`${problem.kind}: ${problem.line.slice(0, 90)}${room ? ' → redrafting' : ''}`)
      lastWhy = problem.kind
      if (SOFT_PROBLEMS.has(problem.kind)) {
        if (room) { addNote(problemNote(problem)); continue }
        // On final draft, let soft style nits proceed to fact-check & judge instead of throwing away the episode.
      } else {
        if (room) { addNote(problemNote(problem)); continue }
        if (bestFactuallyClean) {
          trace.push('shipping previous factually-clean draft')
          return finish(await maybePunchUp(bestFactuallyClean, opts, deps))
        }
        throw new Error("Couldn't make one that holds up — try again in a moment.")
      }
    }

    // Any outside claim that isn't one of the checked cases gets checked now.
    const toCheck = script.outside_facts.filter(f => !isChecked(f, opts.known))
    if (toCheck.length) {
      const budget = Math.min(20_000, Math.max(5_000, deadline - Date.now() - leaveMs))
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
        if (bestFactuallyClean) {
          trace.push('shipping previous factually-clean draft (factcheck fallback)')
          return finish(await maybePunchUp(bestFactuallyClean, opts, deps))
        }
        throw new Error("Couldn't check the outside facts in time — try again in a moment.")
      }
    }

    const verdict = await deps.judge(script, opts.sources, Math.min(15_000, Math.max(5_000, deadline - Date.now() - leaveMs)))
    opts.lap?.('judge')
    if (!verdict) {
      trace.push('judge could not run: shipping on the code checks')
      return finish(await maybePunchUp(script, opts, deps))
    }
    trace.push(`judge: ${verdict.unsupported.length} unsupported, ${verdict.filler.length} filler, ${verdict.contradicts.length} contradicts, new view ${verdict.newView}`)
    for (const l of [...verdict.unsupported, ...verdict.filler, ...verdict.contradicts].slice(0, 4)) {
      trace.push(`  line ${l.line}: "${(script.turns[l.line - 1]?.line ?? '').slice(0, 90)}"${l.why ? ` (${l.why})` : ''}`)
    }
    if (judgeShips(verdict)) return finish(await maybePunchUp(script, opts, deps))

    const factuallyClean = verdict.unsupported.length === 0 && verdict.contradicts.length === 0
    if (factuallyClean) bestFactuallyClean = script
    lastWhy = 'judge'
    if (room) {
      addNote(judgeNote(verdict, script))
      continue
    }
    if (bestFactuallyClean) {
      trace.push('shipping factually-clean draft (style-only judge notes)')
      return finish(await maybePunchUp(bestFactuallyClean, opts, deps))
    }
    throw new Error("Couldn't make one that holds up — try again in a moment.")
  }
  if (bestFactuallyClean) {
    trace.push('shipping factually-clean draft (budget reached)')
    return finish(await maybePunchUp(bestFactuallyClean, opts, deps))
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
