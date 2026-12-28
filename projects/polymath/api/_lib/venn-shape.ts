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
  const hang = `Never open with "In <month> you noted", never open with a dateline ("London, 1962. Person X..."), never list all their things one after another at the start, and use a month at most once in the whole episode.`
  const collide = `STAY ON ONE SPINE (no tonal whiplash): connect the case directly to the bridge between THEIR THINGS (when 2–3 personal items are listed, surface the surprising link between them as the spine of the episode rather than dropping the second item) and go deep on the actual craft mechanics. Never sort their things into two neat boxes, never end in a string of 12-word fortune-cookie aphorisms, and NEVER do a closing recap.`
  const who = `${whoTells} tells each case casually in a flowing spoken run (35–65 words when a story needs room to land — never chopped into stiff single-sentence fact bullets). ${whoAsks} NEVER echoes or nods at what ${whoTells} just said; instead ${whoAsks} pushes back on the premise, challenges whether the case actually applies to their real material, or flips the angle.`
  switch (shape) {
    case 'pull_first':
      return `HOW IT RUNS (this episode starts with the view that pulls against them):
1. Open cold inside the FIRST view below — drop straight into the weird decision or human stake as if telling a friend at dinner (NEVER "City, Year. Famous person..."). No question yet, no mention of their things. ${hang}
2. Land the twist of that case, then bring in the question it raises and their main dilemma that it collides with.
3. The second view (if there is one): someone who went the other way, and what that cost them. ${who}
4. ${collide}
5. Land the final 2 turns like two real friends wrapping up a walk — let the realization breathe, then leave one natural, earned question hanging.`
    case 'one_case':
      return `HOW IT RUNS (this episode is one story told properly):
1. Open cold inside the case below — drop straight into the weird decision or human stake as if telling a friend at dinner (NEVER "City, Year. Famous person..."). Give it room: what they tried, the unexpected turn, how it came out. ${who} ${hang}
2. Turn straight into their main dilemma and actually wrestle with where the case holds up and where it breaks on their real material.
3. ${collide}
4. Land the final 2 turns like two real friends wrapping up a walk — let the realization breathe, then leave one natural, earned question hanging.`
    case 'fan':
      return `HOW IT RUNS (this episode shows there are more than two answers):
1. Open on the tension in a sharp spoken line, hung on their main dilemma. ${hang}
2. Three views, each told cleanly in your own spoken words with its specific turning point. ${who} Do not rank them and do not pair them off: the point is that there are at least three ways, and each pays a different price.
3. ${collide}
4. Land the final 2 turns like two real friends wrapping up a walk — let the realization breathe, then leave one natural, earned question hanging.`
    case 'their_only':
      return `HOW IT RUNS:
1. Open on the tension, in a sharp spoken line, hung on their main dilemma. ${hang}
2. What their things plainly have in common and the tension it leaves.
3. ${collide}
4. Land the final 2 turns like two real friends wrapping up a walk — let the realization breathe, then leave one natural, earned question hanging.`
    default:
      return `HOW IT RUNS:
1. Open on the tension, in a sharp spoken line, hung on their main dilemma. ${hang}
2. The views, one after the other, each told casually as a real story with its turning point (never "City, Year..."). ${who}
3. ${collide}
4. Land the final 2 turns like two real friends wrapping up a walk — let the realization breathe, then leave one natural, earned question hanging.`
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
