/**
 * Which next moves are shown. Pure.
 *
 * Only a move the person's own words started: an Update, a fork answered,
 * "too big" / "wrong thing", a move typed in. A move the app wrote alone
 * ('start' overnight or on open, 'finish', 'fallback', an unanswered fork)
 * is never shown (owner, 8 Dec 2026): the good ones said what they already
 * knew ("Take photo No 5"), the bad ones were noise to correct.
 */

export const OWN_MOVE_FROM = ['closeout', 'reshape', 'answer', 'user'] as const

export function isOwnMove(from: string | null | undefined): boolean {
  return (OWN_MOVE_FROM as readonly string[]).includes(from ?? '')
}

/**
 * Before 10 Dec 2026 12:12 UTC an Update's move came from the general writer,
 * which always wrote something: "I've done mix eight… no rush on nine" left
 * "Practice the next transition from your mix 8 outline", shown as theirs.
 * Moves written since are lifted from what they said (move-from-said.ts).
 * Older 'reshape' moves stay only if they share a real word with their last
 * Update words; the database is never rewritten, so this is checked on read.
 */
export const SAID_MOVE_SINCE = '2026-12-10T12:12:19Z'

// Same word test as api/_lib/move-from-said.ts (comesFromSaid). Kept in step by hand.
const STOP = new Set(['about', 'after', 'again', 'before', 'could', 'doing', 'going', 'just', 'like', 'make', 'maybe', 'more', 'next', 'some', 'that', 'then', 'there', 'thing', 'this', 'what', 'when', 'will', 'with', 'would', 'your', 'done', 'from'])
const stems = (t: string) => new Set(
  t.toLowerCase().match(/[a-z]{4,}|\d+/g)?.filter(w => !STOP.has(w)).map(w => w.slice(0, 5)) ?? [],
)

export function sharesAWord(move: string, said: string): boolean {
  const heard = stems(said)
  return [...stems(move)].some(s => heard.has(s))
}

export interface StoredMoveLike {
  text: string
  from?: string | null
  written_at?: string | null
}

/** Shown as theirs: an own-words move, and not an old Update guess their words don't back. */
export function showsAsOwn(m: StoredMoveLike, said?: string | null): boolean {
  if (!isOwnMove(m.from)) return false
  const heard = said?.trim()
  if (m.from !== 'reshape' || !heard) return true
  const at = m.written_at ? Date.parse(m.written_at) : NaN
  if (Number.isFinite(at) && at >= Date.parse(SAID_MOVE_SINCE)) return true
  return sharesAWord(m.text, heard)
}
