/**
 * What people do with the one thing to carry, fed back into the next one.
 *
 * The old bedtime page learned which kind of prompt led to a breakthrough
 * (prompt_type_scores). That learning now lives here, keyed by the four
 * forms of the daily item (take-form.ts) instead of the four bedtime types:
 *
 *  - a tap of yes or sort of, or "That landed", counts as a hit for its form
 *  - a tap of no counts as shown, no hit
 *  - "Did it show up while you were out?" saved with words is the strongest
 *    signal: a hit, and the words become a note
 *
 * Everything degrades quietly: until 20261128_carry_signals.sql has run, the
 * form key may be refused by the old CHECK and the new spark columns are
 * missing, and each write then just does less. Nothing here may fail a request.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { TAKE_FORMS, readForm, type FormStats, type TakeForm } from './take-form.js'

export type CarrySignal = 'landed' | 'showed_up' | 'yes' | 'sort_of' | 'no'

const HITS: ReadonlySet<CarrySignal> = new Set(['landed', 'showed_up', 'yes', 'sort_of'])

/** True for the signals that count as the item having worked. */
export function isHit(signal: CarrySignal): boolean {
  return HITS.has(signal)
}

/** Reads the stats table back as per-form counts, ignoring any row that isn't a form. */
export function statsFromRows(rows: { prompt_type?: unknown; shown_count?: unknown; breakthrough_count?: unknown }[]): FormStats {
  const out: FormStats = {}
  for (const r of rows) {
    const f = readForm(r.prompt_type)
    if (!f) continue
    out[f] = { shown: Number(r.shown_count) || 0, hits: Number(r.breakthrough_count) || 0 }
  }
  return out
}

export async function loadFormStats(supabase: SupabaseClient, userId: string): Promise<FormStats> {
  try {
    const { data, error } = await supabase
      .from('prompt_type_scores')
      .select('prompt_type, shown_count, breakthrough_count')
      .eq('user_id', userId)
      .in('prompt_type', [...TAKE_FORMS])
    if (error || !data) return {}
    return statsFromRows(data)
  } catch {
    return {}
  }
}

/** One more showing for this form, and one more hit if it worked. */
export async function bumpFormScore(supabase: SupabaseClient, userId: string, form: TakeForm, hit: boolean): Promise<void> {
  try {
    const { data: existing } = await supabase
      .from('prompt_type_scores')
      .select('shown_count, breakthrough_count')
      .eq('user_id', userId)
      .eq('prompt_type', form)
      .maybeSingle()
    const shown = (Number(existing?.shown_count) || 0) + 1
    const hits = (Number(existing?.breakthrough_count) || 0) + (hit ? 1 : 0)
    const { error } = await supabase.from('prompt_type_scores').upsert({
      user_id: userId,
      prompt_type: form,
      shown_count: shown,
      breakthrough_count: hits,
      score: Math.max(0.1, hits / shown),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,prompt_type' })
    if (error) console.warn('[carry-signal] could not keep the form score (run 20261128_carry_signals.sql):', error.message)
  } catch (e) {
    console.warn('[carry-signal] form score failed:', e instanceof Error ? e.message : String(e))
  }
}

/** The form of a spark, if it has one (older ones don't). */
export async function formOfSpark(supabase: SupabaseClient, userId: string, sparkId: string): Promise<TakeForm | undefined> {
  try {
    const { data } = await supabase.from('sparks').select('form').eq('id', sparkId).eq('user_id', userId).maybeSingle()
    return readForm(data?.form)
  } catch {
    return undefined
  }
}

/**
 * A tap on the item: count it for its form. Marks the spark itself too for
 * "landed" and "showed up", so the next draft can be told what worked.
 */
export async function recordCarrySignal(
  supabase: SupabaseClient, userId: string, sparkId: string, signal: CarrySignal,
): Promise<{ ok: boolean }> {
  const form = await formOfSpark(supabase, userId, sparkId)
  if (form) await bumpFormScore(supabase, userId, form, isHit(signal))
  if (signal === 'landed' || signal === 'showed_up') {
    const col = signal === 'landed' ? 'landed_at' : 'showed_up_at'
    const { error } = await supabase.from('sparks').update({ [col]: new Date().toISOString() }).eq('id', sparkId).eq('user_id', userId)
    if (error?.code === '42703') console.warn(`[carry-signal] sparks.${col} missing: run 20261128_carry_signals.sql`)
    else if (error) return { ok: false }
  }
  return { ok: true }
}

/** The lines that go to the draft: items they said landed or showed up. */
export async function loadLandedLines(supabase: SupabaseClient, userId: string): Promise<string[]> {
  try {
    const { data, error } = await supabase
      .from('sparks')
      .select('text, landed_at, showed_up_at')
      .eq('user_id', userId)
      .or('landed_at.not.is.null,showed_up_at.not.is.null')
      .order('shown_at', { ascending: false })
      .limit(6)
    if (error || !data) return []
    return data
      .filter((s: { text?: unknown }) => typeof s.text === 'string')
      .map((s: { text: string; showed_up_at?: string | null }) => `  - ${s.showed_up_at ? '(it showed up while they were out) ' : ''}"${s.text}"`)
  } catch {
    return []
  }
}
