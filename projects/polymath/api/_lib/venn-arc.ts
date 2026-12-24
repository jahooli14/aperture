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
  /** True when the listener has no active project yet (0-project episode). */
  noProject?: boolean
  /** True for project deep-dives backed by a Living Dossier with Taste DNA. */
  studioDeepDive?: boolean
}

/** Words and turns per length. One place, so the two can't disagree. */
export function episodeSize(deep: boolean, format?: EpisodeFormat, outside = 2): { words: number; turns: string; minutes: string } {
  // A thread episode has three of their things and up to two checked outside
  // cases: enough for four minutes without a word of invention (20 Dec 2026,
  // owner: "3 to 4 minutes… something you can dig your teeth into"). With no
  // outside case it is only their things, so it is shorter.
  if (format === 'thread') {
    if (!outside) return { words: 380, turns: '18 to 26 turns', minutes: '3-minute' }
    return deep
      ? { words: 950, turns: '40 to 54 turns', minutes: '6-minute' }
      : { words: 620, turns: '28 to 38 turns', minutes: '4-minute' }
  }
  // A pattern episode has about a hundred words of true material: two of their
  // quotes, one checked fact, one takeaway. Asked for 720 words, the draft
  // filled the rest with invention (ten rounds of testers, 20 Dec 2026).
  if (format === 'pattern' && !deep) return { words: 330, turns: '14 to 22 turns', minutes: '2-minute' }
  return deep
    ? { words: 1300, turns: 'at least 54 turns', minutes: '8-minute' }
    : { words: 720, turns: 'at least 32 turns', minutes: '5-minute' }
}

export function episodeArc({ format, deep, lastTry, lens, noProject = false, studioDeepDive = false }: ArcOptions): string {
  const steps: string[] = []
  if (lastTry) steps.push('HOW IT WENT: one or two turns on how the last thing to try went (see HOW THE LAST ONE WENT), in their words, no praise or verdict. Then:')
  if (studioDeepDive) {
    steps.push(`COLD OPEN ON THE TOUCHSTONE'S CRAFT MOVE: Turn 1 opens directly inside a specific, verifiable studio choice made by one of their named touchstones (e.g. Burial, Ishiguro, Agnes Martin, Ed Ruscha) — NEVER reciting the maker's status or last update. 3–4 lively turns unpacking what that artist actually did and what it cost.`)
    steps.push(`THE COLLISION: Pivot straight into the maker's live tension and pieces — testing whether that touchstone's move actually works here or breaks the project.`)
    steps.push(`REAL SPARRING: ${HOSTS.B} directly challenges the maker's framing or blind spot ("Wait — what if the real problem isn't X at all?"); ${HOSTS.A} pushes back with concrete studio craft (texture, pacing, structure). Genuine disagreement, zero politeness.`)
  } else if (format === 'story') {
    steps.push('COLD OPEN, INSIDE THE STORY: the first line is the outside story: a place, a year, a person, what they were up against. Two or three turns. Stop before how it came out.')
    if (noProject) {
      steps.push('THE TURN: one line on the concrete thing in their note or favourite, and what it sparks for them. A stranger is caught up in one sentence.')
      steps.push(`THE FRICTION: ${HOSTS.B} says what makes that tension tricky; ${HOSTS.A} pushes back with something concrete you can try with your hands.`)
      steps.push('BACK TO THE STORY: how it came out, told properly, and what that opens up for them.')
    } else {
      steps.push('THE TURN: one line on what they are making and where it is stuck. A stranger is caught up in one sentence.')
      steps.push(`THE FRICTION: ${HOSTS.B} says what makes their problem hard; ${HOSTS.A} pushes back with something physical about the work.`)
      steps.push('BACK TO THE STORY: how it came out, told properly, and what that does to their problem.')
    }
  } else if (format === 'thread') {
    steps.push('OPEN ON THEIR FIRST THING: the source note in the recipe. Do not open with "In <month> you wrote a note": start on the thing itself, the sentence in quote marks copied exactly (under 25 words), and give the month in passing ("…, you said back in March"). One or two turns. Say what kind of thing it is in plain words ("a note", "something you added to a list").')
    steps.push(`BRING IN THE OTHERS: each linked thing in a turn or two, with its month, one at a time. ${HOSTS.B} says what the things plainly share, as a guess ("these both look like…"), never why they said it. ${HOSTS.A} answers from how making feels in the hands. Skip any linked thing that does not truly fit; two is fine.`)
    steps.push('THE QUESTION: say plainly the question these raise that anyone who makes things has met. The recipe has the app\'s guess; sharpen it. A stranger should want the answer.')
    steps.push('FIRST OUTSIDE CASE: tell it properly over four to six turns: who, where, when, what happened, how it came out. Use only what its paragraph in the recipe says. The hosts react and ask each other what it shows.')
    steps.push('SECOND OUTSIDE CASE (only if the recipe has one): shorter, three or four turns. Where it agrees with the first, or pulls the other way. If there is only one case, spend the turns on step 6.')
    steps.push(`BACK TO THEIR THINGS: what the outside material shows about the question, ${noProject ? 'turned toward what their note or favourite sparks for them' : 'tried on what they have'}. ${HOSTS.A} and ${HOSTS.B} differ once for a real reason and say why, no staged arguing. Never say what their things mean about them.`)
  } else if (format === 'pattern') {
    steps.push('PUT THEM SIDE BY SIDE: open by quoting two of their own captures at most, whole sentences, with the months. Do NOT say what they have in common or that they are "the same thing": you only know what the two notes say, not how they connect. Say only what is plainly in the words, then ask what the two have to do with each other. A question, never an answer. Never say "same instinct", "same pause", "same problem".')
    steps.push(`THE QUESTION: ${HOSTS.B} asks how the two might connect. ${HOSTS.A} answers from how making actually feels in the hands, as a guess with a reason, never as what they think.`)
    steps.push(`THE OUTSIDE CASE: ${lens}`)
    steps.push(noProject
      ? 'THE TURN: what the outside case opens up from their notes, in two or three turns. Say it as something worth trying, never as what they keep doing or what their notes mean.'
      : 'THE TURN: what the outside case shows that could help the project in the recipe, in two or three turns. Say it as something worth trying, never as what they keep doing or what their notes mean.')
  } else if (format === 'book') {
    steps.push('OPEN ON THE BOOK: what it is and the one thing it really does, in a turn or two. If it is on a list to read, say they haven\'t read it yet.')
    steps.push(noProject
      ? 'THE TURN: one line on the concrete thing in their note or favourite, and what it sparks for them.'
      : 'THE TURN: one line on what they are making and where it is stuck.')
    steps.push(`THE FRICTION: would the book's move work here? ${HOSTS.A} and ${HOSTS.B} disagree for real, and one wins.`)
  } else {
    steps.push(noProject
      ? 'OPEN ON THEIR NOTE: the first line is one concrete thing in their note or favourite and the question it sparks. Not a "you" hypothetical about someone else.'
      : 'OPEN ON THEIR WORK: the first line is one concrete thing in what they are making (a page, a piece, the stuck spot) and the craft question in it. Not a "you" hypothetical about someone else.')
    steps.push(`THE FRICTION: ${HOSTS.B} names what makes it hard; ${HOSTS.A} pushes back with something physical.`)
    steps.push(`THE OUTSIDE LENS: ${lens}`)
  }
  if (deep) steps.push('GOING DEEPER: what breaks if they try this, and where the outside example stops fitting.')
  steps.push(noProject
    ? 'THE TAKEAWAY (final 2 to 4 turns), as set out below: one tiny make that needs zero setup — something they can literally do before they get home.'
    : 'THE TAKEAWAY (final 2 to 4 turns), as set out below.')
  return steps.map((s, i) => `${i + 1}. ${s}`).join('\n')
}
