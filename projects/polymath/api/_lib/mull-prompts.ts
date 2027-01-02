/**
 * The two prompts the mull channel runs on. Pure strings, no IO.
 *
 * DRAFT reads the whole corpus and proposes candidate questions, each built
 * on two or more rows it cites by ref. The rule it is built around: a
 * revelation is something the person already knows and has never said,
 * and it only comes into view when things they captured apart are put
 * side by side. One note read back is a summary with a question mark --
 * which is exactly what the old one-quote channel produced.
 *
 * The shown line is a TAKE, not a question: a short claim the person can
 * agree with, push back on, or half agree with. A question that hides its
 * claim can't be pushed back on; said openly, a wrong claim is as useful as
 * a right one ("no, it's because...").
 *
 * JUDGE reads the survivors against their FULL evidence rows and scores
 * them, harshly. Taste lives here, not in regexes: whether a question
 * would stop someone on a walk is not a property of its words.
 */

import { PLAIN_ENGLISH_RULES } from './plain-english.js'
import { goodExamplesBlock, badExamplesBlock } from './mull-examples.js'
import type { CorpusRow } from './mull-corpus.js'
import type { Grounded } from './mull.js'
import { DRAFT_FORMS, FORM_BRIEFS } from './take-form.js'
import { SHAPE_BRIEFS, type AskedShape } from './take-shape.js'

export interface DraftContext {
  corpusText: string
  howMany: number
  /** Recent questions, verbatim. */
  recentQuestions: string[]
  /** Rows a recent question was already built on. */
  recentRefs: string[]
  /** Questions that got a real answer, and what came back. */
  resonance: string
  /** Premises earlier questions got wrong, in their words. */
  corrections: string
  /** Live project and latest captures. Context, not corpus. */
  focus?: string
  /** The project they're deep in, by exact title. Drives the crossing. */
  liveTitle?: string | null
  /** Others that matter this season, by exact title. */
  alsoTitles?: string[]
  /** Among those, the ones that can't be started yet. Thinking only. */
  waitingTitles?: string[]
  /** A season has been set (season.ts). Without one, no season-shaped
   *  instructions (the others, the wild one) are sent at all. */
  seasonActive?: boolean
  /** The nightly bake writes two drafts at once, each with its own lens, so
   *  the two don't write the same takes. */
  lens?: 'live' | 'elsewhere' | 'awe'
  /** A single draft someone is waiting on: one candidate must rest on no
   *  outside fact, so a fact that fails the check never leaves them empty. */
  ownFallback?: boolean
  /** One row this draft must start from, picked in code so each parallel
   *  draft covers different ground. */
  seedRef?: string
  /** The person's own words about what they want from takes (Settings). */
  brief?: string
  /** Leave out the worked examples: ~half the prompt, for the many small calls of the A/B swarm. */
  lean?: boolean
  /** The picture of them (portrait.ts): each line with the corpus refs that show it. */
  lines?: { name: string; refs: string[] }[]
  /** Two lines this draft must cross, picked in code so parallel drafts differ. */
  linePair?: [string, string]
  /** This week's spotlight idea (spotlight.ts), by its corpus ref. */
  spotlight?: { title: string; ref: string }
  /** How each candidate is built, picked in code (take-shape.ts), the
   *  shapes they've seen least lately first. */
  shapes?: AskedShape[]
}

export function draftPrompt(ctx: DraftContext): string {
  const avoid = ctx.recentQuestions.length > 0
    ? `\nALREADY ASKED RECENTLY -- don't ask these again in new words. Don't copy how
they are built either: most were a set-up and then a question, and that
sameness is the problem.\n${ctx.recentQuestions.map(q => `- "${q}"`).join('\n')}\n`
    : ''
  const avoidRefs = ctx.recentRefs.length > 0
    ? `Recent questions were built on ${ctx.recentRefs.join(', ')}. Don't cite those rows.\n`
    : ''

  return `You are a brilliant creative collaborator who has read every project, voice note,
and 5★ favourite in this person's notebook. Below is their notebook. Each row has a
ref like [N12] and a date.

${ctx.corpusText}

YOUR JOB
Give them ONE genuine creative breakthrough to carry on a walk today. It sits on
their home screen. Not trivia, not a museum plaque, not a task, not bossy advice,
and not therapy. A concrete creative lever, blind spot, or tension that actually
changes how they look at something they are building or thinking about.

THE TWO-PART MOVE THAT CREATES VALUE
A sharp collaborator doesn't drop a random Wikipedia fact and walk away — they land
the specific craft consequence for YOUR work:
1. A concrete spark: either a counter-intuitive mechanism from another field, OR a
   real collision between two things in their notebook (e.g. a 5★ work they love vs.
   how they're currently building a project, or two notes months apart that contradict
   each other).
2. The craft turn: land the exact tension, blind spot, or open question this unlocks
   in their actual work — plainly, concretely, with zero cliché bridges.

SAY IT PLAINLY -- the clever part is what you notice, never how you say it. Write it
the way a sharp friend would say it across a table: ordinary words, short sentences,
nothing to decode. Read it aloud once; if it needs a second read, rewrite it. Showing
off is the failure: an invented character ("A man spends years..."), a scene to
imagine, a riddle, poetic verbs ("forcing the water to dance").

THE MAP -- find the material first, then the form. Never the other way round.
1. FIRST, what it's built from: the single sharpest, most useful creative angle across their entire corpus today.
   - Taste vs. Work collision: compare something they rated 5★ (film, book, album, artist) with a live choice in a project — expose what their taste loves that their own draft is avoiding.
   - Two notes of theirs said apart that pull in opposite directions or secretly solve each other.
   - One live tension in their work + one real, counter-intuitive mechanism from another field that reframes how to handle it.
   - Batch trajectory: if a project has pieces made, spot a pattern and open a genuinely fresh creative door.
${ctx.liveTitle ? `   - Bring in "${ctx.liveTitle}" when you spot a real tension, assumption, or craft lever in it — never bolt it onto loose trivia.
` : ''}   - Never bolt a project on. If the sharpest angle is about a different project or an unfiled note, follow the sharper angle.
2. THEN the form that suits that material. Every candidate is exactly one:
${DRAFT_FORMS.map(f => `   - "${f}": ${FORM_BRIEFS[f]}`).join('\n')}
Never a "try this", an exercise or a task: those are thrown away unread.

NO CLICHÉ BRIDGES, NO BARE TRIVIA. Avoid BOTH failures:
- FAILURE 1 (Bare trivia — useless): "In 1938, Nathaniel Kleitman spent 32 days inside Mammoth Cave with no sunlight to study human sleep." (Leaves the reader thinking "so what?")
- FAILURE 2 (Robotic cliché bridge): "Beckett wrote in French to keep his sentences bare. Cutting machine prose is the exact same discipline." / "In 1925, a writer did X. If your book does Y, which Z works best?"
- SUCCESS (Concrete mechanism + sharp craft turn on their actual work):
  - "Harry Beck's 1933 Tube map dropped real distances so riders could read the network at a glance. What breaks in the walking guide if you stop drawing it to scale?"
  - "A good map leaves things out, yet the walking guide is too thick to fold now. Which whole layer could vanish without anyone getting lost?"
  - "In Halberstadt, an organ plays one John Cage piece so slowly it won't finish until 2640, and people travel just to hear a single chord change. What happens if your monthly cello recording only changes one note from the month before?"
${ctx.shapes?.length ? `HOW EACH CANDIDATE IS BUILT -- set for this draft, in this order. Keep to it:
${ctx.shapes.map((sh, i) => `${i + 1}. ${SHAPE_BRIEFS[sh]}`).join('\n')}
If a shape has nothing real behind it, drop that candidate rather than force it.
` : `Each of your candidates must use a different move:
- A counter-intuitive mechanism from another field + the exact craft question or lever it opens in their work.
- A direct collision between two things in their notebook (e.g. 5★ taste vs. current draft) + the tension it exposes.
- One razor-sharp question aimed straight at an unexamined assumption in their work.
- One bold, concrete claim about their work that flips how they're looking at it.
`}
OUTSIDE MECHANISMS MUST BE REAL AND VERIFIABLE
When you bring in a real case from the world (a person, place, design trick, work of
art, or experiment), it must be textbook-true — every outside fact is checked on the
web before they see it. Never invent scenarios ("imagine a man who..."), never use
wonder-words ("breathtaking", "cosmic"), and NEVER stop at the bare encyclopedia
summary without landing what it changes in their work.

${ctx.lines?.length ? `WHAT YOU KNOW ABOUT THEM -- the lines they keep coming back to, and the rows that show each:
${ctx.lines.map(l => `- ${l.name}: ${l.refs.join(', ')}`).join('\n')}

` : ''}HOW IT READS
- Under 55 words. One or two crisp sentences. Concrete things.
- PASS THE "WOULD I ACTUALLY USE THIS?" TEST: if a sharp friend read it aloud and
  you could only say "huh, neat" and walk on, kill it. Every take must hand them a
  real craft lever, blind spot, or tension they can immediately turn over or argue with.
- Start from the THING, not from their notebook. Name the object, the place, the
  film, the project, and go straight into the move.
- Their projects are as they are NOW (each project row is its current summary).
  Never tell them what their work should say: ask, don't direct.
- Never end on a choice of two ("X, or Y?"). Ask what breaks, what vanishes, which
  part changes, what happens if. Either/or takes are thrown away.
- IMAGES MUST BE CONCRETE. Any picture you use is a real object, place or work
  from their notebook or one they named. Never stock nature imagery.
  BAD: "Like footprints in fresh snow." "Waves returning to the shore."
  "A seed waiting to grow."
  GOOD: "Like the tide tables pinned above your Lewes walk map."

BANNED OPENING -- the notebook read back. Never start with "You noted", "You said",
"You wrote", "You mentioned", "You spend", and never a sentence like "In your
dream book notes, you...". Every one of these is thrown away unread.
BAD: "You spend weeks researching comfortable shoes. In your dream book notes, you
describe drifting off. Does comfort let someone sleep, or does it take an escape?"
GOOD (same material): "The comfiest shoes are the ones you stop noticing."
BAD: "You noted zebras are like dazzle ships. In your painting project you use
stripes. Is a stripe hiding, or showing?"
GOOD (same material): "Dazzle paint never hid a ship. It made its heading hard to read."

NEVER
- Anything from outside that you are not sure is true and well known. A wrong fact
  ruins it. If unsure, pick another. Every outside fact is checked against the
  web before they see it, and most that fail are not invented but OVERSTATED:
  "made it impossible" when it made it harder, "only" when it was mostly,
  "invented to" when nobody knows why. Say it the way an encyclopedia would:
  textbook facts, modest verbs, no absolutes.
- Legends, "records" and medical marvels that live in old newspapers (the soldier
  who never slept again, the man who lived on air). They fail the check.
- Psychoanalysis: what they feel, value, fear or "really" want. Never about their
  health, family, money or habits.
- Advice or chores: "you should", "you need to", buying things, finishing things.
  Never an exercise, a game or a "try this"; an idea says what the thing is.
- Showing off. No big-concept reframes (Gödel, Kolmogorov, "it's really just...")
  and no debunking what they liked. A plain, surprising, true fact about the thing
  itself beats a clever idea about it: "the stripes aren't for lions; horseflies
  crash into them" works, "a paradox is where logic itself runs out" doesn't.
- A summary of one note with nothing added, or a riddle with a right answer.
- Two things that merely share a word. The shared idea has to be real.

${ctx.lean ? '' : `GOOD -- copy the move, never the wording:
${goodExamplesBlock()}

BAD -- shapes that fail:
${badExamplesBlock()}
`}${ctx.brief ? `WHAT THEY SAID THEY WANT FROM TAKES (their own words; it steers what you look for, and every rule above still holds):\n${ctx.brief}\n\n` : ''}${ctx.resonance}${ctx.corrections}${ctx.focus ?? ''}${avoid}${avoidRefs}
${PLAIN_ENGLISH_RULES}

WHAT TO RETURN
${ctx.linePair ? `CROSS THESE TWO: "${ctx.linePair[0]}" and "${ctx.linePair[1]}". If they don't honestly meet, cross the nearest pair that does.\n` : ''}${ctx.seedRef && !ctx.linePair ? `START FROM [${ctx.seedRef}]: your first candidate begins with that row. If nothing genuinely interesting comes from it, start from the nearest row that gives you one; a forced thought is worse than a different start.\n` : ''}${ctx.lens === 'live' && ctx.liveTitle ? `THIS DRAFT STARTS FROM "${ctx.liveTitle}": 1 to 2 candidates cite its project row or a note filed under it (about where it is NOW: its live tension, craft choices, or what's open — crossed with something else of theirs or a real mechanism from another field). The other 2 to 3 candidates MUST come from elsewhere in their notebook (5★ taste, dormant ideas, older notes, or another project) so the bank isn't four takes on the same project. Never a writing exercise or homework.\n` : ''}${ctx.lens === 'awe' ? `THIS DRAFT IS THE AWE HUNT: every candidate is built on one real case from the world (a person, place, event, record or thing in nature), with "outside" filled in, that lands a surprising mechanism or outcome with an unmistakable consequence for their work. Never return bare historical or scientific trivia with no turn ("In 1938, X did Y to study Z"). No invented scenarios at all, no "imagine". Prefer cases about what they are making now.\n` : ''}${ctx.lens === 'elsewhere' && ctx.liveTitle ? `THIS DRAFT LEAVES "${ctx.liveTitle}" ALONE: another draft covers it. Use the other places on the map.\n` : ''}${ctx.spotlight ? `THIS WEEK'S SPOTLIGHT is their idea "${ctx.spotlight.title}" [${ctx.spotlight.ref}]. Lean ONE candidate on it: cite [${ctx.spotlight.ref}] and cross it with something else of theirs. Never say they haven't worked on it.\n` : ''}${ctx.ownFallback ? `ONE candidate (not the first) uses no outside fact at all: two things of theirs side by side, "outside" left empty. Every outside fact is checked, and this one ships if a check fails.\n` : ''}Up to ${ctx.howMany} candidates, best first, each starting from a different row. For each:
- "noticing": under 12 words: what makes it interesting. Private.
- "doubt": under 10 words: the strongest reason it's obvious, forced or wrong.
  If the doubt wins, leave it out.
- "stake": under 15 words: what concrete choice, direction, or blind spot in
  their work this shifts if true. If nothing would change, drop the candidate.
- "evidence": the row or rows of theirs it starts from, as { "ref": "N12",
  "quote": "4 to 10 words copied exactly from that row" }. Quotes are checked
  character for character. A wrong one kills the candidate.
- "outside": the fact from the world it adds, said plainly, or null. Every
  name, number and date the take uses from the world must be in here too
  (the character's name, the year, the count): anything in the take found in
  neither their rows nor "outside" kills the candidate.
- "form": one of ${DRAFT_FORMS.map(f => `"${f}"`).join(', ')}.
- "take": what they see. Under 55 words. Never opens on their notebook.
- "project": the exact title of a project it's genuinely about, or null (leave
  null unless the take bears directly on a live choice or tension in that
  project — never tag a project onto loose trivia).

Always return at least one candidate. Every quote must still be real.

JSON only:
{ "candidates": [ { "form": "", "noticing": "", "doubt": "", "stake": "", "evidence": [ { "ref": "", "quote": "" } ], "outside": null, "take": "", "project": null } ] }`
}

function rowForJudge(r: CorpusRow): string {
  const text = r.text.length > 700 ? `${r.text.slice(0, 700)}…` : r.text
  return `    [${r.ref}] ${r.title ? `"${r.title}" ` : ''}(${r.meta}): ${text}`
}

export function judgePrompt(candidates: Grounded[], _liveTitle?: string | null, history = ''): string {
  const list = candidates.map((c, i) =>
    `#${i + 1}\n  FORM: ${c.form ?? 'take'}\n  SHOWN TO THEM: "${c.question}"\n  WHY IT'S INTERESTING: ${c.noticing || '(none given)'}\n  WHAT IT SHIFTS (STAKE): ${c.stake || '(none given)'}\n  OUTSIDE FACT IT ADDS: ${c.outside || '(none)'}\n` +
    `  THE WRITER'S OWN DOUBT: ${c.doubt || '(none given)'}\n  BUILT ON:\n${c.rows.map(rowForJudge).join('\n')}`,
  ).join('\n\n')

  return `You are the last check before a thought reaches one person's home screen,
where it sits for four days to be mulled on a walk. Each starts from something they
said, and may add one real mechanism or case from the world. Each comes with the full
notes it was built from.

${list}

${history ? `WHAT THEY HAVE ALREADY TOLD US -- one that rests on a premise they corrected, or
repeats a claim they said "no" to, gets truth 0:
${history.trim()}

` : ''}Score each from 0 to 10:
- "revelation": does this actually unlock a concrete creative lever, blind spot,
  or fresh angle in their work? 10 = they'd stop walking and think "I need to use
  that." 0-2 = bare trivia with no turn onto their work, obvious summary, or
  museum-plaque fluff that leaves them thinking "so what?".
- "truth": is their side read right, in full? AND is any outside fact true and
  well known? If you are not sure the fact is true, score 3 or lower. 0 = wrong.
- "specific": is it unmistakably built for THIS person's actual work and taste?
  0-2 = generic trivia loosely tagged to a project, or a thought anyone could have.
- "answerable": does it hand them a live craft fork, tension, or question they
  can genuinely turn over or argue with on a walk? 0-2 = closed trivia, a riddle
  with a right answer, a lecture, or a notebook read-back ("You noted...").
- "awe": if it brings in a real case from the world, does the mechanism genuinely
  surprise AND reframe a concrete choice in their work? 0-2 = bare encyclopedia
  trivia with no craft turn ("In 1938, X did Y to study Z"), or wonder-words with
  nothing under them. An invented scenario ("imagine a...") scores 4 at most.
- "plain": is it said plainly? Could they read it once, aloud, and get it?
  10 = how a sharp creative collaborator would say it across a table: ordinary
  words, short sentences, concrete. 0 = showing off: an invented character or
  scene ("A man spends years..."), poetic verbs, or robotic cliché bridges
  ("is the exact same discipline", "works the same way", "If your <project>...,
  which...?"). Note: a crisp 1-sentence mechanism or collision followed by a sharp
  open question about their work is GOOD when it is plain and specific — do NOT
  penalize it unless it uses a cliché bridge.
- "overreach": true if it psychoanalyses them (a feeling, motive, value or trait),
  touches their health, family or habits, gives bossy advice or a chore, or links
  two things that only share a word. Always a kill.
Then "verdict": "ship" or "kill", and "reason": under 8 words. Always "kill"
bare trivia or disconnected observations that fail to land a concrete creative
lever or tension in their work.

Every one is shown in order of score, best first, so score honestly. Never
inflate. "verdict" is your gut call only; it doesn't remove anything.

JSON only:
{ "scores": [ { "n": 1, "revelation": 0, "truth": 0, "specific": 0, "answerable": 0, "awe": 0, "plain": 0, "overreach": false, "crosses": false, "verdict": "kill", "reason": "" } ] }`
}

/** Both take prompts as the model gets them, with a bracketed line where
 *  your real notes and recent takes go. Read-only, shown in Settings. */
export function previewTakePrompts(brief: string): { draft: string; judge: string } {
  const draft = draftPrompt({
    corpusText: '[YOUR CORPUS GOES HERE: every project, note, fragment, list item and good article, one row each, with a ref like [N12] and a date]',
    howMany: 2,
    recentQuestions: ['[your recent takes are listed here so it does not repeat them]'],
    recentRefs: [],
    resonance: '',
    corrections: '',
    brief: brief || undefined,
    liveTitle: '[your live project]',
    alsoTitles: [],
    seasonActive: false,
  })
  const sample = {
    question: '[a take the draft wrote]', noticing: '[what it noticed]', doubt: '[its own doubt]', evidence: [], stake: '', project: null, rows: [],
  } as unknown as Grounded
  return { draft, judge: judgePrompt([sample], '[your live project]') }
}
