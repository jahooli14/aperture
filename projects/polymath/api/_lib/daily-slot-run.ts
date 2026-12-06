/**
 * Sends the "20 minutes on X" pushes (daily-slot.ts). Rides the 2-hourly
 * voice-reminder job; its failures are reported, never thrown, so the
 * voice reminder still goes.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { readDailySlot, slotDue, slotMessage, type DailySlot } from './daily-slot.js'

type SendPush = (sub: { endpoint: string; p256dh: string; auth: string }, payload: string) => Promise<void>

/** Re-reads the row before writing: the PATCH route replaces metadata
 *  wholesale, so never write back a copy read minutes ago. */
export async function writeSlot(
  supabase: SupabaseClient,
  userId: string,
  projectId: string,
  slot: DailySlot | null,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('projects').select('metadata').eq('id', projectId).eq('user_id', userId).maybeSingle()
  if (error || !data) return false
  const metadata = { ...((data.metadata as Record<string, unknown>) ?? {}) }
  if (slot) metadata.daily_slot = slot
  else delete metadata.daily_slot
  const { error: upErr } = await supabase
    .from('projects').update({ metadata }).eq('id', projectId).eq('user_id', userId)
  return !upErr
}

export async function runDailySlots(
  supabase: SupabaseClient,
  sendPush: SendPush,
  now = new Date(),
): Promise<{ sent: number; due: number; error?: string }> {
  const { data: projects, error } = await supabase
    .from('projects')
    .select('id, user_id, title, status, metadata')
    .not('metadata->daily_slot', 'is', null)
  if (error) return { sent: 0, due: 0, error: error.message }

  let sent = 0
  let due = 0
  for (const p of projects ?? []) {
    // A finished or shelved project stops asking. The slot stays, so
    // bringing it back brings the mornings back.
    if (p.status !== 'active') continue
    const slot = readDailySlot(p.metadata)
    if (!slot) continue
    const when = slotDue(slot, now)
    if (!when.due) continue
    due++

    const { data: subs, error: subErr } = await supabase
      .from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', p.user_id)
    if (subErr) {
      console.error('[daily-slot] subscriptions failed:', subErr.message)
      continue
    }
    const payload = JSON.stringify({ ...slotMessage(p.title, p.metadata, now), url: `/projects/${p.id}` })
    for (const sub of subs ?? []) {
      try {
        await sendPush(sub, payload)
        sent++
      } catch (e: any) {
        console.error('[daily-slot] push failed:', e?.message ?? e)
        if (e?.statusCode === 410 || e?.statusCode === 404) {
          await supabase.from('push_subscriptions').delete().eq('id', sub.id)
        }
      }
    }
    // Stamped whether or not a push landed, so notifications-off isn't a
    // retry every two hours.
    await writeSlot(supabase, p.user_id, p.id, { ...slot, last_sent_date: when.today })
  }
  return { sent, due }
}
