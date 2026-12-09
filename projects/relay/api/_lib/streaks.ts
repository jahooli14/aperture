/**
 * Streaks, and the local-time arithmetic the 6pm nudge needs.
 *
 * The streak itself is counted in UTC calendar days — the same day boundary
 * `created_at` already uses everywhere else in the app. That's a deliberate
 * simplification: Dan and Ben could in principle be in different timezones,
 * and a streak that read differently depending who's looking at it would be
 * worse than one that's a few hours off at the boundary. Both of them see the
 * same number.
 *
 * The 6pm-local nudge is a different concern — a personal reminder time, not
 * the source of truth for the streak — so it's computed separately per
 * member from their own saved timezone.
 */

const DAY_MS = 86_400_000

function utcDayKey(iso: string): string {
  return iso.slice(0, 10)
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS)
}

export interface StreakInfo {
  /** Consecutive UTC days up to and including today (or yesterday, if today
   *  has nothing yet — the streak isn't broken until a full day passes with
   *  no line). Zero once a day has been skipped entirely. */
  current: number
  /** The longest run the story has ever had, including the current one. */
  longest: number
  /** Whether a line has already landed today (UTC) — nothing to protect if so. */
  activeToday: boolean
}

/**
 * `now` defaults to the real time; tests pin it. Timestamps need not be
 * sorted or deduplicated — both are handled here.
 */
export function computeStreak(lineTimestamps: string[], now: string = new Date().toISOString()): StreakInfo {
  const days = [...new Set(lineTimestamps.map(utcDayKey))].sort()
  const today = utcDayKey(now)

  if (days.length === 0) return { current: 0, longest: 0, activeToday: false }

  let longest = 1
  let run = 1
  for (let i = 1; i < days.length; i++) {
    run = daysBetween(days[i - 1], days[i]) === 1 ? run + 1 : 1
    if (run > longest) longest = run
  }

  const lastDay = days[days.length - 1]
  const gapToToday = daysBetween(lastDay, today)

  // gapToToday: 0 = wrote today, 1 = wrote yesterday (streak still alive,
  // today just hasn't happened yet), 2+ = a full day was skipped.
  let current: number
  if (gapToToday >= 2) {
    current = 0
  } else {
    run = 1
    for (let i = days.length - 1; i > 0; i--) {
      if (daysBetween(days[i - 1], days[i]) === 1) run++
      else break
    }
    current = run
  }

  return { current, longest, activeToday: gapToToday === 0 }
}

/**
 * Hours left before the current streak lapses — the countdown a writer sees
 * when it's alive but today's line isn't in yet. Null when there's nothing
 * to protect: no streak running, or today's line already landed. Counted
 * against UTC midnight, same as the streak itself, so both writers see the
 * same number rather than one keyed to whoever's asking.
 */
export function streakHoursLeft(
  streak: Pick<StreakInfo, 'current' | 'activeToday'>,
  now: string = new Date().toISOString()
): number | null {
  if (streak.current === 0 || streak.activeToday) return null
  const nowMs = Date.parse(now)
  const d = new Date(nowMs)
  const nextUtcMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)
  return Math.max(0, Math.floor((nextUtcMidnight - nowMs) / (60 * 60 * 1000)))
}

/** The hour (0-23) it currently is in `timeZone`, for deciding when to nudge. */
export function localHour(now: Date, timeZone: string): number {
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(now)
  return Number(hour)
}

/** The calendar date (YYYY-MM-DD) in `timeZone`, for "already nudged today". */
export function localDateKey(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

/** Evening reminder hour, in each writer's own clock. */
export const DOOR_REMINDER_HOUR = 20

/**
 * Whether tonight's "today's door is still empty" push is due for one writer.
 * Today means their own calendar day, the same day the Doors calendar files a
 * line under, so a line written at 23:30 UTC by someone an hour ahead counts
 * for the right door. Fires from 8pm local to midnight (GitHub's hourly
 * schedule runs late, so ">=" catches a delayed run); the caller caps it at
 * once a day. Whose turn it is is the caller's check.
 */
export function doorReminderDue(
  lineTimestamps: string[],
  now: Date,
  timeZone: string
): boolean {
  if (localHour(now, timeZone) < DOOR_REMINDER_HOUR) return false
  const today = localDateKey(now, timeZone)
  return !lineTimestamps.some((t) => localDateKey(new Date(t), timeZone) === today)
}
