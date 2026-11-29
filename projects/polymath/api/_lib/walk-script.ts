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
}

export const TARGET_WORDS = 450
const MIN_TURNS = 8
const MIN_WORDS = 220
const MAX_TURN_WORDS = 70
const MAX_TURNS = 30

export function buildWalkScriptPrompt(input: WalkInput): string {
  const notes = (input.notes ?? []).slice(0, 6).map(n => `- "${n.title}": ${n.body.slice(0, 700)}`).join('\n')
  return `Write a short audio episode for one person to hear on a walk. Two friends, ${HOSTS.A} and ${HOSTS.B}, talk for about three minutes about one thing the listener said. They talk to each other, and now and then straight to the listener as "you".

TODAY'S TAKE (what the app showed them this morning):
${input.take}
${input.stake ? `\nWHAT THEY MIGHT TRY: ${input.stake}\n` : ''}${input.project ? `\nPROJECT IT'S ABOUT: ${input.project}\n` : ''}
${notes ? `THEIR OWN NOTES IT CAME FROM:\n${notes}\n` : ''}${input.sources?.length ? `SOURCES: ${input.sources.join('; ')}\n` : ''}
How it goes:
- Start inside the idea, not with a welcome. No "welcome back", no show name, no "today we're talking about".
- Turn it over: try it on their own notes above, ask each other a real question, disagree once.
- End with ${HOSTS.A} or ${HOSTS.B} saying ONE thing to carry for the rest of the walk: a question or a small thing to notice, under 20 words.
- One idea per turn, the way people talk out loud, with contractions ("don't", "it's"): 22 to 30 turns, most of them 15 to 30 words.
- LENGTH: at least ${TARGET_WORDS + 50} words in all. Shorter is over before the walk has started.
- Never say "the take", "the app" or "this episode". Talk about the idea itself.

FACTS. This is the rule that matters most:
- Use only what is written above. The take may hold one fact from the world; you may say it again in other words. Add NO other fact, name, date, number, study, book, person or example from the world.
- If you're not sure it's above, leave it out. Talk about the idea instead.
- Bad: "Studies from the 1970s showed zebras confuse lions." (a fact nobody gave you)
- Good: "So the stripes might not hide the zebra at all. Just which way it's going."

${PLAIN_ENGLISH_RULES}
- No radio voice. Bad: "What a fascinating journey into the psychology of camouflage!" Good: "Huh. So it's not hiding. It's lying about direction."
- No stage directions, no sound effects, no laughing in brackets.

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
    input.take, input.stake ?? '', input.project ?? '', ...(input.sources ?? []),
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
export function chunkTurns(turns: WalkTurn[], maxWords = 170): WalkTurn[][] {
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
