import type { Line } from './types'

export type SeasonThemeId = 'advent' | 'winter' | 'spring' | 'summer' | 'autumn' | 'classic'

export interface MonthThemeConfig {
  id: SeasonThemeId
  label: string
  /** Short poetic label shown beneath the month heading when no custom title is set. */
  subtitle: string
  /** SVG motif rendered subtly in the header & sealed doors. */
  motif: 'pine' | 'frost' | 'blossom' | 'sun' | 'leaf' | 'quill'
}

export const SEASON_THEMES: Record<SeasonThemeId, MonthThemeConfig> = {
  advent: {
    id: 'advent',
    label: 'Advent',
    subtitle: 'Twenty-five doors to Christmas',
    motif: 'pine',
  },
  winter: {
    id: 'winter',
    label: 'Winter',
    subtitle: 'Quiet days by lamplight',
    motif: 'frost',
  },
  spring: {
    id: 'spring',
    label: 'Spring',
    subtitle: 'Fresh pages, longer light',
    motif: 'blossom',
  },
  summer: {
    id: 'summer',
    label: 'Summer',
    subtitle: 'Postcards from warm days',
    motif: 'sun',
  },
  autumn: {
    id: 'autumn',
    label: 'Autumn',
    subtitle: 'Crisp air, turning leaves',
    motif: 'leaf',
  },
  classic: {
    id: 'classic',
    label: 'Classic',
    subtitle: 'Warm paper and ink',
    motif: 'quill',
  },
}

export const THEME_OPTIONS: SeasonThemeId[] = [
  'advent',
  'winter',
  'spring',
  'summer',
  'autumn',
  'classic',
]

export interface StoryMonth {
  month_key: string
  title: string | null
  theme: SeasonThemeId | null
}

export interface CalendarDay {
  dateKey: string
  day: number
  weekday: string
  state: 'past' | 'today' | 'future'
  lines: Line[]
  /** True when at least one line on this day was written by someone else and hasn't been unsealed yet. */
  hasUnread: boolean
  sealedBy: {
    user_id: string
    display_name: string
    count: number
  } | null
  /** Dec 25 in Advent theme gets the wider finale door. */
  isAdventFinale: boolean
  /** Dec 26–31 in Advent theme sit softly beneath the 25 Advent doors. */
  isAfterAdvent: boolean
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export function toLocalDateKey(input: string | Date): string {
  const date = typeof input === 'string' ? new Date(input) : input
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function toMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`
}

export function parseMonthKey(monthKey: string): { year: number; month: number } {
  const [y, m] = monthKey.split('-').map(Number)
  return { year: y || new Date().getFullYear(), month: m || 1 }
}

export function shiftMonth(monthKey: string, delta: number): string {
  const { year, month } = parseMonthKey(monthKey)
  const d = new Date(year, month - 1 + delta, 1)
  return toMonthKey(d.getFullYear(), d.getMonth() + 1)
}

export function formatMonthHeading(monthKey: string): { monthName: string; year: number } {
  const { year, month } = parseMonthKey(monthKey)
  return { monthName: MONTHS[month - 1] ?? 'January', year }
}

export function formatFullDoorDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const date = new Date(y, (m || 1) - 1, d || 1)
  return `${WEEKDAYS[date.getDay()]}, ${d} ${MONTHS[(m || 1) - 1]}`
}

export function defaultThemeForMonth(month: number): SeasonThemeId {
  if (month === 12) return 'advent'
  if (month === 1 || month === 2) return 'winter'
  if (month >= 3 && month <= 5) return 'spring'
  if (month >= 6 && month <= 8) return 'summer'
  return 'autumn'
}

export function resolveMonthTheme(monthKey: string, override?: SeasonThemeId | null): MonthThemeConfig {
  const { month } = parseMonthKey(monthKey)
  const id = override && override in SEASON_THEMES ? override : defaultThemeForMonth(month)
  return SEASON_THEMES[id]
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

export function buildMonthDays(opts: {
  monthKey: string
  lines: Line[]
  currentUserId: string
  /** Lines with position <= readPosition are already considered opened. */
  readPosition: number
  /** Lines explicitly unsealed in this browser. */
  unsealedLineIds: ReadonlySet<string>
  todayKey: string
  theme: SeasonThemeId
}): CalendarDay[] {
  const { monthKey, lines, currentUserId, readPosition, unsealedLineIds, todayKey, theme } = opts
  const { year, month } = parseMonthKey(monthKey)
  const totalDays = daysInMonth(year, month)

  const byDay = new Map<string, Line[]>()
  for (const line of lines) {
    const key = toLocalDateKey(line.created_at)
    if (!key.startsWith(`${monthKey}-`)) continue
    const list = byDay.get(key) ?? []
    list.push(line)
    byDay.set(key, list)
  }

  const result: CalendarDay[] = []
  for (let day = 1; day <= totalDays; day++) {
    const dateKey = `${monthKey}-${String(day).padStart(2, '0')}`
    const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()]
    const dayLines = (byDay.get(dateKey) ?? []).sort((a, b) => a.position - b.position)

    const unreadLines = dayLines.filter(
      (line) =>
        line.author_id !== currentUserId &&
        line.position > readPosition &&
        !unsealedLineIds.has(line.id)
    )
    const latestUnread = unreadLines[unreadLines.length - 1] ?? null

    const state: CalendarDay['state'] =
      dateKey === todayKey ? 'today' : dateKey < todayKey ? 'past' : 'future'

    result.push({
      dateKey,
      day,
      weekday,
      state,
      lines: dayLines,
      hasUnread: unreadLines.length > 0,
      sealedBy: latestUnread
        ? {
            user_id: latestUnread.author_id,
            display_name: latestUnread.display_name,
            count: unreadLines.length,
          }
        : null,
      isAdventFinale: theme === 'advent' && month === 12 && day === 25,
      isAfterAdvent: theme === 'advent' && month === 12 && day > 25,
    })
  }

  return result
}

export function monthProgress(
  days: CalendarDay[],
  theme: SeasonThemeId
): { written: number; total: number; label: string } {
  const isAdventDec = theme === 'advent' && days.some((d) => d.isAdventFinale)
  const scoped = isAdventDec ? days.filter((d) => d.day <= 25) : days
  const written = scoped.filter((d) => d.lines.length > 0).length
  const total = scoped.length
  const unit = isAdventDec ? 'doors' : 'days'
  return {
    written,
    total,
    label: `${written} of ${total} ${unit}`,
  }
}

export function findMostRecentSealedDay(days: CalendarDay[]): CalendarDay | null {
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].hasUnread) return days[i]
  }
  return null
}

/**
 * Returns the last `count` lines of the story that are safe to display
 * without spoiling any currently sealed (unread) door.
 */
export function recentReadableLines(opts: {
  lines: Line[]
  currentUserId: string
  readPosition: number
  unsealedLineIds: ReadonlySet<string>
  count?: number
}): Line[] {
  const { lines, currentUserId, readPosition, unsealedLineIds, count = 2 } = opts
  const readable = lines.filter(
    (line) =>
      line.author_id === currentUserId ||
      line.position <= readPosition ||
      unsealedLineIds.has(line.id)
  )
  return readable.slice(-count)
}

/**
 * Returns up to `count` lines written immediately before `day`, so opening a
 * door always shows the narrative context you're continuing from.
 */
export function linesBeforeDay(lines: Line[], day: CalendarDay, count = 2): Line[] {
  if (day.lines.length > 0) {
    const firstPos = day.lines[0].position
    return lines.filter((l) => l.position < firstPos).slice(-count)
  }
  return lines.filter((l) => toLocalDateKey(l.created_at) < day.dateKey).slice(-count)
}

const UNSEALED_PREFIX = 'relay:unsealed:'

export function readUnsealedIds(storyId: string): Set<string> {
  try {
    const raw = localStorage.getItem(`${UNSEALED_PREFIX}${storyId}`)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set()
  } catch {
    return new Set()
  }
}

export function persistUnsealedIds(storyId: string, ids: ReadonlySet<string>): void {
  try {
    // Keep the most recent 200 ids so localStorage stays tiny.
    const arr = [...ids].slice(-200)
    localStorage.setItem(`${UNSEALED_PREFIX}${storyId}`, JSON.stringify(arr))
  } catch {
    // Storage quota or private mode — degrade quietly.
  }
}
