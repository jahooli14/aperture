/**
 * What an episode is built from, picked in code before the model writes a
 * word. Pure + tested.
 *
 * Why (13 Dec 2026): left to pick its own topic from everything, the draft
 * landed on the loudest pattern in the notes, which is the maker filing and
 * attaching things. Four episodes in three days: three asked "why does every
 * project get an archive / a container / an audience", two were about the
 * app, all four lenses came from art, design or archives, and only one
 * takeaway touched the novel being rewritten. Five reviewers (a podcast
 * host, a neuroplasticity researcher, a curator, a filter-bubble researcher,
 * a polymath) all said the same: code picks the starting points, the way
 * `pickSeeds` does for takes. Stay close on the project, go far on the lens.
 *
 * The recipe:
 * - anchor: every other episode the project on Today, the rest the Making
 *   now project used least recently; never the same one twice in a row, and
 *   no project more than 3 times in 8.
 * - problem: their own last words on the anchor (the real open problem).
 * - far: one thing from elsewhere in their world not used lately: a line
 *   from the picture of them, something on their lists, or a note 1-6
 *   months old. Kinds rotate.
 * - field: where the outside example comes from, off a wheel of far fields,
 *   never the anchor's own medium and never one of the last 4 used.
 * - format: the question, one true story told in full, or a book from their
 *   list taken seriously. Rotates.
 */

import type { Shape, Lead } from './venn-shape.js'

export type EpisodeFormat = 'question' | 'story' | 'book' | 'pattern' | 'thread'
export type FarKind = 'line' | 'list' | 'note'

export interface FarThing { kind: FarKind; text: string }

/** Something they keep coming back to, from the picture of them: the line,
 *  the real captures it rests on (title and month, nothing invented), and the
 *  Making now projects among them. */
export interface PatternLine { name: string; evidence: string[]; project_ids: string[] }

export type ThreadItemKind = 'memory' | 'list_item' | 'project' | 'reading'

export interface EpisodeSource {
  title: string
  url: string
  stance?: string
}

/** One thing an episode is built from: a note, a list item, a reading highlight or a project, in their words. */
export interface ThreadItem {
  kind: ThreadItemKind
  id: string
  title: string
  /** What they said, or what it is, in whole sentences. */
  said: string
  month: string
  /** True when kind === 'project' and the project is older/parked/composting (contrast only, never the closing focus). */
  parked?: boolean
}

/**
 * A trigger note and the things it links to (venn-graph.ts), plus the outside
 * material found and checked for it (venn-research.ts). The back-end only:
 * nobody sees the links.
 */
export interface ThreadPlan {
  pool: 'recent' | 'mid' | 'old'
  trigger: ThreadItem
  links: ThreadItem[]
  /** The app's guess at the one question they share; the draft may sharpen it. */
  question: string | null
  /** Short real cases from outside, each checked on the web. */
  outside: string[]
  /** How each outside case answers the question, in a few words (same order). */
  stances?: string[]
  /** Verified source pages behind the outside cases. */
  sources?: EpisodeSource[]
  /** What the things plainly share, one sentence (the connection check). */
  shared?: string | null
  /** How the episode is laid out and which host tells the views (venn-shape.ts). */
  shape?: Shape
  lead?: Lead
  /** When it was picked, so a missing usage table can still be worked out. */
  at: string
}

export interface Recipe {
  anchor_id: string | null
  anchor_title: string | null
  problem: string | null
  far: FarThing | null
  field: string | null
  /** Up to three far fields to choose from; the draft picks the truest fit. `field` is the first. */
  fields?: string[]
  format: EpisodeFormat
  /** Set for the 'pattern' format: what they keep doing, and where it shows. */
  pattern?: { name: string; evidence: string[] } | null
  /** Set for the 'thread' format: a trigger note, what it links to, and outside material. */
  thread?: ThreadPlan | null
  /** Seconds spent in each stage of making the episode, for finding what is slow. */
  timings?: Record<string, number>
}

/** A past episode's recipe as stored (any field may be missing on old rows). */
export interface PastRecipe {
  anchor_id?: string | null
  anchor_title?: string | null
  far?: FarThing | null
  field?: string | null
  format?: EpisodeFormat | null
  pattern?: { name: string } | null
  thread?: { pool?: 'recent' | 'mid' | 'old'; at?: string; shape?: Shape; lead?: Lead; stances?: string[]; trigger?: { kind: string; id: string }; links?: { kind: string; id: string }[] } | null
}

/**
 * Far fields. `near` words in the anchor's title or description mean the
 * project already lives there, so it can't be the far field. Art, design,
 * film, music, museums and archives are left off on purpose: all four
 * first lenses came from that one shelf.
 */
export const LENS_FIELDS: { field: string; near: string[] }[] = [
  { field: 'biology and animal behaviour', near: ['animal', 'bird', 'zebra', 'caribou', 'fox', 'biology'] },
  { field: 'sport and coaching', near: ['sport', 'football', 'golf', 'running', 'coach'] },
  { field: 'law and courts', near: ['law', 'legal', 'court'] },
  { field: 'engineering and bridges', near: ['engineer', 'bridge', 'machine', 'code', 'app'] },
  { field: 'restaurant kitchens', near: ['cook', 'recipe', 'food', 'kitchen', 'sandwich', 'bake'] },
  { field: 'linguistics and how language changes', near: ['language', 'linguistics', 'translation'] },
  { field: 'navigation and sailing', near: ['sail', 'boat', 'navigation', 'map'] },
  { field: 'medicine and surgery', near: ['medicine', 'medical', 'surgery', 'heart', 'health', 'doctor'] },
  { field: 'astronomy', near: ['astronomy', 'star', 'planet', 'space'] },
  { field: 'farming and gardening', near: ['farm', 'garden', 'tree', 'willow', 'plant'] },
  { field: 'aviation', near: ['plane', 'flight', 'pilot', 'aviation'] },
  { field: 'chess and games', near: ['chess', 'game', 'puzzle'] },
  { field: 'mathematics', near: ['maths', 'mathematics', 'geometry', 'number'] },
  { field: 'crafts and trades: clockmaking, bookbinding, carpentry', near: ['wood', 'carpentry', 'carpenter', 'clock', 'bookbind', 'table', 'toy'] },
]

/** A project that is the app itself, not creative work. Kept out of the podcast. */
export const NOT_THE_WORK = /^(aperture|theseus|polymath)$/i

export const ANCHOR_CAP = 3
export const VARIETY_WINDOW = 8
export const FIELD_COOLDOWN = 4
export const FAR_COOLDOWN = 6

type Rand = () => number

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Index of the newest past episode anchored on `id` (0 = last one), or Infinity. */
function lastUsed(id: string, past: PastRecipe[]): number {
  const i = past.findIndex(p => p.anchor_id === id)
  return i < 0 ? Infinity : i
}

/** Every other episode on Today's project; otherwise the least recently used. */
export function pickAnchor(
  making: { id: string; title: string }[],
  liveId: string | null,
  past: PastRecipe[],
): { id: string; title: string } | null {
  if (!making.length) return null
  const last = past[0]?.anchor_id ?? null
  const window = past.slice(0, VARIETY_WINDOW - 1)
  const overused = (id: string) => window.filter(p => p.anchor_id === id).length >= ANCHOR_CAP
  const live = liveId ? making.find(p => p.id === liveId) : undefined
  if (live && live.id !== last && !overused(live.id)) return live
  const others = making.filter(p => p.id !== last && p.id !== live?.id && !overused(p.id))
  const pool = others.length ? others : making.filter(p => p.id !== last)
  if (!pool.length) return making[0]
  // Least recently used first; ties keep the order given (newest active first).
  return [...pool].sort((a, b) => lastUsed(b.id, past) - lastUsed(a.id, past))[0]
}

/** The far fields this anchor may use: not its own medium, not one used lately. */
export function eligibleFields(anchorText: string, past: PastRecipe[]): string[] {
  const text = norm(anchorText)
  const recent = new Set(past.slice(0, FIELD_COOLDOWN).map(p => p.field).filter(Boolean))
  // Whole words, give or take an ending: "star" must not catch "start".
  const has = (w: string) => new RegExp(`\\b${w}(s|es|ing|er|ers)?\\b`).test(text)
  const notMine = LENS_FIELDS.filter(f => !f.near.some(has))
  const fresh = notMine.filter(f => !recent.has(f.field))
  return (fresh.length ? fresh : notMine).map(f => f.field)
}

export function pickField(anchorText: string, past: PastRecipe[], rand: Rand = Math.random): string {
  const fields = eligibleFields(anchorText, past)
  return fields[Math.floor(rand() * fields.length) % fields.length]
}

/** Three different far fields, in random order, so the draft can pick the one with a real case that fits. */
export function pickFields(anchorText: string, past: PastRecipe[], rand: Rand = Math.random, n = 3): string[] {
  const pool = [...eligibleFields(anchorText, past)]
  const out: string[] = []
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length) % pool.length, 1)[0])
  return out
}

const farKey = (t: string) => norm(t).slice(0, 60)

/** One thing from elsewhere in their world: the kind used least lately, an item not used lately. */
export function pickFar(pool: FarThing[], past: PastRecipe[], rand: Rand = Math.random): FarThing | null {
  const used = new Set(past.slice(0, FAR_COOLDOWN).map(p => (p.far ? farKey(p.far.text) : '')).filter(Boolean))
  const fresh = pool.filter(f => !used.has(farKey(f.text)))
  const items = fresh.length ? fresh : pool
  if (!items.length) return null
  const kinds = [...new Set(items.map(f => f.kind))]
  const kindLast = (k: FarKind) => {
    const i = past.findIndex(p => p.far?.kind === k)
    return i < 0 ? Infinity : i
  }
  const kind = kinds.sort((a, b) => kindLast(b) - kindLast(a))[0]
  const ofKind = items.filter(f => f.kind === kind)
  return ofKind[Math.floor(rand() * ofKind.length) % ofKind.length]
}

export const PATTERN_COOLDOWN = 6

/** A pattern not told back lately. Rests on three real captures or it isn't one. */
export function freshPatterns(patterns: PatternLine[], past: PastRecipe[]): PatternLine[] {
  const used = new Set(past.slice(0, PATTERN_COOLDOWN).map(p => (p.pattern?.name ? norm(p.pattern.name) : '')).filter(Boolean))
  return patterns.filter(p => p.evidence.length >= 3 && p.project_ids.length > 0 && !used.has(norm(p.name)))
}

/** The format used least lately. "book" only when there's a book on their list,
 *  "pattern" only when something they keep doing is ready to be told back. A
 *  format never used yet goes first, in this order: pattern, question, story, book. */
export function pickFormat(past: PastRecipe[], hasBook: boolean, hasPattern = false): EpisodeFormat {
  const formats: EpisodeFormat[] = ['question', 'story']
  if (hasBook) formats.push('book')
  if (hasPattern) formats.unshift('pattern')
  const lastOf = (f: EpisodeFormat) => {
    // Episodes from before formats existed were all "question".
    const i = past.findIndex(p => (p.format ?? 'question') === f)
    return i < 0 ? Infinity : i
  }
  return [...formats].sort((a, b) => lastOf(b) - lastOf(a))[0]
}

export interface RecipeInput {
  making: { id: string; title: string; description: string; lastSaid: string | null }[]
  liveId: string | null
  /** Set when the episode was asked for about one project. */
  forcedAnchorId?: string | null
  farPool: FarThing[]
  books: string[]
  past: PastRecipe[]
  /** Things they keep coming back to, with the captures behind each. */
  patterns?: PatternLine[]
}

export function pickRecipe(input: RecipeInput, rand: Rand = Math.random): Recipe {
  const forced = input.forcedAnchorId ? input.making.find(p => p.id === input.forcedAnchorId) : undefined
  const fresh = freshPatterns(input.patterns ?? [], input.past)
  const format = pickFormat(input.past, input.books.length > 0, fresh.length > 0)
  // A pattern episode starts from the pattern: it is about the project the pattern
  // shows up in, so the takeaway lands on something real.
  let pattern: PatternLine | null = null
  if (format === 'pattern') {
    const onForced = forced ? fresh.filter(p => p.project_ids.includes(forced.id)) : []
    const pool = onForced.length ? onForced : forced ? [] : fresh
    pattern = pool.length ? pool[Math.floor(rand() * pool.length) % pool.length] : null
  }
  const fromPattern = pattern ? input.making.filter(p => pattern!.project_ids.includes(p.id)) : []
  const picked = forced ?? (fromPattern.length ? pickAnchor(fromPattern, input.liveId, input.past) : pickAnchor(input.making, input.liveId, input.past))
  const anchor = picked ? input.making.find(p => p.id === picked.id) ?? null : null
  const anchorText = anchor ? `${anchor.title} ${anchor.description}` : ''
  if (format === 'pattern' && !pattern) {
    // Asked about a project the patterns don't touch: fall back to a plain question.
    return pickRecipe({ ...input, patterns: [] }, rand)
  }
  if (format === 'pattern' && pattern) {
    const options = pickFields(anchorText, input.past, rand)
    return {
      anchor_id: anchor?.id ?? null, anchor_title: anchor?.title ?? null, problem: anchor?.lastSaid ?? null,
      far: null, field: options[0] ?? null, fields: options, format,
      pattern: { name: pattern.name, evidence: pattern.evidence.slice(0, 6) },
    }
  }
  if (format === 'book') {
    // The book is both the far thing and the lens: no far field this time.
    const book = input.books[Math.floor(rand() * input.books.length) % input.books.length]
    return {
      anchor_id: anchor?.id ?? null, anchor_title: anchor?.title ?? null, problem: anchor?.lastSaid ?? null,
      far: { kind: 'list', text: book }, field: null, format,
    }
  }
  const options = pickFields(anchorText, input.past, rand)
  return {
    anchor_id: anchor?.id ?? null,
    anchor_title: anchor?.title ?? null,
    problem: anchor?.lastSaid ?? null,
    // No far thing: dropped in on the side, it read as a non sequitur
    // ("think about how recorded voices get dropped into electronic tracks").
    far: null,
    field: options[0] ?? null,
    fields: options,
    format,
  }
}

/** How varied the last episodes were, this one included (newest first). For the trace. */
export function varietyReport(recipes: PastRecipe[]): { line: string; ok: boolean } {
  const last = recipes.slice(0, VARIETY_WINDOW)
  const fields = new Set(last.map(r => r.field ?? (r.format === 'book' ? `book:${r.far?.text ?? ''}` : null)).filter(Boolean))
  const counts = new Map<string, number>()
  for (const r of last) if (r.anchor_title) counts.set(r.anchor_title, (counts.get(r.anchor_title) ?? 0) + 1)
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
  // Only judged once there are enough episodes to judge.
  const ok = last.length < VARIETY_WINDOW || (fields.size >= 6 && (top?.[1] ?? 0) <= ANCHOR_CAP)
  return {
    line: `variety (last ${last.length}): ${fields.size} lenses, top project ${top ? `${top[0]} x${top[1]}` : 'none'}${ok ? '' : ' (too samey)'}`,
    ok,
  }
}
