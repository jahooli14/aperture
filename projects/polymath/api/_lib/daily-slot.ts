/**
 * Twenty minutes a day on one project (Dec 2026, owner's note on Going
 * Analogue: "thinking about doing 20 min each day before work, I just
 * need to make that low friction").
 *
 * The friction is deciding where to start. So the push carries the
 * starting line itself: the next row to tick, else the next move, else
 * the newest thread, with where they got to when that's fresh. It is
 * waiting on the phone by the time they set, read before the app is
 * even open. No timer, no streak, no "you missed".
 *
 * Stored on the project (`metadata.daily_slot`, server-owned), because
 * it's about this project, and it needs no new table. Pure; tested.
 */

import { readParts } from './project-parts.js'
import { readThemes } from './project-themes.js'
import { moveLine } from './weekend-finish.js'

export type SlotDays = 'weekdays' | 'daily'

export interface DailySlot {
  enabled: boolean
  hour: number
  minute: number
  timezone: string
  days: SlotDays
  last_sent_date?: string
}

/** The cron runs every two hours, so it fires on the last run before the
 *  time (the push is already there when they look) … */
export const EARLY_MINUTES = 115
/** … and a missed run still sends a little late, but never mid-afternoon:
 *  a "before work" push at 2pm is noise. */
export const LATE_MINUTES = 150
/** A move or an Update older than this was about a different week. */
export const FRESH_DAYS = 30
export const LAST_TIME_DAYS = 14
const MAX_BODY = 160

export function readDailySlot(metadata: unknown): DailySlot | null {
  const raw = (metadata as { daily_slot?: Partial<DailySlot> } | null)?.daily_slot
  if (!raw || typeof raw !== 'object') return null
  const hour = Number(raw.hour)
  const minute = Number(raw.minute)
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return null
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null
  return {
    enabled: raw.enabled === true,
    hour,
    minute,
    timezone: typeof raw.timezone === 'string' && raw.timezone ? raw.timezone : 'UTC',
    days: raw.days === 'daily' ? 'daily' : 'weekdays',
    ...(typeof raw.last_sent_date === 'string' ? { last_sent_date: raw.last_sent_date } : {}),
  }
}

function localParts(now: Date, timezone: string): { date: string; weekday: string; minutes: number } {
  const f = (tz: string) => new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short', hour: 'numeric', minute: 'numeric', hour12: false,
  }).formatToParts(now)
  let parts: Intl.DateTimeFormatPart[]
  try { parts = f(timezone) } catch { parts = f('UTC') }
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? ''
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    weekday: get('weekday'),
    minutes: (Number(get('hour')) % 24) * 60 + Number(get('minute')),
  }
}

/** Whether this run should send, and the local day to stamp if so. */
export function slotDue(slot: DailySlot, now: Date): { due: boolean; today: string } {
  const local = localParts(now, slot.timezone)
  if (!slot.enabled || slot.last_sent_date === local.date) return { due: false, today: local.date }
  if (slot.days === 'weekdays' && (local.weekday === 'Sat' || local.weekday === 'Sun')) {
    return { due: false, today: local.date }
  }
  const target = slot.hour * 60 + slot.minute
  const due = local.minutes >= target - EARLY_MINUTES && local.minutes <= target + LATE_MINUTES
  return { due, today: local.date }
}

function fresh(at: unknown, now: Date, days: number): boolean {
  const t = typeof at === 'string' ? Date.parse(at) : NaN
  return Number.isFinite(t) && now.getTime() - t <= days * 86_400_000
}

function clip(text: string, max: number): string {
  const t = text.trim().replace(/\s+/g, ' ')
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const space = cut.lastIndexOf(' ')
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[.,;:!?]+$/, '')}…`
}

function sentence(text: string): string {
  const t = text.trim()
  return /[.!?…]$/.test(t) ? t : `${t}.`
}

/** Where to start, from what the project already carries. Null when it
 *  carries nothing: the push then just names the project. */
export function startLine(metadata: unknown, now = new Date()): string | null {
  const next = readParts(metadata).find(p => !p.done)
  if (next) return `Up next: ${next.label}.`
  const m = metadata as { next_move?: { text?: unknown; written_at?: unknown }; last_closeout_at?: unknown } | null
  const move = m?.next_move
  // On a long project an Update re-reads the threads but leaves the move,
  // so a move older than their last Update is where they were, not where
  // they are.
  const lastUpdate = typeof m?.last_closeout_at === 'string' ? Date.parse(m.last_closeout_at) : NaN
  const movedSince = typeof move?.written_at === 'string' && Number.isFinite(lastUpdate)
    ? Date.parse(move.written_at) >= lastUpdate
    : true
  if (move && typeof move.text === 'string' && move.text.trim() && fresh(move.written_at, now, FRESH_DAYS) && movedSince) {
    return sentence(moveLine(move.text))
  }
  const themes = readThemes(metadata)
  const newest = [...themes].sort((a, b) => Date.parse(b.at ?? '') - Date.parse(a.at ?? ''))[0]
  return newest ? sentence(newest.text) : null
}

export function slotMessage(title: string, metadata: unknown, now = new Date()): { title: string; body: string } {
  const start = startLine(metadata, now)
  const m = metadata as { last_closeout_text?: unknown; last_closeout_at?: unknown } | null
  const last = typeof m?.last_closeout_text === 'string' && m.last_closeout_text.trim()
    && fresh(m.last_closeout_at, now, LAST_TIME_DAYS)
    ? `Last time: “${clip(m.last_closeout_text, 70)}” `
    : ''
  const body = start
    ? clip(`${last}${start}`, MAX_BODY)
    : clip(`${last}Pick up where you left off.`, MAX_BODY)
  return { title: `20 minutes on ${title}`, body }
}

/** What the route stores: validated, last_sent_date carried over so an
 *  edit to the time doesn't resend today. */
export function slotFromBody(body: unknown, previous: DailySlot | null): DailySlot | null {
  const b = (body ?? {}) as Record<string, unknown>
  const merged = readDailySlot({
    daily_slot: {
      enabled: b.enabled,
      hour: b.hour,
      minute: b.minute,
      timezone: b.timezone,
      days: b.days,
      last_sent_date: previous?.last_sent_date,
    },
  })
  if (!merged || typeof b.enabled !== 'boolean') return null
  return merged
}
