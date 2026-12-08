/**
 * Tonight's moves: start moves for the projects most likely to be opened
 * (next-move-store.ts), then finish moves for the top quick jobs
 * (finish-moves.ts), in that order so a finish move wins on the same night.
 *
 * Two callers. Vercel's 21:30 `job=daily`, which only authenticates with
 * CRON_SECRET and has returned 401 every night it was unset (Dec 2026), and
 * the GitHub-dispatched 2-hourly `job=voice-reminder`, on every firing.
 * It used to wait for the 22:00 UTC firing, but GitHub drops most scheduled
 * runs and delays the rest by hours (7 Dec: 4 runs of ~16, the 08:00 one at
 * 21:09), so that firing almost never came and the moves never ran. Both
 * passes only write what's missing or stale, so an extra firing costs a
 * couple of reads.
 */

import type { SupabaseClient } from '@supabase/supabase-js'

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
