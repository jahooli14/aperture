/**
 * Web Push subscriptions + the daily voice-note reminder schedule.
 *
 * GET  /api/push                 -> { publicKey } (VAPID public key for pushManager.subscribe)
 * POST /api/push                 -> upsert a push subscription for the signed-in user
 * POST /api/push?resource=settings -> upsert voice_reminder_settings (enabled/hour/minute/timezone)
 * GET  /api/push?resource=weekend  -> { available, enabled } (the Saturday nudge, api/_lib/weekend-nudge.ts)
 * POST /api/push?resource=weekend  -> upsert weekend_nudge_settings (enabled/timezone)
 * POST /api/push?resource=slot     -> set or clear a project's "20 minutes a day" push
 *                                     (body: { project_id, enabled, hour, minute, days, timezone }; api/_lib/daily-slot.ts)
 * DELETE /api/push               -> remove a subscription (body: { endpoint })
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getSupabaseClient } from './_lib/supabase.js'
import { getUserId } from './_lib/auth.js'
import { readDailySlot, slotFromBody } from './_lib/daily-slot.js'
import { writeSlot } from './_lib/daily-slot-run.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'GET' && !req.query.resource) {
    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
    if (!publicKey) return res.status(503).json({ error: 'Push is not configured (missing VAPID keys)' })
    return res.status(200).json({ publicKey })
  }

  const userId = await getUserId(req)
  if (!userId) return res.status(401).json({ error: 'Sign in to access your data' })

  const supabase = getSupabaseClient()

  try {
    if (req.query.resource === 'slot' && req.method === 'POST') {
      const projectId = (req.body || {}).project_id
      if (typeof projectId !== 'string' || !projectId) return res.status(400).json({ error: 'project_id is required' })
      const { data: project, error: readErr } = await supabase
        .from('projects').select('metadata').eq('id', projectId).eq('user_id', userId).maybeSingle()
      if (readErr) throw readErr
      if (!project) return res.status(404).json({ error: 'Project not found' })
      const slot = slotFromBody(req.body, readDailySlot(project.metadata))
      if (!slot) return res.status(400).json({ error: 'enabled, hour (0-23) and minute (0-59) are required' })
      if (!(await writeSlot(supabase, userId, projectId, slot))) throw new Error('Could not save the time')
      return res.status(200).json({ daily_slot: slot })
    }

    if (req.query.resource === 'weekend') {
      if (req.method === 'GET') {
        const { data, error } = await supabase
          .from('weekend_nudge_settings').select('enabled').eq('user_id', userId).maybeSingle()
        // Migration not run yet: say so and let the UI hide the toggle.
        if (error) return res.status(200).json({ available: false, enabled: false })
        return res.status(200).json({ available: true, enabled: !!data?.enabled })
      }
      if (req.method === 'POST') {
        const { enabled, timezone } = req.body || {}
        if (typeof enabled !== 'boolean') return res.status(400).json({ error: 'enabled (boolean) is required' })
        const { error } = await supabase
          .from('weekend_nudge_settings')
          .upsert({
            user_id: userId,
            enabled,
            timezone: typeof timezone === 'string' && timezone ? timezone : 'UTC',
            updated_at: new Date().toISOString(),
          }, { onConflict: 'user_id' })
        if (error) throw error
        return res.status(200).json({ success: true })
      }
    }

    if (req.method === 'POST' && req.query.resource === 'settings') {
      const { enabled, hour, minute, timezone } = req.body || {}
      if (typeof enabled !== 'boolean' || typeof hour !== 'number' || typeof minute !== 'number') {
        return res.status(400).json({ error: 'enabled (boolean), hour and minute (numbers) are required' })
      }

      const { error } = await supabase
        .from('voice_reminder_settings')
        .upsert({
          user_id: userId,
          enabled,
          hour,
          minute,
          timezone: typeof timezone === 'string' && timezone ? timezone : 'UTC',
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id' })

      if (error) throw error
      return res.status(200).json({ success: true })
    }

    if (req.method === 'POST') {
      const { endpoint, keys } = req.body || {}
      if (!endpoint || !keys?.p256dh || !keys?.auth) {
        return res.status(400).json({ error: 'endpoint and keys.{p256dh,auth} are required' })
      }

      const { error } = await supabase
        .from('push_subscriptions')
        .upsert({
          user_id: userId,
          endpoint,
          p256dh: keys.p256dh,
          auth: keys.auth,
        }, { onConflict: 'endpoint' })

      if (error) throw error
      return res.status(200).json({ success: true })
    }

    if (req.method === 'DELETE') {
      const { endpoint } = req.body || {}
      if (!endpoint) return res.status(400).json({ error: 'endpoint is required' })

      const { error } = await supabase
        .from('push_subscriptions')
        .delete()
        .eq('user_id', userId)
        .eq('endpoint', endpoint)

      if (error) throw error
      return res.status(200).json({ success: true })
    }

    return res.status(405).json({ error: 'Method not allowed' })
  } catch (error) {
    console.error('[api/push] Error:', error)
    return res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' })
  }
}
