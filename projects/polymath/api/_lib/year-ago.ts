/**
 * "A year ago today": one old note to read on the home page. Pure.
 *
 * The note nearest to exactly a year ago, if one falls within three days of
 * it. Otherwise the note nearest a year old among those at least six months
 * old, with a heading that says how old it really is ("8 months ago"), so
 * the heading always matches what's under it. Never an app-authored note
 * (spark answers, bedtime syntheses: corpus-provenance.ts) and never an
 * empty one. Nothing qualifies → null, and the section hides.
 */

import { isAppAuthored, isElicitedAnswer } from './corpus-provenance.js'

const DAY = 86_400_000
const WINDOW_DAYS = 3
const MIN_AGE_DAYS = 182

export interface YearAgoRow {
  id: string
  created_at: string
  title?: string | null
  body?: string | null
  tags?: string[] | null
  audio_path?: string | null
  source_reference?: { type?: string } | string | null
}

export interface YearAgoPick<T extends YearAgoRow> {
  note: T
  /** The section heading: "a year ago today", "a year ago this week", "8 months ago", "2 years ago". */
  label: string
}

function usable(r: YearAgoRow): boolean {
  if (isAppAuthored(r) || isElicitedAnswer(r.body)) return false
  if (typeof r.source_reference === 'object' && r.source_reference?.type === 'spark') return false
  return typeof r.body === 'string' && r.body.trim().length > 0 && !Number.isNaN(Date.parse(r.created_at))
}

/** Whole calendar days between two instants, in UTC. */
function daysBetween(a: number, b: number): number {
  return Math.round((a - b) / DAY)
}

export function ageLabel(ageDays: number): string {
  if (Math.abs(ageDays - 365) <= WINDOW_DAYS) return ageDays === 365 ? 'a year ago today' : 'a year ago this week'
  const months = Math.round(ageDays / 30.44)
  if (months < 18) return `${months} months ago`
  const years = Math.round(ageDays / 365)
  return years === 1 ? 'a year ago' : `${years} years ago`
}

export function pickYearAgo<T extends YearAgoRow>(rows: T[], now: Date = new Date()): YearAgoPick<T> | null {
  const t = now.getTime()
  const target = t - 365 * DAY
  let best: T | null = null
  let bestGap = Infinity
  for (const r of rows) {
    if (!usable(r)) continue
    const at = Date.parse(r.created_at)
    if (t - at < MIN_AGE_DAYS * DAY) continue
    const gap = Math.abs(at - target)
    // Ties go to the older note: a year ago, not 364 days.
    if (gap < bestGap || (gap === bestGap && best && at < Date.parse(best.created_at))) {
      best = r
      bestGap = gap
    }
  }
  if (!best) return null
  return { note: best, label: ageLabel(daysBetween(t, Date.parse(best.created_at))) }
}
