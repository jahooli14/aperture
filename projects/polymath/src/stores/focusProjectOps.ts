/**
 * Which project the home answer card is showing — pure, so both the card
 * and "everything else" can agree on it and it can be tested without a
 * store or a render.
 *
 * It lives in its own module rather than in useProjectStore because that
 * store reaches the API client, which reads Supabase's build-time
 * constants and so can't be imported under vitest at all. Same split, and
 * same reason, as reviewRotationOps.
 */

import { isOngoing, waitingLine } from '../lib/projectStage'
import type { Project } from '../types'

/** A project you could actually sit down to: live enough to work on, and
 *  shaped enough to have a plan. An unshaped capture is neither. */
export const isActiveShaped = (p: { status?: string; metadata?: { is_shaped?: boolean } }) =>
  ['active', 'upcoming'].includes(p.status ?? '') && p.metadata?.is_shaped !== false

const RETIRED_STATUSES = new Set(['completed', 'graveyard', 'archived', 'abandoned'])

const isRetiredOrHarvested = (p: { status?: string; state?: string }) =>
  RETIRED_STATUSES.has(p.status ?? '') || p.state === 'harvested'

/**
 * Local calendar-day key (YYYY-MM-DD) — deliberately NOT
 * `date.toISOString().slice(0, 10)`, which reads the UTC day. A booking
 * is a statement about the user's own "today," and comparing it against
 * the UTC day mismatches for anyone outside UTC: for part of their local
 * day the UTC date has already rolled to tomorrow (positive offsets) or
 * hasn't yet rolled off yesterday (negative offsets), so a session booked
 * for today intermittently reads as booked for the wrong day depending on
 * what time it's checked.
 */
export function localDateKey(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export const byRecency = (a: Project, b: Project) => {
  const aTime = new Date(a.last_active || a.updated_at || 0).getTime()
  const bTime = new Date(b.last_active || b.updated_at || 0).getTime()
  return bTime - aTime
}

/** Active, shaped projects minus one, most-recently-touched first. Keeps
 *  queued projects: something you just worked on is "warm" even if it also
 *  sits in Up Next, and it drops out of the queue row instead. */
export const recentExcluding = (projects: Project[], excludeId?: string | null): Project[] =>
  projects.filter(isActiveShaped).filter(p => p.id !== excludeId).sort(byRecency)

/**
 * The focus chain: an override, then a session booked for today, then a
 * declared-live project, then the star, then whatever was touched last.
 *
 * This exists in one place because two surfaces have to agree on it, and
 * for a while they didn't. The card resolved this whole chain while
 * "everything else" only ever excluded the STAR — so any time the card was
 * showing something else, which is every ▶ tap on a mini card (that sets
 * an override rather than re-starring), the same project appeared twice on
 * the home screen at once.
 *
 * One definition also gets the swap for free: playing a card in the row
 * makes it the focus, so it leaves the row, and whatever was focused
 * before stops being excluded and takes its place.
 */
/**
 * The project the answer box would show if nothing were overriding it.
 *
 * Tapping play on a card in "everything else" points the box at that
 * project, which pushes whatever was there out. That one has to land in
 * the row -- it was, a moment ago, the single most important thing on the
 * screen. Left to sort on recency it can fall past the row's two-card
 * limit and vanish from home altogether, which is how a project gets
 * "lost" without anything having actually happened to it.
 */
export function displacedFocusProjectId(
  projects: Project[],
  overrideProjectId?: string | null,
): string | null {
  if (!overrideProjectId) return null
  const natural = resolveFocusProjectId(projects, null)
  return natural && natural !== overrideProjectId ? natural : null
}

export function resolveFocusProjectId(
  projects: Project[],
  overrideProjectId?: string | null,
): string | null {
  // Explicit play-tap override wins even for dormant or unshaped projects
  // (e.g. an "Up next" card), as long as the project isn't retired/harvested.
  const override = overrideProjectId
    ? projects.find(p => p.id === overrideProjectId && !isRetiredOrHarvested(p))
    : undefined
  if (override) return override.id

  const eligible = projects.filter(isActiveShaped)

  // A session booked for today is the most explicit statement of intent
  // there is about what today is for, so it outranks the star.
  const today = localDateKey()
  const booked = eligible.find(
    p => p.booked_session_at && localDateKey(new Date(p.booked_session_at)) === today && p.state !== 'harvested',
  )
  if (booked) return booked.id

  const live = eligible.find(p => p.state === 'live')
  if (live) return live.id

  const priority = eligible.find(p => p.is_priority)
  if (priority) return priority.id

  // Nothing starred, booked or live: whatever was touched last. Nothing to
  // exclude here — a star would have returned above, and excluding the
  // focus itself would be circular.
  return recentExcluding(projects)[0]?.id ?? null
}

/**
 * The "everything else" row, in the order it actually renders: still-warm
 * projects first, with a displaced focus pinned to the front.
 *
 * Pulled out because the queue half has to exclude exactly what this half
 * SHOWS. It used to recompute its own version without the displacement
 * step, so the two disagreed the moment a play tap displaced a project:
 * one pinned to Up Next got pinned to the front of the warm row AND
 * passed the queue's filter, and the same project sat on the home screen
 * twice, once as "2d ago" and once as "#1 in queue".
 */
export function warmRow(
  projects: Project[],
  focusId: string | null,
  overrideProjectId: string | null,
  limit: number,
): Project[] {
  // Keep blocked ("waiting on ...") projects off Today's strip so they don't nag.
  const rest = recentExcluding(projects, focusId).filter(p => !waitingLine(p))
  const ongoing = projects.filter(p => p.id !== focusId && isOngoing(p) && !waitingLine(p) && p.status !== 'completed' && p.status !== 'abandoned' && p.status !== 'archived' && p.state !== 'harvested')
  const displacedId = displacedFocusProjectId(projects, overrideProjectId)
  const displaced = displacedId ? rest.find(p => p.id === displacedId) : undefined
  const merged = [
    ...(displaced ? [displaced] : []),
    ...ongoing,
    ...rest,
  ]
  const seen = new Set<string>()
  const unique = merged.filter(p => (seen.has(p.id) ? false : (seen.add(p.id), true)))
  return unique.slice(0, Math.max(limit, ongoing.length))
}

/** Queued projects that aren't the focus and aren't already on the warm
 *  half of the row. Something you just worked on is "warm", not "waiting". */
export function queueRow(
  projects: Project[],
  focusId: string | null,
  overrideProjectId: string | null,
  warmLimit: number,
): Project[] {
  const shown = new Set(warmRow(projects, focusId, overrideProjectId, warmLimit).map(p => p.id))
  return projects
    .filter(p => p.up_next_position != null && p.id !== focusId && !shown.has(p.id) && !waitingLine(p))
    .sort((a, b) => (a.up_next_position ?? 99) - (b.up_next_position ?? 99))
}
