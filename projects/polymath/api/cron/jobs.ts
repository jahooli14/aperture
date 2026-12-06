/**
 * Consolidated Cron Jobs Handler
 *
 * Handles:
 * - Daily job (runs at 21:30 UTC / 9:30pm GMT):
 *   - Process stuck memories
 *   - Weekly synthesis (Mondays only)
 * - Manual triggers for individual jobs
 *
 * Route with ?job= query parameter:
 * - /api/cron/jobs?job=daily (auto-scheduled)
 * - /api/cron/jobs?job=synthesis (manual or weekly)
 * - /api/cron/jobs?job=process_stuck (manual)
 */

import { voiceReminderCopy } from '../_lib/voice-reminder-copy.js'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getSupabaseClient } from '../_lib/supabase.js'
import { getUserId } from '../_lib/auth.js'
import { runSynthesis } from '../_lib/synthesis.js'
import { processMemory } from '../_lib/process-memory.js'
import { maintainEmbeddings } from '../_lib/embeddings-maintenance.js'
import { backfillFragments } from '../_lib/fragments.js'
import { extractCapabilities } from '../_lib/capabilities-extraction.js'
import { identifyRottingProjects } from '../_lib/project-maintenance.js'
import { backfillProjectTags } from '../_lib/project-tags.js'
import { linkItemForUser } from '../_lib/link-item.js'
import { prebakeReadFindIfNeeded } from '../_lib/read-find-routes.js'
import webpush from 'web-push'

// Configure web-push (globally or within the handler if needed per-request)
// VAPID details from environment variables
if (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(
    'mailto:your@email.com', // Replace with your contact email
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  )
} else {
  console.warn('[cron/jobs] Web Push VAPID keys not set. Push notifications will not work.')
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const supabase = getSupabaseClient()
  // Cron jobs run server-side — get all active users and process first one
  // (extend to loop over all users when multi-user is needed)
  const { data: users } = await supabase.from('memories').select('user_id').not('user_id', 'is', null).limit(1)
  const userId = users?.[0]?.user_id || null
  // Verify authorization.
  // Only Vercel's own scheduler is trusted without a secret — it sets the
  // x-vercel-cron header, which Vercel strips from inbound external requests
  // so it can't be forged. Anything else (including a manual POST) must carry
  // the CRON_SECRET bearer. Previously a POST lacking the cron header was
  // treated as an authorized "manual trigger", which let anyone run these
  // expensive jobs / fire user notifications unauthenticated.
  const authHeader = req.headers['authorization']
  const cronSecret = process.env.CRON_SECRET
  const isVercelCron = !!req.headers['x-vercel-cron']
  const isManualTrigger = req.method === 'POST' && !isVercelCron

  // The GitHub Actions dispatcher (.github/workflows/cron.yml) only knows
  // IDEA_ENGINE_SECRET — same token every other cron-triggered resource in
  // this app (api/idea-engine.ts, api/projects.ts, api/utilities.ts) accepts.
  // voice-reminder is dispatched hourly from there, so it needs to accept
  // that token too, not just CRON_SECRET (which only Vercel's native cron —
  // job=daily — sends).
  const ideaEngineSecret = process.env.IDEA_ENGINE_SECRET
  const isIdeaEngineAuthed = !!ideaEngineSecret && authHeader === `Bearer ${ideaEngineSecret}`

  // Fail closed: if CRON_SECRET isn't configured, isCronSecretAuthed stays
  // false rather than skipping the check, so an unset secret can't be used
  // to bypass auth entirely.
  const isCronSecretAuthed = !!cronSecret && authHeader === `Bearer ${cronSecret}`
  if (!isVercelCron && !isIdeaEngineAuthed && !isCronSecretAuthed) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  const job = req.query.job as string

  if (!job) {
    return res.status(400).json({ error: 'Missing job parameter. Use ?job=daily, ?job=synthesis, ?job=strengthen, or ?job=process_stuck' })
  }

  console.log(`[cron/jobs] Starting ${job}...`, isManualTrigger ? '(manual trigger)' : '(scheduled cron)')

  const now = new Date()

  try {
    if (job === 'daily') {
      // Daily job: strengthen nodes + process stuck memories
      // On Mondays, also run synthesis
      const isMonday = now.getUTCDay() === 1

      const results: any = {
        success: true,
        job: 'daily',
        timestamp: new Date().toISOString(),
        tasks: {}
      }

      // 1. Process stuck memories (including retrying failed ones, but only
      // up to MAX_PROCESS_ATTEMPTS — see process-memory.ts).
      try {
        const { data: stuckMemories, error: fetchError } = await supabase
          .from('memories')
          .select('id, title, created_at, process_attempts')
          .eq('processed', false)
          .or('process_attempts.is.null,process_attempts.lt.5')
          .lt('created_at', new Date(Date.now() - 5 * 60 * 1000).toISOString())
          .order('created_at', { ascending: true })
          // Oldest first, and each one is a Gemini extract plus an embed, so
          // this is most of the job's time budget. Kept small on purpose:
          // the nine tasks after it never ran when this overran, which is
          // how a 53-note backlog stayed invisible -- task 6 backfills
          // embeddings and would have flagged it.
          .limit(6)

        if (fetchError) throw fetchError

        const processed = []
        const failed = []

        // Leave time for the eight tasks after this one.
        const stuckBudgetMs = 35_000
        const stuckStartedAt = Date.now()

        for (const memory of stuckMemories || []) {
          if (Date.now() - stuckStartedAt > stuckBudgetMs) {
            console.warn('[cron/jobs/daily] stuck-memory budget spent; the rest wait for tomorrow')
            break
          }
          try {
            console.log(`[cron/jobs/daily] Processing stuck memory: ${memory.id} - ${memory.title}`)
            await processMemory(memory.id)
            processed.push(memory.id)
          } catch (error) {
            console.error(`[cron/jobs/daily] Failed to process memory ${memory.id}:`, error)
            failed.push({ id: memory.id, error: error instanceof Error ? error.message : 'Unknown error' })
          }
        }

        results.tasks.process_stuck = {
          success: true,
          found: stuckMemories?.length || 0,
          processed: processed.length,
          failed: failed.length,
          failures: failed
        }
        console.log(`[cron/jobs/daily] Processed ${processed.length}/${stuckMemories?.length || 0} stuck memories`)
      } catch (error) {
        results.tasks.process_stuck = {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error'
        }
        console.error('[cron/jobs/daily] Process stuck failed:', error)
      }

      // 2. Run synthesis on Mondays
      if (isMonday) {
        try {
          const suggestions = await runSynthesis(userId)
          results.tasks.synthesis = {
            success: true,
            suggestions_generated: suggestions?.length || 0
          }
          console.log(`[cron/jobs/daily] Generated ${suggestions?.length || 0} suggestions (Monday synthesis)`)
        } catch (error) {
          results.tasks.synthesis = {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error'
          }
          console.error('[cron/jobs/daily] Synthesis failed:', error)
        }
      }

      // 3b. was "Generate Power Hour Plan (pre-calculation for instant
      // load)" -- a nightly Gemini call per user writing `daily_power_hour`,
      // a table read only by power-hour-cache.ts, which was read only by
      // /api/power-hour, which nothing in the app called any more. The
      // Power Hour overlay it served was replaced by the session contract
      // (SPEC.md). Removed with the rest of that subsystem.

      // 5. Identify Rotting Projects
      try {
        console.log('[cron/jobs/daily] Identifying rotting projects...')
        const rottingProjects = await identifyRottingProjects(userId)
        if (rottingProjects.length > 0) {
          results.tasks.rotting_projects = { success: true, count: rottingProjects.length, projects: rottingProjects.map((p: any) => p.title) }
          console.log(`[cron/jobs/daily] Found ${rottingProjects.length} rotting projects:`, rottingProjects.map((p: any) => p.title))
        } else {
          results.tasks.rotting_projects = { success: true, count: 0 }
        }
      } catch (error) {
        console.error('[cron/jobs/daily] Rotting projects identification failed:', error)
        results.tasks.rotting_projects = {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error'
        }
      }

      // 5b. Label any project that still has none. Idempotent — projects with
      // labels are skipped — so this just catches whatever was created since
      // yesterday and keeps the review rotation's shared-label matching sharp.
      try {
        console.log('[cron/jobs/daily] Labelling untagged projects...')
        const tagResult = await backfillProjectTags(supabase, userId, { limit: 40 })
        results.tasks.project_tags = { success: true, ...tagResult }
        console.log(`[cron/jobs/daily] Tagged ${tagResult.tagged} project(s)`)
      } catch (error) {
        console.error('[cron/jobs/daily] Project tagging failed:', error)
        results.tasks.project_tags = {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error'
        }
      }

      // 5c. Execution rebuild (SPEC.md): seed slots for any project that
      // still has none. Same idempotent shape as the tag backfill above —
      // a project with slots is skipped, so this only catches new ones.
      try {
        console.log('[cron/jobs/daily] Seeding project slots...')
        const { backfillProjectSlots } = await import('../_lib/slot-seed.js')
        const seeded = await backfillProjectSlots(supabase, userId)
        results.tasks.project_slots = { success: true, seeded }
        console.log(`[cron/jobs/daily] Seeded slots for ${seeded} project(s)`)
      } catch (error) {
        console.error('[cron/jobs/daily] Slot seeding failed:', error)
        results.tasks.project_slots = {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error'
        }
      }

      // 6. Maintenance (Embeddings & Capabilities)
      try {
        // Daily: Update embeddings for new/stale items (limit 20)
        console.log('[cron/jobs/daily] Running embedding maintenance...')
        const maintenanceStats = await maintainEmbeddings(userId, 20, false)
        results.tasks.embeddings = { success: true, stats: maintenanceStats }

        // Fragments are only attached at capture time, and only when both
        // the thought and the project already have embeddings — so every
        // thought captured while embedding writes were failing has none.
        // Five of the nine spark generators read nothing but fragments, so
        // an empty table is silence with no explanation. Runs after the
        // embedding pass on purpose: it can only attach what has a vector.
        console.log('[cron/jobs/daily] Backfilling fragments...')
        const fragmentsAttached = await backfillFragments(supabase, userId)
        results.tasks.fragments = { success: true, attached: fragmentsAttached }

        // Weekly (Sunday): Extract capabilities
        if (now.getUTCDay() === 0) {
          console.log('[cron/jobs/daily] Running weekly capability extraction...')
          const newCaps = await extractCapabilities(userId)
          results.tasks.capabilities = { success: true, extracted: newCaps.length }
        }
      } catch (error) {
        console.error('[cron/jobs/daily] Maintenance failed:', error)
        results.tasks.maintenance = {
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error'
        }
      }

      // 9. Tomorrow's first moves (next-move-store.ts). A move is normally
      // written when a session ends; this covers the projects most likely
      // to be opened that have none yet, or whose move has gone a month
      // stale. The morning open should never wait on a model call.
      if (userId) {
        try {
          const { ensureMovesForUser } = await import('../_lib/next-move-store.js')
          const moves = await ensureMovesForUser(supabase, userId)
          results.tasks.next_moves = { success: true, ...moves }
          console.log(`[cron/jobs/daily] Wrote ${moves.written}/${moves.considered} next move(s)`)
          // After the start pass, so a finish move wins on the same night.
          const { ensureFinishMoves } = await import('../_lib/finish-moves.js')
          const finishes = await ensureFinishMoves(supabase, userId)
          results.tasks.finish_moves = { success: true, ...finishes }
          console.log(`[cron/jobs/daily] Wrote ${finishes.written}/${finishes.considered} finish move(s)`)
        } catch (error) {
          console.error('[cron/jobs/daily] Next moves failed:', error)
          results.tasks.next_moves = {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error'
          }
        }

        // 10. Pre-bake today's Walk Episode overnight so it plays immediately on tap.
        try {
          const { makeWalkEpisode } = await import('../_lib/walk-episode.js')
          const walkTrace: string[] = []
          const walk = await makeWalkEpisode(supabase, userId, null, walkTrace)
          results.tasks.walk_episode = {
            success: walk.status === 'ready' || walk.status === 'none' || walk.status === 'making',
            status: walk.status,
            seconds: 'seconds' in walk ? walk.seconds : undefined,
          }
          console.log(`[cron/jobs/daily] Walk episode: ${walk.status}${walkTrace.length ? ` (${walkTrace.slice(-1)[0]})` : ''}`)
        } catch (error) {
          console.error('[cron/jobs/daily] Walk episode pre-bake failed:', error)
          results.tasks.walk_episode = {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error'
          }
        }
      }

      // `resource=evolve` (and this job's own near-identical copy of it)
      // were removed in 2026: same prompt run twice a day against every
      // active project, writing to an evolution_events table nothing in
      // the frontend read. Morphs and composites do this job properly
      // now — see git history / CLAUDE.md for the removed duplicate.

      if (userId) {
        try {
          const baked = await prebakeReadFindIfNeeded(supabase, userId)
          results.tasks.read_find_prebake = { success: true, baked }
        } catch (error) {
          results.tasks.read_find_prebake = { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
        }
      }

      return res.status(200).json(results)

    } else if (job === 'link-all') {
      // Re-link all items using the AI linker
      // Processes items that haven't been linked recently
      // POST /api/cron/jobs?job=link-all to trigger manually
      console.log('[cron/jobs/link-all] Starting full AI re-linking pass...')

      const results: any = {
        success: true,
        job: 'link-all',
        timestamp: new Date().toISOString(),
        processed: 0,
        autoLinked: 0,
        suggestions: 0
      }

      // Fetch all items with embeddings (limit per type to avoid timeouts)
      const [memoriesRes, projectsRes, articlesRes] = await Promise.all([
        supabase.from('memories').select('id, title, body, embedding').eq('user_id', userId).not('embedding', 'is', null).limit(50),
        supabase.from('projects').select('id, title, description, embedding').eq('user_id', userId).not('embedding', 'is', null).limit(30),
        supabase.from('reading_queue').select('id, title, excerpt, embedding').eq('user_id', userId).not('embedding', 'is', null).limit(30)
      ])

      const allItems = [
        ...(memoriesRes.data || []).map(m => ({
          id: m.id, type: 'thought' as const,
          content: [m.title, m.body].filter(Boolean).join('. ').slice(0, 500),
          embedding: m.embedding
        })),
        ...(projectsRes.data || []).map(p => ({
          id: p.id, type: 'project' as const,
          content: [p.title, p.description].filter(Boolean).join('. ').slice(0, 500),
          embedding: p.embedding
        })),
        ...(articlesRes.data || []).map(a => ({
          id: a.id, type: 'article' as const,
          content: [a.title, a.excerpt].filter(Boolean).join('. ').slice(0, 500),
          embedding: a.embedding
        }))
      ]

      console.log(`[cron/jobs/link-all] Processing ${allItems.length} items...`)

      for (const item of allItems) {
        try {
          const data = await linkItemForUser(supabase, userId, {
            itemId: item.id,
            itemType: item.type,
            content: item.content,
            embedding: item.embedding,
          })
          results.processed++
          results.autoLinked += data.autoLinked || 0
          results.suggestions += data.suggestions || 0
        } catch (error) {
          console.error(`[cron/jobs/link-all] Failed to link ${item.type}:${item.id}:`, error)
        }
      }

      console.log(`[cron/jobs/link-all] Done: ${results.processed} processed, ${results.autoLinked} auto-linked, ${results.suggestions} suggested`)
      if (userId) {
        try {
          const baked = await prebakeReadFindIfNeeded(supabase, userId)
          results.tasks.read_find_prebake = { success: true, baked }
        } catch (error) {
          results.tasks.read_find_prebake = { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
        }
      }

      return res.status(200).json(results)

    } else if (job === 'synthesis') {
      // userId already resolved above
      const mode = req.query.mode as string | undefined
      const suggestions = await runSynthesis(userId, mode)

      console.log(`[cron/jobs] Generated ${suggestions?.length || 0} suggestions`)

      return res.status(200).json({
        success: true,
        job: 'synthesis',
        suggestions_generated: suggestions?.length || 0,
        timestamp: new Date().toISOString()
      })

    } else if (job === 'process_stuck' || job === 'process-memories') {
      // Process any memories stuck in processing (including retrying failed ones)
      // process_stuck: >5 min old (backward compat)
      // process-memories: >30 seconds old (runs every 5 min)
      const ageThreshold = job === 'process-memories'
        ? 30 * 1000  // 30 seconds
        : 5 * 60 * 1000  // 5 minutes

      // Cap matches MAX_PROCESS_ATTEMPTS in process-memory.ts. Filtering here
      // keeps the query cheap and stops us even selecting rows that would be
      // skipped downstream.
      const { data: stuckMemories, error: fetchError } = await supabase
        .from('memories')
        .select('id, title, created_at, process_attempts')
        .eq('processed', false)
        .or('process_attempts.is.null,process_attempts.lt.5')
        .lt('created_at', new Date(Date.now() - ageThreshold).toISOString())
        .order('created_at', { ascending: true })
        .limit(10)

      if (fetchError) {
        throw new Error(`Failed to fetch stuck memories: ${fetchError.message}`)
      }

      const processed = []
      const failed = []

      for (const memory of stuckMemories || []) {
        try {
          console.log(`[cron/jobs] Processing memory: ${memory.id} - ${memory.title}`)
          await processMemory(memory.id)
          processed.push(memory.id)
        } catch (error) {
          console.error(`[cron/jobs] Failed to process memory ${memory.id}:`, error)
          failed.push({ id: memory.id, error: error instanceof Error ? error.message : 'Unknown error' })
        }
      }

      return res.status(200).json({
        success: true,
        job,
        found: stuckMemories?.length || 0,
        processed: processed.length,
        failed: failed.length,
        failures: failed,
        timestamp: new Date().toISOString()
      })

    } else if (job === 'voice-reminder') {
      // Daily "record a voice note" push reminder. Runs every 2h (see
      // .github/workflows/cron.yml), so this can't wait for an exact local-hour
      // match — half of all (timezone, hour) combos would never line up with an
      // even UTC hour and would never fire. Instead it fires once local time has
      // reached the target hour, gated by last_sent_date so it still only sends
      // once per day. Skips anyone who's already captured a memory today or
      // already got today's reminder.
      console.log('[cron/jobs/voice-reminder] Checking voice reminder schedules...')

      const results: any = {
        success: true,
        job: 'voice-reminder',
        timestamp: new Date().toISOString(),
        sent: 0,
        skipped_already_captured: 0,
        skipped_hour_mismatch: 0,
        tasks: {},
      }

      if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
        results.success = false
        results.error = 'VAPID keys not configured'
        if (userId) {
        try {
          const baked = await prebakeReadFindIfNeeded(supabase, userId)
          results.tasks.read_find_prebake = { success: true, baked }
        } catch (error) {
          results.tasks.read_find_prebake = { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
        }
      }

      return res.status(200).json(results)
      }

      // The Saturday "here's one that's been waiting" push rides on this
      // job's 2-hourly schedule (api/_lib/weekend-nudge.ts). Its own
      // failure is reported, never allowed to stop the voice reminder.
      try {
        const { runWeekendNudges } = await import('../_lib/weekend-nudge.js')
        results.weekend_nudge = await runWeekendNudges(supabase, (sub, payload) =>
          webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload).then(() => undefined))
      } catch (e) {
        results.weekend_nudge = { error: e instanceof Error ? e.message : String(e) }
      }

      // "20 minutes on X" (api/_lib/daily-slot.ts), same rules: reported,
      // never allowed to stop the voice reminder.
      try {
        const { runDailySlots } = await import('../_lib/daily-slot-run.js')
        results.daily_slot = await runDailySlots(supabase, (sub, payload) =>
          webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload).then(() => undefined))
      } catch (e) {
        results.daily_slot = { error: e instanceof Error ? e.message : String(e) }
      }

      const { data: schedules, error: schedulesError } = await supabase
        .from('voice_reminder_settings')
        .select('user_id, hour, minute, timezone, last_sent_date')
        .eq('enabled', true)

      if (schedulesError) throw schedulesError

      for (const schedule of schedules || []) {
        let tz = schedule.timezone || 'UTC'
        let localHour: number
        let localDate: string
        try {
          localHour = getUserLocalHour(now, tz)
          localDate = getUserLocalDate(now, tz)
        } catch {
          tz = 'UTC'
          localHour = getUserLocalHour(now, tz)
          localDate = getUserLocalDate(now, tz)
        }
        if (localHour < schedule.hour) {
          results.skipped_hour_mismatch++
          continue
        }

        if (schedule.last_sent_date === localDate) continue // already sent today

        // Approximate start of user's local day by subtracting localHour hours from current hour
        const dayStart = new Date(now.getTime() - localHour * 3600_000)
        dayStart.setUTCMinutes(0, 0, 0)
        const { data: todaysMemories, error: memError } = await supabase
          .from('memories')
          .select('id')
          .eq('user_id', schedule.user_id)
          .gte('created_at', dayStart.toISOString())
          .limit(1)

        if (memError) {
          console.error(`[cron/jobs/voice-reminder] Failed to check memories for ${schedule.user_id}:`, memError)
          continue
        }

        if (todaysMemories && todaysMemories.length > 0) {
          results.skipped_already_captured++
          // Mark as sent for today so we don't re-check every hour once
          // they've already captured something.
          await supabase.from('voice_reminder_settings').update({ last_sent_date: localDate }).eq('user_id', schedule.user_id)
          continue
        }

        const { data: subscriptions, error: subError } = await supabase
          .from('push_subscriptions')
          .select('*')
          .eq('user_id', schedule.user_id)

        if (subError) {
          console.error(`[cron/jobs/voice-reminder] Failed to fetch subscriptions for ${schedule.user_id}:`, subError)
          continue
        }

        if (!subscriptions || subscriptions.length === 0) continue

        // Offer something tied to what they're already carrying: the take
        // they haven't answered, else the live project. A failed lookup just
        // means the plain wording.
        const { data: openTake } = await supabase
          .from('sparks')
          .select('text')
          .eq('user_id', schedule.user_id)
          .not('shown_at', 'is', null)
          .is('answered_at', null)
          .is('dismissed_at', null)
          .gt('expires_at', now.toISOString())
          .order('shown_at', { ascending: false })
          .limit(1)
        const { data: liveProject } = await supabase
          .from('projects')
          .select('title')
          .eq('user_id', schedule.user_id)
          .eq('state', 'live')
          .limit(1)
        const copy = voiceReminderCopy({ take: openTake?.[0]?.text ?? null, project: liveProject?.[0]?.title ?? null })

        let anySent = false
        for (const sub of subscriptions) {
          try {
            await webpush.sendNotification({
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            }, JSON.stringify({
              title: copy.title,
              body: copy.body,
              url: '/',
            }))
            anySent = true
            results.sent++
          } catch (pushError: any) {
            console.error(`[cron/jobs/voice-reminder] Push failed for ${schedule.user_id}:`, pushError)
            if (pushError.statusCode === 410 || pushError.statusCode === 404) {
              await supabase.from('push_subscriptions').delete().eq('id', sub.id)
            }
          }
        }

        if (anySent) {
          await supabase.from('voice_reminder_settings').update({ last_sent_date: localDate }).eq('user_id', schedule.user_id)
        }
      }

      if (userId) {
        try {
          const baked = await prebakeReadFindIfNeeded(supabase, userId)
          results.tasks.read_find_prebake = { success: true, baked }
        } catch (error) {
          results.tasks.read_find_prebake = { success: false, error: error instanceof Error ? error.message : 'Unknown error' }
        }
      }

      return res.status(200).json(results)

    } else {
      return res.status(400).json({ error: `Unknown job: ${job}. Use ?job=daily, ?job=link-all, ?job=synthesis, ?job=process_stuck, ?job=process-memories, or ?job=voice-reminder` })
    }

  } catch (error) {
    console.error(`[cron/jobs] Error in ${job}:`, error)
    return res.status(500).json({
      success: false,
      job,
      error: error instanceof Error ? error.message : 'Unknown error',
      timestamp: new Date().toISOString()
    })
  }
}

function getUserLocalDate(date: Date, timezone: string): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  return formatter.format(date)
}

// Helper for voice-reminder job: current hour (0-23) in the user's timezone.
function getUserLocalHour(date: Date, timezone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: 'numeric',
    hour12: false,
  })
  // en-US with hour12: false can format midnight as "24" instead of "0".
  return Number(formatter.format(date)) % 24
}

// Vercel cron configuration (in vercel.json):
/*
{
  "crons": [
    {
      "path": "/api/cron/jobs?job=daily",
      "schedule": "30 21 * * *"
    }
  ]
}
Note: Hobby accounts limited to 1 cron/day. Daily job runs at 21:30 UTC (9:30pm GMT / 8:30pm BST):
- Stuck memory processing (every day)
- Synthesis (Mondays only)
*/
