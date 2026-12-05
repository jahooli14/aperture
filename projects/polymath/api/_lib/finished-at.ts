/**
 * When a project was finished, kept as `metadata.finished_at` (ISO).
 *
 * Why: the autopilot's one number is "things finished per 30 days", and
 * the table has no completed_at. `updated_at` moves on every later touch
 * (a photo added, a label backfilled), so three projects marked done on
 * 28 Nov could only be guessed at. Stamped by the server on the way into
 * `completed`, dropped on the way out (reopened), never overwritten while
 * it stays finished. Server-owned, so a stale client cache can't wipe it.
 * Pure; tested.
 */

export const FINISHED_AT_KEY = 'finished_at'

/**
 * The metadata to write for a status change, or null when nothing changes.
 * `fromStatus` is what the row holds now; `toStatus` what it's becoming.
 */
export function stampFinished(
  metadata: unknown,
  fromStatus: string | null | undefined,
  toStatus: string | null | undefined,
  now = new Date(),
): Record<string, unknown> | null {
  const base = (metadata && typeof metadata === 'object' ? metadata : {}) as Record<string, unknown>
  const has = typeof base[FINISHED_AT_KEY] === 'string'
  if (toStatus === 'completed') {
    if (has && fromStatus === 'completed') return null
    return { ...base, [FINISHED_AT_KEY]: now.toISOString() }
  }
  if (toStatus && toStatus !== 'completed' && has) {
    const { [FINISHED_AT_KEY]: _drop, ...rest } = base
    return rest
  }
  return null
}
