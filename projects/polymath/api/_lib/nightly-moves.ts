/**
 * Tonight's moves: start moves for the projects most likely to be opened
 * (next-move-store.ts), then finish moves for the top quick jobs
 * (finish-moves.ts), in that order so a finish move wins on the same night.
 *
 * Two callers. Vercel's 21:30 `job=daily`, which only authenticates with
 * CRON_SECRET and has returned 401 every night it was unset (Dec 2026), and
 * the GitHub-dispatched 2-hourly `job=voice-reminder`, which runs it once a
 * night in `isMovesHour`. Both passes only write what's missing or stale,
 * so a night where both callers run costs nothing extra.
 */

import type { SupabaseClient } from '@supabase/supabase-js'

/** The 22:00 UTC firing of the 2-hourly job (GitHub may run it late). Pure. */
export function isMovesHour(now: Date): boolean {
  const h = now.getUTCHours()
  return h === 22 || h === 23
}

export async function runNightlyMoves(
  supabase: SupabaseClient,
  userId: string,
): Promise<Record<string, unknown>> {
  try {
    const { ensureMovesForUser } = await import('./next-move-store.js')
    const moves = await ensureMovesForUser(supabase, userId)
    const { ensureFinishMoves } = await import('./finish-moves.js')
    const finishes = await ensureFinishMoves(supabase, userId)
    console.log(`[nightly-moves] ${moves.written}/${moves.considered} start, ${finishes.written}/${finishes.considered} finish`)
    return { success: true, next_moves: moves, finish_moves: finishes }
  } catch (error) {
    console.error('[nightly-moves] failed:', error)
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
  }
}
