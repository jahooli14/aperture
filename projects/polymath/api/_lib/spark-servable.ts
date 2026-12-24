/**
 * Which waiting takes may still be shown. Pure; tested.
 *
 * Two kinds are stepped over rather than shown:
 * - a retired "try this" (form `constraint`, Dec 2026: 0 of 11 answered,
 *   the owner called it forced), still sitting in the bank;
 * - anything written before the take prompts were told to say it plainly
 *   (owner, 6 Dec 2026: "the most clever thing is to be able to say things
 *   plainly"). Those were drafted to impress ("A man spends years
 *   researching the softest soles... If his final step puts him to
 *   sleep..."), and a bank of them would keep showing for days.
 */

export const PLAIN_VOICE_SINCE = '2026-12-06T10:30:00Z'

export function servable(row: { form?: string | null; created_at?: string | null }): boolean {
  if (row.form === 'constraint' || row.form === 'idea') return false
  if (row.created_at && row.created_at < PLAIN_VOICE_SINCE) return false
  return true
}

/**
 * Whether the nightly bake should leave things alone. Only a take they have
 * actually seen, and that could still be shown, is "standing". Measured
 * 10 Dec 2026: seven stepped-over takes (old "try this" and pre-plain ones,
 * never shown, banked to 16 Dec) counted as standing, so nothing new would
 * bake for a week while Home ran down to one weak take. An unshown banked
 * take doesn't need protecting: a fresh bake only adds to the bank.
 */
export function holdsTheBake(rows: { form?: string | null; created_at?: string | null; shown_at?: string | null }[]): boolean {
  return rows.some(r => !!r.shown_at && servable(r))
}

type Waiting = { form?: string | null; created_at?: string | null; shown_at?: string | null; score?: number | null; expires_at?: string | null }

/**
 * Which waiting take Home shows. One they've already seen stays until it
 * goes (soonest to expire first). Otherwise the best unseen one by the
 * judge's score, not the oldest: a fresh bake's lead was sorting behind a
 * week-old 24% take only because the old one expired sooner.
 */
export function pickToday<T extends Waiting>(rows: T[]): T | null {
  const ok = rows.filter(r => servable(r))
  const byExpiry = (a: T, b: T) => (a.expires_at ?? '').localeCompare(b.expires_at ?? '')
  const seen = ok.filter(r => !!r.shown_at).sort(byExpiry)
  if (seen.length) return seen[0]
  const unseen = ok.slice().sort((a, b) => ((b.score ?? -1) - (a.score ?? -1)) || byExpiry(a, b))
  return unseen[0] ?? null
}

/** Takes Home should have ready behind the one showing. */
export const BANK_LOW = 2
/** At most one bake from opening the app in this long. */
export const BAKE_ON_OPEN_EVERY_MS = 20 * 3600_000

/**
 * Whether opening the app should bake more takes in the background.
 * Measured 11 Dec 2026: the bake only ran when GitHub fired its 08:00 slot,
 * which it did once in four days (7 Dec), so the bank ran down to one 24%
 * take with nothing behind it. Due when fewer than `BANK_LOW` showable
 * takes are waiting unseen and nothing was baked in the last 20 hours.
 * `lastBakedAt` is the newest take written, or this instance's last try.
 */
export function bankNeedsTakes(
  rows: { form?: string | null; created_at?: string | null; shown_at?: string | null }[],
  lastBakedAt: number | null,
  now: number,
): boolean {
  if (lastBakedAt !== null && now - lastBakedAt < BAKE_ON_OPEN_EVERY_MS) return false
  return rows.filter(r => !r.shown_at && servable(r)).length < BANK_LOW
}
