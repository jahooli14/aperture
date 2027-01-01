/**
 * How a take is built, read in code. Pure, no IO.
 *
 * The owner (15 Dec 2026): "they are all forced… they shouldn't always be a
 * then b then c". A then b then c is a set-up, a bridge back to their
 * project, then a question. The prompt was loosened that day and it barely
 * moved: of the 9 takes baked the next evening, 6 were still a set-up and a
 * question or a fact with a "the exact same discipline" bridge, and a run on
 * the real corpus shipped three of three as set-up + question. Two reasons:
 * the draft was handed its own recent takes verbatim (a few-shot of the
 * formula), and the worked examples themselves ended on a bridge.
 *
 * So the shape is now picked in code, the way seeds are: each candidate in
 * each parallel draft is told which shape to be, the ones they've seen
 * least lately first. A formula shape still ships when nothing else holds,
 * marked down, never banned.
 */

/** Shapes a candidate can be asked for. ('idea' was retired from DRAFT_FORMS in Dec 2026.) */
export const ASKED_SHAPES = ['plain_fact', 'one_line', 'bare_question', 'side_by_side'] as const
export type AskedShape = (typeof ASKED_SHAPES)[number]

/** Every shape the reader can find, the formula ones included. */
export type TakeShape =
  | AskedShape
  | 'idea'           // retired from new drafts; kept so old rows parse cleanly
  | 'plain'          // two or three plain sentences, no bridge, no question
  | 'setup_question' // a set-up sentence, then a question: the formula
  | 'if_question'    // "If X, what Y?" in one breath: the same formula
  | 'bridge'         // a fact, then a sentence tying it back: the formula

export const FORMULA_SHAPES: ReadonlySet<TakeShape> = new Set(['setup_question', 'if_question', 'bridge'])

/** What the draft is told each asked shape is. */
export const SHAPE_BRIEFS: Record<AskedShape, string> = {
  plain_fact: 'form "fact". One surprising, true mechanism or outcome from the world, told straight in one or two sentences, that immediately reframes a live choice in their work. Never stop at a bare encyclopedia summary ("In 1938, X spent 32 days in a cave to study sleep") — deliver the twist, mechanism, or consequence that makes them rethink their own thing. Do NOT add a clumsy "the exact same discipline" bridge sentence.',
  one_line: 'form "fact". One sharp sentence about a real tension or hidden assumption in their own thing, seen from a new side. No outside fact, no question, no set-up.',
  bare_question: 'form "thought_experiment". One short question aimed at a real choice or trade-off in their work, and nothing else: one sentence, no set-up before it, not opening on "If", "When" or "As".',
  side_by_side: 'form "fact". Two things of theirs, said months apart, that argue or turn out to be one idea, put next to each other in one or two plain sentences of your own words. The second must change how the first reads. Never two of their lines pasted together, nothing from outside, no question, and don\'t explain what they share. If no two honestly meet, write a "one_line" instead.',
}

const split = (text: string) => text.trim().split(/(?<=[.!?])\s+(?=["'“A-Z0-9])/).filter(Boolean)

const IF_OPEN = /^\s*["'“]?(?:if|when|as|once|now that|since|given that|suppose)\b/i
const YEAR_OPEN = /^\s*(?:in|by|back in|around)\s+(?:the\s+)?\d{3,4}s?\b/i
/** A sentence whose job is to tie what came before back to them. */
const BRIDGE = new RegExp([
  String.raw`\bthe (?:exact |very )?same (?:idea|way|thing|move|discipline|trick|rule|principle|logic|instinct)\b`,
  String.raw`\bworks (?:the same|like)\b`,
  String.raw`\bjust like\b`,
  String.raw`\bexact same\b`,
  String.raw`\bsame is true\b`,
  String.raw`\b(?:does|is doing) (?:that|this|the same)\b`,
  String.raw`\bis (?:basically|essentially|really) (?:a|the|what)\b`,
  String.raw`\b(?:at|about) (?:that|the same) (?:speed|pace|rate|scale)\b`,
].join('|'), 'i')
const BRIDGE_OPEN = /^\s*(?:like\b[^,.]{1,40},|(?:so (?:your|the)|that's (?:what|how|why)|in the same way|just as|the same goes)\b)/i

/**
 * The shape of a take. `form` breaks one tie: an idea that is a single
 * statement reads as "idea", not "one_line".
 */
export function shapeOf(text: string, form?: string, outside?: string | null): TakeShape {
  const s = split(text)
  if (s.length === 0) return 'one_line'
  const last = s[s.length - 1]
  if (last.includes('?')) {
    if (s.length >= 2) return 'setup_question'
    return IF_OPEN.test(last) ? 'if_question' : 'bare_question'
  }
  if (s.slice(1).some(x => BRIDGE.test(x) || BRIDGE_OPEN.test(x))) return 'bridge'
  if (s.length >= 3 && YEAR_OPEN.test(s[0])) return 'bridge'
  if (form === 'idea') return 'idea'
  if (s.length === 1) return BRIDGE.test(s[0]) ? 'bridge' : outside ? 'plain_fact' : 'one_line'
  return outside ? 'plain_fact' : 'plain'
}

export const isFormula = (shape: TakeShape): boolean => FORMULA_SHAPES.has(shape)

/** Rank taken off a formula take. As big as a cold form: something built
 *  differently leads unless the formula one is clearly better. */
export const FORMULA_PENALTY = 14
/** Rank taken off a take built like one they saw in the last few. */
export const RECENT_SHAPE_PENALTY = 4
/** How many recent takes count for that. */
export const RECENT_SHAPE_WINDOW = 3

/** Rank off for how a take is built, given the shapes of their latest
 *  takes (newest first). Pure. */
export function shapePenalty(shape: TakeShape, recentShapes: TakeShape[]): number {
  return (isFormula(shape) ? FORMULA_PENALTY : 0)
    + (recentShapes.slice(0, RECENT_SHAPE_WINDOW).includes(shape) ? RECENT_SHAPE_PENALTY : 0)
}

/**
 * The asked shapes, least used lately first: a shape not seen in the
 * recent takes goes before one that was, and a stable order breaks ties.
 */
export function freshShapes(recentShapes: TakeShape[]): AskedShape[] {
  const lastSeen = (sh: AskedShape) => {
    const i = recentShapes.indexOf(sh)
    return i === -1 ? Infinity : i
  }
  return [...ASKED_SHAPES].sort((a, b) => lastSeen(b) - lastSeen(a) || ASKED_SHAPES.indexOf(a) - ASKED_SHAPES.indexOf(b))
}

/**
 * Which shapes draft number `call` asks for, `perCall` of them, dealt round
 * the fresh order so parallel drafts between them cover every shape before
 * any repeats. `exclude` keeps a shape off a draft that can't honour it
 * (the awe hunt is all outside facts, so never "side_by_side").
 */
export function shapesForDraft(
  fresh: AskedShape[], call: number, perCall: number, exclude: AskedShape[] = [],
): AskedShape[] {
  const usable = fresh.filter(s => !exclude.includes(s))
  if (usable.length === 0) return []
  const out: AskedShape[] = []
  for (let k = 0; out.length < perCall && k < usable.length * 2; k++) {
    const sh = usable[(call * perCall + k) % usable.length]
    if (!out.includes(sh)) out.push(sh)
  }
  return out
}
