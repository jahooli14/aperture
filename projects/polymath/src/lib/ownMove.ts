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
