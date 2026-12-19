/**
 * How an episode runs, by format. Pure + tested.
 *
 * Why (17 Dec 2026): the three formats (venn-recipe.ts) only changed one
 * step, so every episode had the same shape. Four dry runs on the real
 * corpus all opened on a "You drop a tiny detail…" / "If you have a
 * pantry…" hypothetical, then read the maker's own note back ("their note
 * says…"), then pivoted to the outside fact at the same point. A story
 * told well starts inside the story; a book starts on the book.
 */

import { HOSTS } from './walk-script.js'
import type { EpisodeFormat } from './venn-recipe.js'

export interface ArcOptions {
  format: EpisodeFormat
  deep: boolean
  /** They said how the last takeaway went: open on that. */
  lastTry: boolean
  /** The step that brings in the outside lens, for the question format. */
  lens: string
}

/** Words and turns per length. One place, so the two can't disagree. */
export function episodeSize(deep: boolean, format?: EpisodeFormat): { words: number; turns: string; minutes: string } {
  // A pattern episode has about a hundred words of true material: two of their
  // quotes, one checked fact, one takeaway. Asked for 720 words, the draft
  // filled the rest with invention (ten rounds of testers, 20 Dec 2026).
  if (format === 'pattern' && !deep) return { words: 330, turns: '14 to 22 turns', minutes: '2-minute' }
  return deep
    ? { words: 1300, turns: 'at least 54 turns', minutes: '8-minute' }
    : { words: 720, turns: 'at least 32 turns', minutes: '5-minute' }
}

export function episodeArc({ format, deep, lastTry, lens }: ArcOptions): string {
  const steps: string[] = []
  if (lastTry) steps.push('HOW IT WENT: one or two turns on how the last thing to try went (see HOW THE LAST ONE WENT), in their words, no praise or verdict. Then:')
  if (format === 'story') {
    steps.push('COLD OPEN, INSIDE THE STORY: the first line is the outside story: a place, a year, a person, what they were up against. Two or three turns. Stop before how it came out.')
    steps.push('THE TURN: one line on what they are making and where it is stuck. A stranger is caught up in one sentence.')
    steps.push(`THE FRICTION: ${HOSTS.B} says what makes their problem hard; ${HOSTS.A} pushes back with something physical about the work.`)
    steps.push('BACK TO THE STORY: how it came out, told properly, and what that does to their problem.')
  } else if (format === 'pattern') {
    steps.push('PUT THEM SIDE BY SIDE: open by quoting two of their own captures at most, whole sentences, with the months. Do NOT say what they have in common or that they are "the same thing": you only know what the two notes say, not how they connect. Say only what is plainly in the words, then ask what the two have to do with each other. A question, never an answer. Never say "same instinct", "same pause", "same problem".')
    steps.push(`THE QUESTION: ${HOSTS.B} asks how the two might connect. ${HOSTS.A} answers from how making actually feels in the hands, as a guess with a reason, never as what they think.`)
    steps.push(`THE OUTSIDE CASE: ${lens}`)
    steps.push('THE TURN: what the outside case shows that could help the project in the recipe, in two or three turns. Say it as something worth trying, never as what they keep doing or what their notes mean.')
  } else if (format === 'book') {
    steps.push('OPEN ON THE BOOK: what it is and the one thing it really does, in a turn or two. If it is on a list to read, say they haven\'t read it yet.')
    steps.push('THE TURN: one line on what they are making and where it is stuck.')
    steps.push(`THE FRICTION: would the book's move work here? ${HOSTS.A} and ${HOSTS.B} disagree for real, and one wins.`)
  } else {
    steps.push('OPEN ON THEIR WORK: the first line is one concrete thing in what they are making (a page, a piece, the stuck spot) and the craft question in it. Not a "you" hypothetical about someone else.')
    steps.push(`THE FRICTION: ${HOSTS.B} names what makes it hard; ${HOSTS.A} pushes back with something physical.`)
    steps.push(`THE OUTSIDE LENS: ${lens}`)
  }
  if (deep) steps.push('GOING DEEPER: what breaks if they try this, and where the outside example stops fitting.')
  steps.push('THE TAKEAWAY (final 2 to 4 turns), as set out below.')
  return steps.map((s, i) => `${i + 1}. ${s}`).join('\n')
}
