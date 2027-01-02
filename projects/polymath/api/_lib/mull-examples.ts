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
    move: 'thought_experiment -- one bare question on one of their things, no set-up, no right answer',
    evidence: [
      { where: 'note, 2 April 2025', text: "I've replaced every string on the cello at least once" },
      { where: 'project "Cello recordings"', text: 'one piece a month, same cello' },
    ],
    question: 'Which part of the cello would have to be swapped before next month is a different cello?',
  },
  {
    move: 'mechanism + craft turn -- one real design trick from another field + the exact craft question it opens in their work',
    evidence: [
      { where: 'note, 5 April 2024', text: 'a good map is one that leaves things out' },
      { where: 'project "Walking guide"', text: 'every route on one folded sheet' },
    ],
    outside: "Harry Beck's 1933 London Underground (Tube) map dropped real distances and kept only station order so riders could read it at a glance.",
    question: "Harry Beck's 1933 Tube map dropped real distances so riders could read it at a glance. What breaks in the walking guide if you stop drawing it to scale?",
  },
  {
    move: 'notebook collision -- two things of theirs that pull in opposite directions + the tension it exposes',
    evidence: [
      { where: 'note, 5 April 2024', text: 'a good map is one that leaves things out' },
      { where: 'note, 9 October 2025', text: 'the guide is too thick to fold now' },
    ],
    question: 'A good map leaves things out, yet the walking guide is too thick to fold now. Which whole layer could vanish without anyone getting lost?',
  },
  {
    move: "bold reframe -- one sharp claim flipping how they're looking at a project",
    evidence: [
      { where: 'note, 20 August 2025', text: 'the kettle never sounds the same twice' },
      { where: 'project "Cello recordings"', text: 'one piece a month, same cello' },
    ],
    question: 'Tuning the cello to whatever note the morning kettle boils on turns the room into half the instrument.',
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
  {
    question: 'A woman spends forty years tuning one cello. If the last string she fits is the one she started with, which year did she actually finish?',
    why: 'Showing off: an invented character and a riddle. Say the real thing plainly or leave it out.',
  },
  {
    question: 'In 1953, a botanist spent six months inside a dark greenhouse measuring fern spores.',
    why: 'Bare encyclopedia trivia with no twist, mechanism, or consequence. It leaves the reader thinking "so what?" with nothing to turn over about their work.',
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
