/**
 * The bank of takes waiting behind the one on Home, and the writes that
 * restock it. Moved out of utilities.ts so the 2-hourly cron job can
 * restock too (spark-servable.ts `bankNeedsTakes` says when).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { bakeMull, NIGHTLY_BUDGET_MS } from './mull-generator.js'
import { servable, bankNeedsTakes } from './spark-servable.js'


/**
 * Insert baked sparks, dropping the diagnostic columns if they aren't
 * there yet: `stake` (20260916_spark_stake.sql) and `subject_id` /
 * `subject_kind` (20260916_spark_subject.sql).
 *
 * The deploy does not run migrations, so between deploy and migration
 * there is a window where naming any of these fails the whole insert —
 * and the whole insert is the run's entire output. Same shape as
 * `embedded_at` in the embedding writers: a diagnostic field is never
 * worth losing the thing it describes. One retry covers all three
 * regardless of which migration is still pending, since a bake should not
 * need to know which one that is.
 */
export async function insertSparks(
  supabase: SupabaseClient,
  rows: Record<string, unknown>[],
  select?: string,
): Promise<{ data: any[] | null; error: { message: string; code?: string } | null }> {
  const run = (payload: Record<string, unknown>[]) => {
    const q = supabase.from('sparks').insert(payload)
    return select ? q.select(select) : q.select('id')
  }
  const first = await run(rows)
  const missing = (e: { message: string; code?: string } | null) =>
    e?.code === '42703' || e?.code === 'PGRST204'
  if (!missing(first.error)) return first as any
  const withSelect = (payload: Record<string, unknown>[], sel: string | undefined) =>
    supabase.from('sparks').insert(payload).select(sel || 'id')
  // Stage -1: only `form` (20261128_spark_form.sql) is likely missing.
  const noForm = rows.map(({ form: _form, ...rest }) => rest)
  const formless = (select ?? '').replace(/,\s*form\b/, '')
  const minus = await withSelect(noForm, formless)
  if (!missing(minus.error)) return minus as any
  rows = noForm
  select = formless
  // Stage 0: only `score` (20261016) is likely missing.
  const noScore = rows.map(({ score: _score, ...rest }) => rest)
  const scoreless = (select ?? '').replace(/,\s*score\b/, '')
  const zero = await withSelect(noScore, scoreless)
  if (!missing(zero.error)) return zero as any
  rows = noScore
  select = scoreless
  // Stage 1: only `sources` (20261003) is likely missing -- keep the rest, so
  // the "next run avoids these rows" guard keeps working.
  const noSources = rows.map(({ sources: _src, ...rest }) => rest)
  const bareSelect = (select ?? '').replace(/,\s*sources\b/, '')
  const second = await withSelect(noSources, bareSelect)
  if (!missing(second.error)) return second as any
  // Stage 2: older still -- no diagnostic columns at all.
  console.warn('[utilities/sparks] no diagnostic columns yet — inserting without them')
  return await withSelect(
    rows.map(({ stake: _stake, subject_id: _sid, subject_kind: _sk, sources: _src, ...rest }) => rest),
    bareSelect,
  ) as any
}

/**
 * Restock the bank. "Ask me something else" serves a banked take first, so
 * every tap spends one; this runs behind it with nobody waiting and the long
 * budget, so the next tap is free too. Does nothing while two or more unseen
 * takes are waiting.
 */
const BANK_TARGET = 4
/** This instance's last bake from an app open, per person. */
export const lastBakeOnOpen = new Map<string, number>()
export async function topUpBank(
  supabase: SupabaseClient, userId: string,
): Promise<{ added: number; waiting: number; reason?: string }> {
  const nowIso = new Date().toISOString()
  const runWaiting = async (withDismissed: boolean) => {
    let q = supabase
      .from('sparks')
      .select('id, expires_at, form, created_at')
      .eq('user_id', userId)
      .eq('type', 'mull')
      .is('answered_at', null)
      .is('shown_at', null)
      .gt('expires_at', nowIso)
    if (withDismissed) q = q.is('dismissed_at', null)
    return q
  }
  let { data: waitingRows, error: waitingErr } = await runWaiting(true)
  if (waitingErr?.code === '42703') {
    ;({ data: waitingRows } = await runWaiting(false))
  }
  // Only takes that could still be shown count: a bank of stepped-over old
  // ones (spark-servable.ts) had stopped every top-up since 6 Dec.
  const waiting = (waitingRows ?? []).filter((r: { form?: string | null; created_at?: string | null }) => servable(r)).length
  if (waiting >= BANK_TARGET) return { added: 0, waiting }

  const trace: string[] = []
  // The picture, built here if it can't be stored yet (portrait.ts).
  const { buildPortrait } = await import('./portrait.js')
  const portrait = await buildPortrait(supabase, userId, { trace })
  const baked = await bakeMull(supabase, userId, undefined, trace, false, NIGHTLY_BUDGET_MS, false, portrait)
  if (baked.length === 0) return { added: 0, waiting, reason: 'nothing else to ask' }

  // Behind whatever is already banked, so they come out in the order made.
  const latest = Math.max(Date.now(), ...(waitingRows ?? []).map((r: any) => new Date(r.expires_at).getTime()))
  const { error } = await insertSparks(
    supabase,
    baked.map((spark, i) => ({
      user_id: userId,
      type: spark.type,
      project_id: spark.project_id,
      text: spark.text,
      expires_at: new Date(latest + (i + 1) * 60_000).toISOString(),
      stake: spark.stake ?? null,
      subject_id: spark.subject_id ?? null,
      subject_kind: spark.subject_kind ?? null,
      sources: spark.sources ?? null,
      score: spark.score ?? null,
      form: spark.form ?? null,
      shown_at: null,
    })),
    'id',
  )
  if (error) {
    console.error('[utilities/sparks] top-up insert failed:', error)
    return { added: 0, waiting, reason: error.message }
  }
  return { added: baked.length, waiting }
}

/**
 * The 2-hourly cron's restock. GitHub fired the 08:00 bake once between
 * 8 and 11 Dec 2026, and the bake-on-open only helps the open after next,
 * so the takes ran down to one 24% take. This bakes, with nobody waiting,
 * for anyone whose bank is dry (`bankNeedsTakes`: fewer than two showable
 * takes unseen and nothing baked in 20 hours). Errors are reported per
 * person, never thrown.
 */
export async function restockDryBanks(
  supabase: SupabaseClient,
  now = Date.now(),
): Promise<{ checked: number; baked: { user: string; added: number; reason?: string }[]; error?: string }> {
  const since = new Date(now - 60 * 86_400_000).toISOString()
  const { data: recent, error } = await supabase
    .from('sparks')
    .select('user_id, created_at')
    .eq('type', 'mull')
    .gt('created_at', since)
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) return { checked: 0, baked: [], error: error.message }

  // Newest take per person, in the order they were made.
  const newest = new Map<string, number>()
  for (const r of (recent ?? []) as { user_id: string; created_at: string }[]) {
    if (!newest.has(r.user_id)) newest.set(r.user_id, Date.parse(r.created_at))
  }

  const baked: { user: string; added: number; reason?: string }[] = []
  for (const [userId, lastMade] of [...newest].slice(0, 3)) {
    const nowIso = new Date(now).toISOString()
    let q = await supabase
      .from('sparks')
      .select('form, created_at, shown_at')
      .eq('user_id', userId).eq('type', 'mull')
      .is('answered_at', null).is('dismissed_at', null)
      .gt('expires_at', nowIso)
    if (q.error?.code === '42703') {
      q = await supabase
        .from('sparks')
        .select('created_at, shown_at')
        .eq('user_id', userId).eq('type', 'mull')
        .is('answered_at', null)
        .gt('expires_at', nowIso) as typeof q
    }
    if (q.error) { baked.push({ user: userId.slice(0, 8), added: 0, reason: q.error.message }); continue }
    const last = Math.max(lastMade, lastBakeOnOpen.get(userId) ?? 0)
    if (!bankNeedsTakes(q.data ?? [], last, now)) continue
    lastBakeOnOpen.set(userId, now)
    try {
      const r = await topUpBank(supabase, userId)
      baked.push({ user: userId.slice(0, 8), added: r.added, reason: r.reason })
    } catch (e) {
      baked.push({ user: userId.slice(0, 8), added: 0, reason: e instanceof Error ? e.message : String(e) })
    }
  }
  return { checked: newest.size, baked }
}
