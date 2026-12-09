/**
 * The evening door reminder, fired hourly from a GitHub Actions schedule
 * (Relay's one Vercel cron slot is spent on the turn-gone-cold nudge). From
 * 8pm in each writer's own timezone, if it's their turn and today's door is
 * still empty, they get one push. Once a day at most.
 *
 * Only fires for someone who can actually act: whoever's turn it is in a
 * rotation story, or anyone but the last writer in an open one.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getSupabaseClient } from '../_lib/supabase.js'
import { computeStreak, doorReminderDue, localDateKey } from '../_lib/streaks.js'
import { canWrite } from '../_lib/turns.js'
import { notifyUser } from '../_lib/notify.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Not authorised' })
  }

  const supabase = getSupabaseClient()
  const now = new Date()

  try {
    const { data: stories, error } = await supabase
      .from('stories')
      .select('id, title, turn_mode, next_author_id')
      .eq('status', 'active')
    if (error) throw error

    const nudged: string[] = []

    for (const story of stories ?? []) {
      const { data: members } = await supabase
        .from('story_members')
        .select('user_id, turn_order, timezone, last_streak_alert_sent_on')
        .eq('story_id', story.id)
      if (!members || members.length < 2) continue

      const { data: lines } = await supabase
        .from('lines')
        .select('author_id, created_at')
        .eq('story_id', story.id)
        .order('position', { ascending: true })
      if (!lines || lines.length === 0) continue

      const lastAuthorId = lines[lines.length - 1].author_id
      const stamps = lines.map((l) => l.created_at)
      const streak = computeStreak(stamps)

      for (const member of members) {
        if (!member.timezone) continue
        if (!doorReminderDue(stamps, now, member.timezone)) continue

        const today = localDateKey(now, member.timezone)
        if (member.last_streak_alert_sent_on === today) continue

        const eligible = canWrite({
          mode: story.turn_mode,
          members,
          nextAuthorId: story.next_author_id,
          lastAuthorId,
          userId: member.user_id,
        })
        if (!eligible) continue

        const { sent } = await notifyUser(supabase, member.user_id, {
          title: `Your turn — ${story.title}`,
          body:
            streak.current >= 2
              ? `Nothing behind today's door yet. ${streak.current} days running, so add a line before midnight.`
              : "Nothing behind today's door yet. Add a line before midnight.",
          url: `/story/${story.id}`,
          tag: `streak-${story.id}`,
        })

        await supabase
          .from('story_members')
          .update({ last_streak_alert_sent_on: today })
          .eq('story_id', story.id)
          .eq('user_id', member.user_id)

        nudged.push(`${story.title} -> ${member.user_id.slice(0, 8)} (${sent} device${sent === 1 ? '' : 's'})`)
      }
    }

    return res.status(200).json({ nudged })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Door reminder failed'
    console.error('[relay/cron/streak-check]', message, e)
    return res.status(500).json({ error: message })
  }
}
