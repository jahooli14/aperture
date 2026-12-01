/**
 * Cron Job: Send Daily Photo Reminders
 *
 * This endpoint is called by Vercel Cron at 3pm UTC daily (configured in vercel.json)
 * It sends push notifications to users who:
 * 1. Have reminders enabled
 * 2. Have a valid push subscription
 * 3. Haven't uploaded a photo today
 *
 * Schedule: 0 15 * * * (3pm UTC - good for UK afternoon reminders)
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'
import type { Database } from '../../src/types/database.js'

// Initialize Supabase with service role key for admin operations
const supabaseUrl = process.env.VITE_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const supabase = createClient<Database>(supabaseUrl, supabaseServiceKey)

// VAPID keys for web push
const vapidPublicKey = process.env.VITE_VAPID_PUBLIC_KEY!
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY!
const vapidEmail = process.env.VAPID_EMAIL || 'mailto:notifications@pupils.app'

// Configure web push
if (vapidPublicKey && vapidPrivateKey) {
  webpush.setVapidDetails(vapidEmail, vapidPublicKey, vapidPrivateKey)
}

// Logger for production
const logger = {
  info: (msg: string, data?: Record<string, unknown>) => {
    console.log(JSON.stringify({ level: 'INFO', message: msg, ...data, timestamp: new Date().toISOString() }))
  },
  error: (msg: string, data?: Record<string, unknown>) => {
    console.error(JSON.stringify({ level: 'ERROR', message: msg, ...data, timestamp: new Date().toISOString() }))
  },
  warn: (msg: string, data?: Record<string, unknown>) => {
    console.warn(JSON.stringify({ level: 'WARN', message: msg, ...data, timestamp: new Date().toISOString() }))
  }
}

// Get local date (YYYY-MM-DD) for a user's IANA timezone, falling back safely to UTC
function getLocalDateForTimezone(timeZone: string | null | undefined, now: Date = new Date()): string {
  const tz = timeZone && timeZone.trim() ? timeZone.trim() : 'UTC'
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(now)
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(now)
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // Verify this is a cron request (Vercel adds this header) — fail closed if CRON_SECRET is unset
  const authHeader = req.headers['authorization']
  const cronSecret = process.env.CRON_SECRET

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    logger.warn('Unauthorized cron request attempted', { hasCronSecret: Boolean(cronSecret) })
    return res.status(401).json({ error: 'Unauthorized' })
  }

  logger.info('Starting daily reminder cron job')

  try {
    const now = new Date()
    const utcToday = getLocalDateForTimezone('UTC', now)

    // 1. Get all users who have push notifications enabled and have a valid subscription
    // NOTE: We now use push_enabled (not reminders_enabled) for push notifications
    // reminders_enabled is only for email reminders
    type ReminderUser = Pick<
      Database['public']['Tables']['user_settings']['Row'],
      'user_id' | 'push_subscription' | 'reminder_time' | 'timezone'
    >
    const { data: usersWithReminders, error: fetchError } = await supabase
      .from('user_settings')
      .select('user_id, push_subscription, reminder_time, timezone')
      .eq('push_enabled', true)
      .not('push_subscription', 'is', null) as { data: ReminderUser[] | null; error: { message: string } | null }

    if (fetchError) {
      logger.error('Failed to fetch users with reminders', { error: fetchError.message })
      return res.status(500).json({ error: 'Failed to fetch users' })
    }

    if (!usersWithReminders || usersWithReminders.length === 0) {
      logger.info('No users with push notifications enabled')
      return res.status(200).json({ message: 'No users to notify', sent: 0 })
    }

    logger.info('Found users with push notifications enabled', { count: usersWithReminders.length })

    // Compute each user's local "today" date based on their configured timezone
    const userLocalDates = new Map<string, string>()
    const uniqueLocalDates = new Set<string>()
    for (const user of usersWithReminders) {
      const localDate = getLocalDateForTimezone(user.timezone, now)
      userLocalDates.set(user.user_id, localDate)
      uniqueLocalDates.add(localDate)
    }

    // 2. Load shared album relationships (bidirectional) so partners aren't reminded if the other already uploaded
    type UserShare = Pick<Database['public']['Tables']['user_shares']['Row'], 'owner_user_id' | 'shared_user_id'>
    const { data: shares, error: sharesError } = await supabase
      .from('user_shares')
      .select('owner_user_id, shared_user_id') as { data: UserShare[] | null; error: { message: string } | null }

    if (sharesError) {
      logger.error('Failed to fetch user shares', { error: sharesError.message })
      return res.status(500).json({ error: 'Failed to fetch user shares' })
    }

    const partnersByUser = new Map<string, Set<string>>()
    for (const share of shares || []) {
      if (!partnersByUser.has(share.owner_user_id)) {
        partnersByUser.set(share.owner_user_id, new Set())
      }
      if (!partnersByUser.has(share.shared_user_id)) {
        partnersByUser.set(share.shared_user_id, new Set())
      }
      partnersByUser.get(share.owner_user_id)!.add(share.shared_user_id)
      partnersByUser.get(share.shared_user_id)!.add(share.owner_user_id)
    }

    // Collect all user IDs whose uploads could satisfy today's photo (each user + their shared partners)
    const relevantUserIds = new Set<string>()
    for (const user of usersWithReminders) {
      relevantUserIds.add(user.user_id)
      const partners = partnersByUser.get(user.user_id)
      if (partners) {
        for (const partnerId of partners) {
          relevantUserIds.add(partnerId)
        }
      }
    }

    // 3. Get all photos uploaded on any relevant local date by relevant users
    type TodayPhoto = Pick<Database['public']['Tables']['photos']['Row'], 'user_id' | 'upload_date'>
    const { data: todaysPhotos, error: photosError } = await supabase
      .from('photos')
      .select('user_id, upload_date')
      .in('upload_date', Array.from(uniqueLocalDates))
      .in('user_id', Array.from(relevantUserIds)) as { data: TodayPhoto[] | null; error: { message: string } | null }

    if (photosError) {
      logger.error('Failed to fetch today\'s photos', { error: photosError.message })
      return res.status(500).json({ error: 'Failed to fetch photos' })
    }

    // Track (user_id, upload_date) pairs that already have a photo
    const uploadedKeys = new Set(
      (todaysPhotos || []).map(photo => `${photo.user_id}:${photo.upload_date}`)
    )

    // 4. Filter to users where neither they nor any shared partner uploaded for their local date
    const usersToNotify = usersWithReminders.filter(user => {
      const localDate = userLocalDates.get(user.user_id)!
      if (uploadedKeys.has(`${user.user_id}:${localDate}`)) {
        return false
      }
      const partners = partnersByUser.get(user.user_id)
      if (partners) {
        for (const partnerId of partners) {
          if (uploadedKeys.has(`${partnerId}:${localDate}`)) {
            return false
          }
        }
      }
      return true
    })

    const usersAlreadyUploadedCount = usersWithReminders.length - usersToNotify.length
    logger.info('Users already covered by own or shared photo today', { count: usersAlreadyUploadedCount })
    logger.info('Users to notify', { count: usersToNotify.length })

    // 5. Send push notifications
    let successCount = 0
    let failureCount = 0
    const expiredSubscriptions: string[] = []

    for (const user of usersToNotify) {
      if (!user.push_subscription) continue

      try {
        const payload = JSON.stringify({
          title: "Don't forget today's photo!",
          body: 'Capture a moment to add to your timeline',
          url: '/'
        })

        await webpush.sendNotification(user.push_subscription as unknown as webpush.PushSubscription, payload)
        successCount++
        logger.info('Push notification sent', { userId: user.user_id })
      } catch (pushError: unknown) {
        const error = pushError as { statusCode?: number; message?: string }
        failureCount++

        // If subscription is expired/invalid (410 or 404), mark for removal
        if (error.statusCode === 410 || error.statusCode === 404) {
          expiredSubscriptions.push(user.user_id)
          logger.warn('Push subscription expired', { userId: user.user_id })
        } else {
          logger.error('Failed to send push notification', {
            userId: user.user_id,
            error: error.message || String(pushError)
          })
        }
      }
    }

    // 6. Clean up expired subscriptions - set push_enabled = false and clear subscription
    if (expiredSubscriptions.length > 0) {
      logger.info('Cleaning up expired subscriptions', { count: expiredSubscriptions.length })

      for (const userId of expiredSubscriptions) {
        await supabase
          .from('user_settings')
          .update({
            push_subscription: null,
            push_enabled: false
          } as never)
          .eq('user_id', userId)
      }
    }

    const result = {
      message: 'Daily push notification reminders processed',
      date: utcToday,
      stats: {
        usersWithPushEnabled: usersWithReminders.length,
        usersAlreadyUploaded: usersAlreadyUploadedCount,
        pushNotificationsSent: successCount,
        pushNotificationsFailed: failureCount,
        expiredSubscriptionsRemoved: expiredSubscriptions.length
      }
    }

    logger.info('Cron job completed', result)
    return res.status(200).json(result)

  } catch (error) {
    logger.error('Unexpected error in cron job', {
      error: error instanceof Error ? error.message : String(error)
    })
    return res.status(500).json({
      error: 'Internal server error',
      details: error instanceof Error ? error.message : String(error)
    })
  }
}
