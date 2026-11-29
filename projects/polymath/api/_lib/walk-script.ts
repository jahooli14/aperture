/**
 * The walk episode's script: two voices talking for about three minutes
 * about the day's take, ending on one thing to carry. Pure: prompt, parser,
 * the no-new-facts gate and the split into parallel TTS chunks.
 *
 * Facts are the risk. A podcast voice fills air with "studies show" and
 * invented history, and spoken aloud it sounds true. So the script may only
 * use what the take and its sources already say (the take's one outside
 * fact was checked before it shipped, fact-check.ts), and every turn is
 * checked for names and numbers nobody gave it (unsupportedSpecifics, the
 * same check the takes use). A turn that fails is dropped, not rewritten.
 */

import { PLAIN_ENGLISH_RULES } from './plain-english.js'
import { unsupportedSpecifics } from './mull.js'

export const HOSTS = { A: 'Ana', B: 'Cal' } as const
export type Who = keyof typeof HOSTS

export interface WalkTurn { who: Who; line: string }
export interface WalkScript { turns: WalkTurn[]; carry: string }

export interface WalkInput {
  take: string
  stake?: string | null
  sources?: string[]
  notes?: { title: string; body: string }[]
  project?: string | null
  projectContext?: string | null
  taste?: string[]
  earlier?: string[]
}

export const TARGET_WORDS = 750
const MIN_TURNS = 8
const MIN_WORDS = 220
const MAX_TURN_WORDS = 70
const MAX_TURNS = 48

export function buildWalkScriptPrompt(input: WalkInput): string {
  const notes = (input.notes ?? []).slice(0, 6).map(n => `- "${n.title}": ${n.body.slice(0, 700)}`).join('\n')
  const taste = (input.taste ?? []).slice(0, 6).map(t => `- ${t}`).join('\n')
  const earlier = (input.earlier ?? []).slice(-4).map(e => `- ${e}`).join('\n')
  return `Write a sharp, thought-provoking 4-to-5-minute audio episode for one person to hear on a walk. Two friends, ${HOSTS.A} and ${HOSTS.B}, unpack one surprising collision in the listener's own ideas. They talk to each other, and now and then straight to the listener as "you".

CORE IDEA / COLLISION:
${input.take}
${input.stake ? `\nWHAT COULD CHANGE: ${input.stake}\n` : ''}${input.project ? `\nACTIVE PROJECT: ${input.project}\n` : ''}${input.projectContext ? `PROJECT CONTEXT: ${input.projectContext}\n` : ''}${earlier ? `\nTHREAD SO FAR:\n${earlier}\n` : ''}${notes ? `\nTHEIR OWN NOTES:\n${notes}\n` : ''}${taste ? `\nFROM THEIR TASTE & READING:\n${taste}\n` : ''}${input.sources?.length ? `SOURCES: ${input.sources.join('; ')}\n` : ''}
HOST VOICES (give them real contrast — never let them just agree):
- ${HOSTS.A}: The tactile maker. Concrete, physical, impatient with vague theory. Asks "okay, but what does that actually look or feel like if you make it?"
- ${HOSTS.B}: The pattern-spotter and skeptic. Notices hidden contradictions across the listener's notes and taste. Challenges easy answers and asks "wait — why are you assuming that?"

4-BEAT WALK ARC (30 to 44 turns, at least ${TARGET_WORDS} words total):
1. THE HOOK (turns 1–5): Drop straight into the tension or unexpected link between their project and their notes/taste. Zero welcome, zero "today we're talking about", zero show name.
2. THE FRICTION (turns 6–18): ${HOSTS.B} spots a real tension, blind spot, or contradiction in what the listener has been circling; ${HOSTS.A} pushes back with a physical/craft angle. Let them genuinely disagree, unpack concrete details from their notes and taste, and interrupt each other's assumptions.
3. THE REFRAME (turns 19–36): Test the idea directly on their active project or what they might try next. Explore two different ways this could play out in practice, and what assumption flips if this is right.
4. THE WALK QUESTION (final 2–4 turns): End with ${HOSTS.A} or ${HOSTS.B} handing the listener ONE crisp, unforgettable question or thing to notice for the rest of their walk (under 20 words).

DELIVERY RULES:
- One thought per turn, natural spoken rhythm with contractions ("don't", "it's", "that's"), mostly 15 to 30 words per turn.
- Never say "the take", "the app", "your corpus", or "this episode". Talk about the ideas themselves.
- No radio voice or hollow praise. Bad: "What a fascinating journey into creativity!" Good: "Wait. You keep saying you want it tactile, so why does it still live in a folder?"
- No stage directions, no sound effects, no laughing in brackets.

FACTS. This is the rule that matters most:
- Use only what is written above. You may rephrase the ideas and facts given above, but Add NO other fact, name, date, number, study, book, person, or example from the outside world.
- If you're not sure it's above, leave it out. Go deeper on the tension instead.
- Bad: "Studies from the 1970s showed zebras confuse lions." (a fact nobody gave you)
- Good: "So the stripes might not hide the zebra at all. Just which way it's going."

${PLAIN_ENGLISH_RULES}

Reply with JSON only:
{"turns": [{"who": "A", "line": "..."}, {"who": "B", "line": "..."}], "carry": "the one thing to carry, same words as the last turn says it"}`
}

const WORDS = (s: string) => s.split(/\s+/).filter(Boolean).length

/** Spoken text only: no stage directions, markup, tags or "Ana:" prefixes. */
export function cleanLine(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]|\([^)]*\)|<[^>]*>|\*+/g, ' ')
    .replace(new RegExp(`^\\s*(${HOSTS.A}|${HOSTS.B}|A|B)\\s*:\\s*`, 'i'), '')
    .replace(/\s+/g, ' ')
    .trim()
}

function readJson(text: string): unknown {
  const stripped = text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').trim()
  try { return JSON.parse(stripped) } catch { /* fall through */ }
  const m = stripped.match(/\{[\s\S]*\}/)
  if (!m) return null
  try { return JSON.parse(m[0]) } catch { return null }
}

/** Reads the model's script. Null when there isn't a usable one. */
export function parseWalkScript(text: string): WalkScript | null {
  const raw = readJson(text) as { turns?: unknown; carry?: unknown } | null
  if (!raw || !Array.isArray(raw.turns)) return null
  const turns: WalkTurn[] = []
  for (const t of raw.turns.slice(0, MAX_TURNS)) {
    const o = (t ?? {}) as { who?: unknown; line?: unknown; speaker?: unknown; text?: unknown }
    const whoRaw = String(o.who ?? o.speaker ?? '').trim().toUpperCase()
    const who: Who | null = whoRaw === 'A' || whoRaw === HOSTS.A.toUpperCase() ? 'A' : whoRaw === 'B' || whoRaw === HOSTS.B.toUpperCase() ? 'B' : null
    const line = typeof (o.line ?? o.text) === 'string' ? cleanLine(String(o.line ?? o.text)) : ''
    if (!who || !line) continue
    turns.push({ who, line: WORDS(line) > MAX_TURN_WORDS ? line.split(/\s+/).slice(0, MAX_TURN_WORDS).join(' ') : line })
  }
  const carry = typeof raw.carry === 'string' ? cleanLine(raw.carry) : ''
  if (!carry || turns.length === 0) return null
  // The episode has to end on the thing to carry.
  const last = turns[turns.length - 1]
  if (!last.line.toLowerCase().includes(carry.toLowerCase().slice(0, 30))) {
    turns.push({ who: last.who === 'A' ? 'B' : 'A', line: carry })
  }
  return { turns, carry }
}

/**
 * Drops every turn that names or numbers something its sources don't hold.
 * The carry line is checked too. Returns why when too little is left.
 */
export function groundScript(script: WalkScript, input: WalkInput): { script: WalkScript | null; dropped: string[]; reason?: string } {
  const evidence = [
    input.take, input.stake ?? '', input.project ?? '', input.projectContext ?? '',
    ...(input.sources ?? []), ...(input.taste ?? []), ...(input.earlier ?? []),
    ...(input.notes ?? []).flatMap(n => [n.title, n.body]), `${HOSTS.A} ${HOSTS.B}`,
  ]
  const dropped: string[] = []
  let droppedLast = false
  const surviving = script.turns.filter((t, i) => {
    const bad = unsupportedSpecifics(t.line, evidence)
    if (bad.length) {
      dropped.push(bad.join(', '))
      if (i === script.turns.length - 1) droppedLast = true
    }
    return bad.length === 0
  })
  // Repair consecutive same-speaker turns after dropping a turn so voices keep alternating.
  const turns: WalkTurn[] = []
  for (const t of surviving) {
    const prev = turns[turns.length - 1]
    const who: Who = prev && prev.who === t.who ? (prev.who === 'A' ? 'B' : 'A') : t.who
    turns.push({ who, line: t.line })
  }
  const words = turns.reduce((n, t) => n + WORDS(t.line), 0)
  if (unsupportedSpecifics(script.carry, evidence).length) return { script: null, dropped, reason: 'the line to carry named something nobody said' }
  if (turns.length < MIN_TURNS || words < MIN_WORDS) return { script: null, dropped, reason: `too little left after the fact check (${turns.length} turns, ${words} words)` }
  const carry = droppedLast ? turns[turns.length - 1].line : script.carry
  return { script: { turns, carry }, dropped }
}

/**
 * Contiguous groups of turns, balanced by words, so each TTS call is about
 * a minute of audio and all of them can run in parallel inside the time
 * limit. Joined back in order afterwards.
 */
export function chunkTurns(turns: WalkTurn[], maxWords = 90): WalkTurn[][] {
  const out: WalkTurn[][] = []
  let cur: WalkTurn[] = []
  let n = 0
  for (const t of turns) {
    const w = WORDS(t.line)
    if (cur.length && n + w > maxWords) { out.push(cur); cur = []; n = 0 }
    cur.push(t)
    n += w
  }
  if (cur.length) out.push(cur)
  return out
}

/** The transcript one TTS call reads: "Ana: ...", one turn per line. */
export function ttsTranscript(turns: WalkTurn[]): string {
  return turns.map(t => `${HOSTS[t.who]}: ${t.line}`).join('\n')
}

export function scriptWords(script: WalkScript): number {
  return script.turns.reduce((n, t) => n + WORDS(t.line), 0)
}
