/**
 * "Pick one to finish instead" on Home's finish card, remembered.
 *
 * Why (Dec 2026, autopilot): the owner turned "Not this one" into a picker
 * so they can choose what to finish. The choice lived in component state, so
 * the next open went back to the app's own pick, and the nightly finish
 * moves and the Saturday push never heard of it. Now the chosen project
 * carries `metadata.finish_pick` (when it was picked, ISO). It leads the
 * card, gets its finish move written overnight, and is the Saturday push's
 * first choice, until it's finished, skipped, swapped, or `PICK_DAYS` pass.
 *
 * Mirrored in src/lib/finishNext.ts (`isFreshPick`). Pure; tested.
 */

export const PICK_DAYS = 21

/** Was this picked to finish within the last `PICK_DAYS`? */
export function isFreshPick(metadata: unknown, now = new Date()): boolean {
  const at = (metadata as { finish_pick?: unknown } | null | undefined)?.finish_pick
  if (typeof at !== 'string') return false
  const t = new Date(at).getTime()
  if (!Number.isFinite(t)) return false
  const age = now.getTime() - t
  return age >= -86_400_000 && age <= PICK_DAYS * 86_400_000
}
