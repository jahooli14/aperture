/**
 * Retry notes that never finished processing (no title, no triage, no
 * fragment, so no project sees them).
 *
 * This used to run only inside Vercel's nightly `job=daily`, which has
 * returned 401 every night (CRON_SECRET unset), so seven notes sat
 * unprocessed from September to December, two of them about the live book.
 * It now also rides the GitHub-dispatched `job=voice-reminder`, whose token
 * works. Small and time-boxed so it never crowds out the push it rides on.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

/** Matches MAX_PROCESS_ATTEMPTS in process-memory.ts. */
const MAX_ATTEMPTS = 5

export interface StuckRun {
  success: boolean
  found: number
  processed: number
  failed: number
  failures: { id: string; error: string }[]
  error?: string
}

export interface StuckOptions {
  limit: number
  /** Stop starting new notes after this long. */
  budgetMs: number
  /** Only notes older than this, so one still being processed isn't raced. */
  minAgeMs?: number
  process?: (id: string) => Promise<void>
  now?: () => number
}

export async function processStuckMemories(supabase: SupabaseClient, opts: StuckOptions): Promise<StuckRun> {
  const now = opts.now ?? Date.now
  const minAgeMs = opts.minAgeMs ?? 5 * 60 * 1000
  const { data, error } = await supabase
    .from('memories')
    .select('id, title, created_at, process_attempts')
    .eq('processed', false)
    .or(`process_attempts.is.null,process_attempts.lt.${MAX_ATTEMPTS}`)
    .lt('created_at', new Date(now() - minAgeMs).toISOString())
    .order('created_at', { ascending: true })
    .limit(opts.limit)

  if (error) {
    return { success: false, found: 0, processed: 0, failed: 0, failures: [], error: error.message }
  }

  const run = opts.process ?? (async (id: string) => {
    const { processMemory } = await import('./process-memory.js')
    await processMemory(id)
  })

  const rows = (data ?? []) as { id: string }[]
  const startedAt = now()
  let processed = 0
  const failures: { id: string; error: string }[] = []
  for (const row of rows) {
    if (now() - startedAt > opts.budgetMs) break
    try {
      await run(row.id)
      processed++
    } catch (e) {
      failures.push({ id: row.id, error: e instanceof Error ? e.message : String(e) })
    }
  }
  return { success: true, found: rows.length, processed, failed: failures.length, failures }
}
