/**
 * Retry notes that never finished processing (no title, no triage, no
 * fragment, so no project sees them).
 *
 * This used to run only inside Vercel's nightly `job=daily`, which has
 * returned 401 every night (CRON_SECRET unset), so seven notes sat
 * unprocessed from September to December, two of them about the live book.
 * It now also rides the GitHub-dispatched `job=voice-reminder`, whose token
 * works. Small and time-boxed so it never crowds out the push it rides on.
 *
 * GitHub fires that job erratically (no run from 00:30 to 08:00 on 9 Dec),
 * so opening the app heals too: Home's `today` call hands one or two of the
 * owner's stuck notes to `waitUntil` (`healStuckOnOpen`), throttled per warm
 * instance. A note no longer waits on any scheduler.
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
  /** Only this person's notes (the open-the-app path). */
  userId?: string
}

export async function processStuckMemories(supabase: SupabaseClient, opts: StuckOptions): Promise<StuckRun> {
  const now = opts.now ?? Date.now
  const minAgeMs = opts.minAgeMs ?? 5 * 60 * 1000
  let query = supabase
    .from('memories')
    .select('id, title, created_at, process_attempts')
    .eq('processed', false)
  if (opts.userId) query = query.eq('user_id', opts.userId)
  const { data, error } = await query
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

/** Opening the app heals at most this often per warm instance. */
export const HEAL_EVERY_MS = 10 * 60 * 1000

const lastHealByUser = new Map<string, number>()

/** Pure: has enough time passed since this person's last heal? */
export function shouldHeal(lastAt: number | undefined, now: number): boolean {
  return lastAt === undefined || now - lastAt >= HEAL_EVERY_MS
}

/**
 * Retry up to two of this person's stuck notes, in the background of an app
 * open. Returns null when throttled. Never throws.
 */
export async function healStuckOnOpen(
  supabase: SupabaseClient,
  userId: string,
  opts: Pick<StuckOptions, 'process' | 'now'> = {},
): Promise<StuckRun | null> {
  const now = (opts.now ?? Date.now)()
  if (!shouldHeal(lastHealByUser.get(userId), now)) return null
  lastHealByUser.set(userId, now)
  try {
    return await processStuckMemories(supabase, { limit: 2, budgetMs: 40_000, userId, ...opts })
  } catch (e) {
    console.warn('[stuck-memories] heal on open failed:', e)
    return null
  }
}
