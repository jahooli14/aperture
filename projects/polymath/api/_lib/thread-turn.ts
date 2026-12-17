/**
 * The turn: one plain line after a thread step's fact that says what the
 * fact does to the thing they're making.
 *
 * Why: until Dec 2026 a step was a bare fact ("Chekhov never named the
 * Pomeranian in The Lady with the Dog"), and the person had to work out
 * why it was there. Of 11 threads in the owner's data, 10 stopped after one
 * press. Dry-run on those threads (two more presses each), a blind judge
 * read 8 of 20 steps as wandered off from where the thread started, and
 * scored "could they use this in the work" 4.9 of 10. A trivia chain.
 *
 * The fact is still checked on the web (thread-check.ts). The turn is our
 * reading, so it is gated here instead: it may not bring in a name, year or
 * number that isn't in the fact or in their own material (so it can't
 * smuggle in an unchecked fact), it may not advise, ask, or restate the
 * fact, and it has to be said to them ("your book", "your mix"). A turn that fails is dropped and
 * the fact ships alone, as before. Pure.
 */

import { findVoiceViolations } from './plain-english.js'
import { factKeys } from './fact-repeat.js'
import { motifWords } from './spark-echo.js'

export const TURN_MAX_WORDS = 22

/** Advice or a task, not a reading. "could" and "might" are fine: they name a possibility. */
const ADVISES = /\b(should|must|need to|needs to|have to|try|consider|remember to|make sure|don'?t forget)\b/i
/** An imperative opener: the line is telling them to do something. */
const ORDERS = /^(write|make|use|add|think|imagine|picture|let|give|start|put|cut|keep|look|go|record|paint|build|draw|swap|ask|notice)\b/i

export interface TurnGround {
  /** Where the thread started (line 1) and their project line. */
  anchor: string
  /** True when the thread is filed under a project. Without one, the turn must use line 1's own words. */
  hasProject?: boolean
  /** Everything else of theirs the prompt showed (earlier steps, notes, tastes): names may come from here too. */
  theirs: string
}

/** Pure: the turn, cleaned, or null when it must not ship. */
export function readTurn(raw: unknown, fact: string, ground: TurnGround): string | null {
  if (typeof raw !== 'string') return null
  const turn = raw.replace(/\s+/g, ' ').trim()
  if (!turn) return null
  const words = turn.split(' ').length
  if (words < 4 || words > TURN_MAX_WORDS) return null
  if (turn.includes('?')) return null
  if (ADVISES.test(turn) || ORDERS.test(turn)) return null
  // About their thing, said to them. Without "your", a turn drifts into a
  // second, unchecked claim about the world ("A vocal sample repeated over
  // a loop can lock into a key without tuning software").
  if (!/\byour?\b/i.test(turn)) return null
  if (findVoiceViolations(turn).length > 0) return null

  // No new names, years or numbers: those would be facts nobody checked.
  const known = `${fact}\n${ground.anchor}\n${ground.theirs}`.toLowerCase()
  for (const key of factKeys(turn)) {
    if (!known.includes(key)) return null
  }
  for (const n of turn.match(/\d+/g) ?? []) {
    if (!known.includes(n)) return null
  }

  // It has to say something of its own, not restate the fact. (Matching
  // the anchor's words was tried and threw out good turns: "the slips in
  // your mix" after "transitions were a bit off". "your" does that job.)
  // With no project, "your" alone let a turn about a note on contentment
  // land on a DJ mix from somewhere else ("Your DJ mix could stop at the
  // track that works"). Then it has to share a word with line 1.
  if (!ground.hasProject && !sharesAWord(turn, ground.anchor)) return null
  const turnWords = motifWords(turn)
  const factWords = new Set(motifWords(fact))
  const fresh = turnWords.filter(w => !factWords.has(w))
  if (fresh.length < 2) return null

  return /[.!]$/.test(turn) ? turn : `${turn}.`
}

const SMALL = new Set(['the', 'and', 'you', 'your', 'could', 'would', 'might', 'with', 'that', 'this', 'for', 'from', 'into', 'can', 'not', 'its', 'his', 'her', 'one', 'all', 'was', 'are', 'has', 'had', 'but', 'out', 'any', 'how', 'own', 'way', 'who', 'more', 'just', 'like', 'them', 'they', 'their', 'what', 'when', 'than', 'then', 'there', 'been', 'will', 'each', 'every', 'even', 'only', 'still', 'said', 'say', 'about', 'some', 'very', 'have', 'does', 'did'])

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().split(/[^a-z0-9]+/)
    .filter(w => w.length >= 3 && !SMALL.has(w))
    .map(w => w.replace(/(es|s)$/, '')))
}

/** Pure: do two lines share a real word? Short words count ("mix"). */
export function sharesAWord(a: string, b: string): boolean {
  const theirs = words(b)
  for (const w of words(a)) if (theirs.has(w)) return true
  return false
}

/** Pure: what the card shows for one step: the fact, then the turn when there is one. */
/**
 * Whether this step gets a turn at all. The owner's complaint (15 Dec 2026)
 * was takes that always tied back ("a then b then c"); a turn on every step
 * is the same formula in the thread (hand-over gate, 17 Dec). So: never two
 * in a row, and none when the fact already names something of theirs, since
 * then the link is plain and spelling it out is homework. Pure.
 */
export function wantsTurn(stepNumber: number, fact: string, anchor: string): boolean {
  if (stepNumber % 2 === 0) return false
  const theirs = new Set(motifWords(anchor))
  for (const w of motifWords(fact)) if (theirs.has(w)) return false
  return true
}

export function stepText(step: { take: string; turn?: string | null }): string {
  return step.turn ? `${step.take} ${step.turn}` : step.take
}
