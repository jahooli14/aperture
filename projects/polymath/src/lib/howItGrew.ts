/**
 * How a project's making went, in one or two plain sentences from the days
 * its pieces were made. Pure + tested.
 *
 * Why (Dec 2026): the Made tab showed a grid and, at best, the first words.
 * The owner's real shelves have a story the grid hid: paintings from 2019,
 * nothing from 2022 to 2024, then back in June 2025; mixes with a six-month
 * gap before No 5. Saying that plainly shows an idea can wait and still come
 * back, which is the inspiring part, without a tally or praise:
 *
 *   "The first one is from January 2019. Quiet for 3 years, then No 25 in June 2025."
 *
 * Only dates the person gave (made_on) and the numbers the shelf already
 * shows. No counts of pieces, no "busiest", no streaks.
 */

import type { Start } from './whereItStarted'

export interface DatedPiece { made_on: string; number: number | null }

const DAY = 86_400_000
/** A gap this long between two pieces is worth naming. */
export const QUIET_DAYS = 120

const at = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`)

/** "3 days", "5 weeks", "7 months", "3 years". Pure. */
export function span(days: number): string {
  const n = (k: number, unit: string) => `${k} ${unit}${k === 1 ? '' : 's'}`
  if (days < 14) return n(Math.max(1, Math.round(days)), 'day')
  if (days < 60) return n(Math.round(days / 7), 'week')
  if (days < 730) return n(Math.round(days / 30.44), 'month')
  return n(Math.round(days / 365.25), 'year')
}

/** "June 2025", or "29 November" this year. Pure. */
export function madeWhen(day: string, now = new Date()): string {
  const d = new Date(at(day))
  if (Number.isNaN(d.getTime())) return ''
  return d.getUTCFullYear() === now.getUTCFullYear()
    ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })
    : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

/** The first piece's day, oldest first. Pure. */
export function firstMade(pieces: DatedPiece[]): string | null {
  const days = pieces.map(p => p.made_on).filter(d => Number.isFinite(at(d))).sort()
  return days[0] ?? null
}

export function howItGrew(pieces: DatedPiece[], start: Start | null, now = new Date()): string {
  const sorted = pieces.filter(p => Number.isFinite(at(p.made_on))).sort((a, b) => a.made_on.localeCompare(b.made_on))
  if (!sorted.length) return ''
  const out: string[] = []

  const first = sorted[0]
  if (start) {
    const gap = (at(first.made_on) - Date.parse(start.at)) / DAY
    // One piece is not "the first one" (hand-over gate, 17 Dec).
    const it = sorted.length === 1 ? 'Made' : 'The first one came'
    if (gap < 1) out.push(sorted.length === 1 ? 'Made the same day.' : 'The first one was made the same day.')
    else out.push(`${it} ${span(gap)} later.`)
  } else if (sorted.length > 1) {
    out.push(`The first one is from ${madeWhen(first.made_on, now)}.`)
  }

  // The longest quiet stretch that ended in a piece: the comeback.
  let best: { days: number; piece: DatedPiece } | null = null
  for (let i = 1; i < sorted.length; i++) {
    const days = (at(sorted[i].made_on) - at(sorted[i - 1].made_on)) / DAY
    if (days >= QUIET_DAYS && (!best || days > best.days)) best = { days, piece: sorted[i] }
  }
  if (best) {
    const which = best.piece.number ? `No ${best.piece.number}` : 'the next one'
    const when = madeWhen(best.piece.made_on, now)
    out.push(`Quiet for ${span(best.days)}, then ${which} ${/^\d/.test(when) ? 'on' : 'in'} ${when}.`)
  }
  return out.join(' ')
}

const MONTHS = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*$/
const NAME_WORDS = new Set(['the', 'and', 'piece', 'part', 'final', 'version', 'take'])

/** Mirrors `saysSomething` in api/_lib/made.ts: "Stripe 1, 21 june 25" is a
 *  name and a date, not words about the piece. Pure. */
export function saysSomething(text: string | null | undefined, projectTitle = ''): boolean {
  if (!text) return false
  const own = new Set((projectTitle.toLowerCase().match(/[a-z]{3,}/g) ?? []).flatMap(w => [w, w.replace(/s$/, '')]))
  const words = (text.toLowerCase().match(/[a-z]{3,}/g) ?? [])
    .filter(w => !MONTHS.test(w) && !NAME_WORDS.has(w) && !own.has(w) && !own.has(w.replace(/s$/, '')))
  return words.length >= 2
}
