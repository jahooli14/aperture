/**
 * Which search results to show: the words first, meaning only when it's close.
 *
 * Why (Dec 2026, owner: "search scenic and you get 40 results when the word
 * only appears a few times"). Vector search ran at a 0.3 similarity floor,
 * and on the owner's corpus every row scores above 0.3 for every query (127
 * of 127 for "scenic"). Measured with real query embeddings: a real meaning
 * match scores 0.6-0.7 ("book about sleep" → Vivid dreams book 0.70); the
 * rest sit in a 0.50-0.58 band that is noise ("scenic" → "Quiet moments
 * holding sleeping Oscar" 0.54).
 *
 * So: anything containing what they typed comes first, always. Meaning
 * matches join them only when strong (STRONG). With no word match at all
 * (a description, not a word), the closest meanings show, but only those
 * near the best one (NEAR_TOP) and above the noise band (FLOOR). Pure.
 */

export const STRONG = 0.6
export const FLOOR = 0.5
export const NEAR_TOP = 0.08
export const MAX_MEANING = 10

export interface Hit {
  type: string
  id: string
  score: number
}

/** A meaning match: score is similarity × 100, as the RPC rows are mapped. */
export function narrowResults<T extends Hit>(wordHits: T[], meaningHits: T[]): T[] {
  const key = (h: Hit) => `${h.type}:${h.id}`
  const sim = (h: Hit) => h.score / 100
  const seen = new Set(wordHits.map(key))
  const meaning = [...meaningHits].sort((a, b) => b.score - a.score).filter(h => !seen.has(key(h)))

  // A word hit that's also close in meaning goes first among word hits.
  const closeness = new Map(meaningHits.map(h => [key(h), h.score]))
  const words = [...wordHits].sort((a, b) =>
    (closeness.get(key(b)) ?? 0) - (closeness.get(key(a)) ?? 0) || b.score - a.score)

  if (words.length) {
    return [...words, ...meaning.filter(h => sim(h) >= STRONG).slice(0, MAX_MEANING)]
  }
  const top = meaning.length ? sim(meaning[0]) : 0
  const bar = Math.max(FLOOR, top - NEAR_TOP)
  return meaning.filter(h => sim(h) >= bar).slice(0, MAX_MEANING)
}
