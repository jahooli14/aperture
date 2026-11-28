/**
 * What the draft prompt learns from (Nov 2026).
 *
 * A take is something to think about on a walk: one of their ideas taken a
 * step further with a fact from the world, or two of their ideas that turn
 * out to be the same one (or to argue). The owner picked 7 of 8 of these in
 * a blind test, against 2 of 8 for the old "facts, then a claim about you"
 * shape and the "move for a stalled project" shape.
 *
 * Subject matter is deliberately foreign -- a fact invented here, handed over
 * next to the real corpus, arrives looking exactly like one the notes
 * supplied -- and every outside fact here is true. mull-examples.test.ts runs
 * each good one through the gates.
 */

export interface ExampleEvidence {
  /** How the row appears in a corpus: kind, date, where it's filed. */
  where: string
  text: string
}

export interface MullExample {
  move: string
  evidence: ExampleEvidence[]
  /** The fact from the world it adds, if any. Must be true. */
  outside?: string
  question: string
}

export const GOOD_EXAMPLES: readonly MullExample[] = [
  {
    move: 'thought_experiment -- a "what if" on one of their things, with no right answer',
    evidence: [
      { where: 'note, 2 April 2025', text: "I've replaced every string on the cello at least once" },
      { where: 'project "Cello recordings"', text: 'one piece a month, same cello' },
    ],
    question: 'Every string on the cello has been swapped at least once. Keep going: the bridge, the pegs, then the body. Which swap makes next month a different cello?',
  },
  {
    move: 'constraint -- a small exercise for a walk, with one odd rule',
    evidence: [
      { where: 'note, 14 January 2026', text: 'the market is loudest at seven, before the stalls are up' },
      { where: 'on their "Music" list, rated 5', text: 'Music for Airports' },
    ],
    question: 'Next time through the market, keep only the sounds that could sit on Music for Airports. Count them before seven.',
  },
  {
    move: 'fact -- one true, well-known fact that opens one of their things up',
    evidence: [
      { where: 'note, 5 April 2024', text: 'a good map is one that leaves things out' },
      { where: 'project "Walking guide"', text: 'every route on one folded sheet' },
    ],
    outside: "Harry Beck's 1933 London Underground (Tube) map kept the order of the stations and dropped the real distances.",
    question: "Harry Beck's 1933 Tube map kept the order of the stations and dropped the distances. The walking guide could keep the turns and lose the miles.",
  },
  {
    move: "idea -- a project only they would make, where two of their things meet",
    evidence: [
      { where: 'note, 20 August 2025', text: 'the kettle never sounds the same twice' },
      { where: 'project "Cello recordings"', text: 'one piece a month, same cello' },
    ],
    question: 'A year of the morning kettle, one recording a day, with the cello tuned to whatever note it boils on.',
  },
]

export interface BadExample {
  question: string
  why: string
}

/** The shapes that fail, on foreign subjects. */
export const BAD_EXAMPLES: readonly BadExample[] = [
  {
    question: 'You noted the market is loudest at seven. In your music list you have Music for Airports. Does a morning need noise, or silence?',
    why: 'A note read back, then another, then a riddle. They already know what they said; start from the thing itself.',
  },
  {
    question: "You wondered where a snake's tail starts. It starts at the vent, where the organs end.",
    why: 'The obvious fact. It answers their riddle and kills it -- there is nothing left to think about.',
  },
  {
    question: 'You love paradoxes and you love closing loops. I think you are scared of loose ends.',
    why: 'Psychoanalysis. It puts a feeling on them nobody gave, and it is about them, not the idea.',
  },
  {
    question: 'You liked the silent letter in "subtle". You should start a collection of silent letters.',
    why: 'Advice. A task is not a thought, and it ends the walk instead of starting one.',
  },
  {
    question: 'You mentioned ripples on the pond and a ripple effect at work. Both have ripples in them.',
    why: 'Two things that only share a word. The shared idea has to be real.',
  },
  {
    question: 'You said the cleverest thing is to leave things unsaid. Leaving things unsaid really is clever.',
    why: 'A summary of one note with nothing added. They already know what they said.',
  },
  {
    question: 'You liked the line about the sea. Borges wrote a story about a sea that remembers every ship.',
    why: 'An invented fact dressed as a real one. A wrong fact ruins the whole thing; if unsure, pick another.',
  },
  {
    question: 'You finish some things and drop others. I think you care about balance.',
    why: 'A platitude about who they are. Nobody could disagree with it, so there is nothing to think about.',
  },
]

export function goodExamplesBlock(): string {
  return GOOD_EXAMPLES.map(e =>
    `- ${e.move}\n` +
    e.evidence.map(ev => `    [${ev.where}] "${ev.text}"`).join('\n') +
    (e.outside ? `\n    OUTSIDE: ${e.outside}` : '') +
    `\n  SHOWN: "${e.question}"`,
  ).join('\n\n')
}

export function badExamplesBlock(): string {
  return BAD_EXAMPLES.map(e => `- "${e.question}"\n  Why it fails: ${e.why}`).join('\n')
}
