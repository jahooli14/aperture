/**
 * The move after an Update: only a step they named themselves.
 *
 * The general writer (next-move.ts) is told "their note comes first", then
 * falls back on the old plan, so it always writes something. After an Update
 * that is wrong as often as right. Live, 10 Dec 2026: they said "I've done
 * mix eight… no rush to do mix nine, just a bit more planning and thinking"
 * and the card read "Practice the next transition from your mix 8 outline",
 * a move about a finished mix, shown as if it were their own words.
 *
 * So here the model may only lift a next step out of what they just said.
 * Nothing named → no move at all, the old one is cleared, and the card shows
 * their words instead (rowLine). Pure except `writeMoveFromSaid`.
 */

import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { PLAIN_ENGLISH_RULES } from './plain-english.js'
import { stripCitationTagsDeep } from './citation-tags.js'
import { buildEvidence, parseMove, type MoveInput, type NextMove } from './next-move.js'

export function buildSaidMovePrompt(input: MoveInput): string {
  const made = input.made?.trim()
  const done = input.did.concat(input.log).slice(0, 4)
  return `Someone just said this about their project "${input.title}":

"${(input.said ?? '').trim()}"
${made ? `\nAlready made and finished: ${made}` : ''}${done.length ? `\nAlready done: ${done.join('; ')}` : ''}

Did they name a next step they mean to take? "Want to", "need to", "next I'll", "going to", "tomorrow I'll" all count. If yes, write it as ONE move: their step, in their words, small and concrete. If no, answer "none".

Answer "none" when they:
- only said how it went, or that something is finished,
- said there's no rush, or they're just thinking or planning for now,
- named something vague ("keep going", "do more").

A pace ("three pages a day", "an hour each evening") is a rhythm, never a move and never a stopping point. Keep the real creative step without turning it into a page, word, or time quota.

Never point back at something they just said is done. Never add a step they didn't say. Never take one from an old plan.

GOOD: said "finished chapter 4, next I'll fix the landlord scene" -> "Fix the landlord scene."
GOOD: said "got the third one, want to try a darker one next" -> "Try a darker one."
GOOD: said "done mix eight, no rush on nine, just thinking" -> none
GOOD: said "now on chapter five, trying to do three pages a day" -> "Rewrite chapter five." (no done_when)
BAD:  said "now on chapter five, three pages a day" -> "Rewrite the next three pages of chapter five." (a mechanical page quota, not a real move)
BAD:  said "now on chapter five, three pages a day" -> "Rewrite chapter five." with done_when "three pages are rewritten" (a chapter is not three pages)
BAD:  said "done mix eight" -> "Practice the next transition from your mix 8 outline." (mix 8 is done; they named nothing)

${PLAIN_ENGLISH_RULES}

Respond with JSON only:
{ "kind": "move" | "none", "move": "the move, or empty", "done_when": "a small stopping point in lower case that adds something to the move, or empty; never the move said again" }`
}

const STOP = new Set(['about', 'after', 'again', 'before', 'could', 'doing', 'going', 'just', 'like', 'make', 'maybe', 'more', 'next', 'some', 'that', 'then', 'there', 'thing', 'this', 'what', 'when', 'will', 'with', 'would', 'your', 'done', 'from'])
const stems = (t: string) => new Set(
  t.toLowerCase().match(/[a-z]{4,}|\d+/g)?.filter(w => !STOP.has(w)).map(w => w.slice(0, 5)) ?? [],
)

/** A move lifted from what they said shares a real word with it. */
export function comesFromSaid(move: string, said: string): boolean {
  const heard = stems(said)
  return [...stems(move)].some(s => heard.has(s))
}

/** "Do chapter 2. Done when chapter 2 is done": a stopping point that only
 *  says the move again adds nothing, so it is left off. */
export function restatesMove(doneWhen: string, move: string): boolean {
  const said = stems(move)
  const filler = new Set(['finis', 'compl', 'writt', 'trimm', 'locat', 'found'])
  return [...stems(doneWhen)].every(s => said.has(s) || filler.has(s))
}

/** "Three pages a day" is a pace, not where a bigger move stops. A stopping
 *  point that is only that pace ("three pages are rewritten" under "Rewrite
 *  chapter five") contradicts the move, so it is left off. */
export function repeatsPace(doneWhen: string, said: string): boolean {
  const quantities = doneWhen.toLowerCase().match(/(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|a couple of|a few)\s+(?:more\s+)?[a-z]+/g) ?? []
  const pace = said.toLowerCase().match(/(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:more\s+)?[a-z]+\s+(?:a|per|each|every)\s+(?:day|evening|morning|night|week)/g) ?? []
  return quantities.some(q => pace.some(p => p.startsWith(q)))
}

/** The model's answer, gated. Null means no move: nothing named, or it failed a gate. */
export function readSaidMove(raw: unknown, input: MoveInput, now = new Date()): NextMove | null {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (obj.kind !== 'move' || !input.said) return null
  // Same gates as every move: no admin, nothing invented, not a turned-down one.
  const doneWhen = typeof obj.done_when === 'string' && typeof obj.move === 'string'
    && (restatesMove(obj.done_when, obj.move) || repeatsPace(obj.done_when, input.said)) ? '' : obj.done_when
  const { move } = parseMove({ ...obj, kind: 'move', done_when: doneWhen }, { ...input, endGoal: null }, buildEvidence(input), 'reshape', now)
  if (!move || !comesFromSaid(move.text, input.said)) return null
  return move
}

export async function writeMoveFromSaid(input: MoveInput): Promise<NextMove | null> {
  const response = await generateText(buildSaidMovePrompt(input), {
    model: MODELS.SESSION_SHAPE_CHAT,
    responseFormat: 'json',
    temperature: 0.2,
    maxTokens: 800,
    thinkingLevel: 'low',
  })
  return readSaidMove(stripCitationTagsDeep(JSON.parse(response)), input)
}
