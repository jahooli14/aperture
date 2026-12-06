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
  if (row.form === 'constraint') return false
  if (row.created_at && row.created_at < PLAIN_VOICE_SINCE) return false
  return true
}
