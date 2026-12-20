/**
 * How an episode is built, picked in code (owner, 20 Dec 2026: "make them less
 * predictable"). The first version always ran the same way: the question, one
 * view, the opposite view, a question. After four, you could say what came next.
 * Same lesson as take-shape.ts: left to the prompt, the model repeats the
 * formula, so code picks the shape and rotates away from the last few.
 *
 * Two things vary, both stored on the episode's thread plan:
 * - the shape (how the views are laid out), and
 * - who tells the story (host A or host B), so the voices swap too.
 *
 * Nothing here adds material: every shape uses only the checked views.
 */

export type Shape = 'versus' | 'pull_first' | 'one_case' | 'fan' | 'their_only'
export type Lead = 'A' | 'B'

/** How many checked views each shape needs. */
export const NEEDS: Record<Shape, number> = { versus: 2, pull_first: 2, one_case: 1, fan: 3, their_only: 0 }

const ORDER: Shape[] = ['versus', 'pull_first', 'one_case', 'fan']

/** What is stored of a past episode's shape (any may be missing on old rows). */
export interface PastShape { shape?: Shape | null; lead?: Lead | null }

type Rand = () => number

/** The shapes that can be built from this many checked views. Pure. */
export function available(views: number): Shape[] {
  if (views <= 0) return ['their_only']
  return ORDER.filter(s => NEEDS[s] <= views)
}

/**
 * Pick a shape: never one used in the last two episodes while another is
 * possible, and the one used longest ago first. Old episodes with no shape
 * count as "versus", which is how they were built. Pure.
 */
export function pickShape(past: PastShape[], views: number, rand: Rand = Math.random): Shape {
  const can = available(views)
  if (can.length === 1) return can[0]
  const seen = past.map(p => p.shape ?? 'versus')
  const recent = new Set(seen.slice(0, 2))
  let pool = can.filter(s => !recent.has(s))
  if (!pool.length) pool = can
  // Longest since last used first; never used counts as longest.
  const since = (s: Shape) => { const i = seen.indexOf(s); return i === -1 ? Infinity : i }
  const best = Math.max(...pool.map(since))
  const top = pool.filter(s => since(s) === best)
  return top[Math.floor(rand() * top.length) % top.length]
}

/** Who tells the views: the other host than last time. Pure. */
export function pickLead(past: PastShape[], rand: Rand = Math.random): Lead {
  const last = past[0]?.lead
  if (last === 'A') return 'B'
  if (last === 'B') return 'A'
  return rand() < 0.5 ? 'A' : 'B'
}

/** The plan after the web check: keep the shape if it can still be built, else pick again. Pure. */
export function settleShape(planned: Shape, views: number, past: PastShape[], rand: Rand = Math.random): Shape {
  return available(views).includes(planned) ? planned : pickShape(past, views, rand)
}

/** How many views the research should keep for a shape. Pure. */
export function keepFor(shape: Shape): number {
  return shape === 'fan' ? 3 : 2
}

/** Views in the order this shape tells them (research lists the side that fits their words first). Pure. */
export function orderViews<T>(shape: Shape, views: T[]): T[] {
  if (shape === 'pull_first' && views.length > 1) return [...views].reverse()
  if (shape === 'one_case') return views.slice(0, 1)
  return views
}

/** The part of the prompt that says how this episode runs. `who` names the host telling the views. Pure. */
export function runBlock(shape: Shape, whoTells: string, whoAsks: string): string {
  const hang = `Never open with "In <month> you noted", never list all their things one after another at the start, and use a month at most once or twice in the whole episode.`
  const collide = `Then, and only where it really collides, where one of their things touches a view, in a clause. Say what the thing is and the one place it touches; never sort their things into the views' two boxes ("that's Nolan's side", "that one is pure mechanics"), never give a note a meaning it does not state, and mention each of their things once. Leave out any of their things that does not truly bear on the question; two is fine, one is fine. Never bring in a project or note of theirs just to have something of theirs in it, and never tie the question to a project that is not one of THEIR THINGS.`
  const who = `${whoTells} tells the views; ${whoAsks} asks the questions a curious friend would and reacts.`
  switch (shape) {
    case 'pull_first':
      return `HOW IT RUNS (this episode starts with the view that pulls against them):
1. Open cold inside the FIRST view below (a place, a year, a person, what they did), as if telling a story to a friend. No question yet, no mention of their things. ${hang}
2. Say plainly where that case lands, then bring in the question it answers and one of their things that it touches (a clause on what it is).
3. The second view: someone who went the other way, and what that looked like. ${who}
4. ${collide}
5. The ending.`
    case 'one_case':
      return `HOW IT RUNS (this episode is one story told properly):
1. Open cold inside the case below (a place, a year, a person), as if telling a story to a friend. Give it most of the episode: what they did, how it came out, in order. ${who} ${hang}
2. Then turn to the question it answers and how it touches one or two of their things (a clause each).
3. ${collide}
4. The ending.`
    case 'fan':
      return `HOW IT RUNS (this episode shows there are more than two answers):
1. Open on the question in a line, hung on ONE of their things (what it is, in a clause). ${hang}
2. Three views, each told briefly in your own words over a few turns, each different in what the person DID. ${who} Do not rank them and do not pair them off: the point is that there are at least three ways, and each costs something different.
3. ${collide}
4. The ending.`
    case 'their_only':
      return `HOW IT RUNS:
1. Open on the question, in a line or two, hung on ONE of their things. ${hang}
2. What their things plainly have in common and the question it leaves.
3. ${collide}
4. The ending.`
    default:
      return `HOW IT RUNS:
1. Open on the question, in a line or two, hung on ONE of their things (what it is, in a clause). ${hang}
2. The views, one after the other, each in your own spoken words. ${who}
3. ${collide}
4. The ending.`
  }
}

/** The line in the JSON reply about the summary, matched to the shape. Pure. */
export function summaryHint(shape: Shape): string {
  switch (shape) {
    case 'one_case': return 'the question and the one real case told. Claim no more than it says'
    case 'fan': return 'the question and that three people answered it three ways. Claim no more than the views say'
    case 'their_only': return 'the question and what their things share. Claim no more than that'
    default: return 'the question and that two people answered it differently. Claim no more than the views say'
  }
}

/** The outside line on the card, matched to the shape. Pure. */
export function lensHint(shape: Shape): string {
  return shape === 'one_case'
    ? 'One plain sentence on what the case did (under 200 characters)'
    : 'One plain sentence on how the views differ (under 200 characters)'
}
