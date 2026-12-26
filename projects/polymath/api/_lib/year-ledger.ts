/**
 * The year, kept (mirror.ts's older sibling). The mirror is a monthly glance
 * you see once and lose; this is the same days-touched fact laid out over a
 * year so the reward of the loop is something you can go and look at.
 *
 * Still only one number: days you touched something. No streaks, no pace, no
 * zeros for projects you let go. A "comeback" is a day you picked a project
 * up after a long gap, stated as a fact and never as a debt.
 */
import { localDay, type WorkTrace, type ProjectForMirror } from './mirror.js'

export const YEAR_DAYS = 365
/** A gap this long, then a touch, is a coming back. */
export const COMEBACK_GAP_DAYS = 21

export interface YearProject {
  project_id: string
  title: string
  days: number
  first: string
  last: string
}

export interface Comeback {
  project_id: string
  title: string
  /** The day you picked it up again. */
  day: string
  /** Days it had been left. */
  gap: number
}

export interface TimelineOutput {
  id: string
  title: string
  note?: string | null
  kind: string
  thumb?: string | null
}

export interface TimelineRun {
  project_id: string
  title: string
  from: string
  to: string
  days: number
  /** Actual pieces made during this run (titles, notes, artwork thumbnails). */
  outputs: TimelineOutput[]
  /** One-line glimpse from a note/update during this run when no piece was logged. */
  glimpse: string | null
  /** Other projects touched within ±4 days of this run (multi-project concurrency). */
  overlapped_with: { project_id: string; title: string }[]
}

export interface SwimlaneTrack {
  project_id: string
  title: string
  days: number
  /** Chronological spans on this project's track (oldest first). */
  spans: { from: string; to: string; days: number }[]
}

export interface YearLedger {
  from: string
  to: string
  /** Every distinct day with a trace, oldest first. */
  days: string[]
  projects: YearProject[]
  comebacks: Comeback[]
  busiest_month: { month: string; days: number } | null
  /** Chronological runs across projects (newest first) with real outputs and concurrency links. */
  timeline: TimelineRun[]
  /** Parallel swimlanes per project (top 6 by days) so multi-project concurrency is visible at a glance. */
  tracks: SwimlaneTrack[]
  /** How many times you shifted from one project to another across the year. */
  switches: number
  /** Distinct weeks where 2+ projects were active side by side. */
  concurrent_weeks: number
  /** Distinct projects touched in the last 14 days (most recent first). */
  recent_projects: { project_id: string; title: string; last: string }[]
}

export interface RichYearOutput {
  id: string
  project_id: string
  made_on: string
  kind?: string | null
  title?: string | null
  note?: string | null
  thumb?: string | null
}

export interface RichYearNote {
  project_id: string
  at: string
  text: string
}

const DAY_MS = 86_400_000
const RUN_MERGE_GAP_DAYS = 10
const OVERLAP_WINDOW_DAYS = 4
const dayNumber = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY_MS)

/** First day of the window: the local day a year before `today`, plus one. */
export function windowStart(today: string): string {
  return new Date((dayNumber(today) - (YEAR_DAYS - 1)) * DAY_MS).toISOString().slice(0, 10)
}

function cleanSnippet(text: string, max = 110): string {
  const one = text.replace(/\s+/g, ' ').trim()
  if (one.length <= max) return one
  const cut = one.slice(0, max)
  const sp = cut.lastIndexOf(' ')
  return `${(sp > 40 ? cut.slice(0, sp) : cut).replace(/[,;:\s]+$/, '')}…`
}

export function buildYear(
  traces: WorkTrace[],
  projects: ProjectForMirror[],
  now: Date,
  tzOffsetMin = 0,
  rich?: { outputs?: RichYearOutput[]; notes?: RichYearNote[] },
): YearLedger {
  const to = localDay(now.toISOString(), tzOffsetMin) ?? now.toISOString().slice(0, 10)
  const from = windowStart(to)
  const toNum = dayNumber(to)
  const titles = new Map(projects.map(p => [p.id, p.title]))
  const byProject = new Map<string, Set<string>>()
  const all = new Set<string>()
  const touches: { day: string; project_id: string }[] = []
  const seenTouch = new Set<string>()
  for (const t of traces) {
    const day = t.project_id ? localDay(t.at, tzOffsetMin) : null
    if (!day || day < from || day > to || !titles.has(t.project_id)) continue
    all.add(day)
    const set = byProject.get(t.project_id) ?? new Set<string>()
    set.add(day)
    byProject.set(t.project_id, set)
    const key = `${day}:${t.project_id}`
    if (!seenTouch.has(key)) {
      seenTouch.add(key)
      touches.push({ day, project_id: t.project_id })
    }
  }

  // Index rich outputs & note glimpses by project_id for fast run attachment.
  const outputsByProj = new Map<string, { day: string; out: TimelineOutput }[]>()
  for (const o of rich?.outputs ?? []) {
    if (!o.made_on || !titles.has(o.project_id)) continue
    const day = o.made_on.slice(0, 10)
    if (day < from || day > to) continue
    const label = o.title?.trim() || (o.note ? cleanSnippet(o.note, 60) : 'Untitled piece')
    const arr = outputsByProj.get(o.project_id) ?? []
    arr.push({
      day,
      out: {
        id: o.id,
        title: label,
        note: o.note?.trim() ? cleanSnippet(o.note, 110) : null,
        kind: o.kind ?? 'piece',
        thumb: o.thumb ?? null,
      },
    })
    outputsByProj.set(o.project_id, arr)
  }

  const notesByProj = new Map<string, { day: string; text: string }[]>()
  for (const n of rich?.notes ?? []) {
    const day = n.project_id ? localDay(n.at, tzOffsetMin) : null
    if (!day || day < from || day > to || !titles.has(n.project_id)) continue
    const cleaned = cleanSnippet(n.text, 110)
    if (cleaned.length < 12) continue
    const arr = notesByProj.get(n.project_id) ?? []
    arr.push({ day, text: cleaned })
    notesByProj.set(n.project_id, arr)
  }

  // Chronological runs: consecutive touches on the same project within 10 days merge
  // into one run; moving to a different project starts a new node on the timeline.
  touches.sort((a, b) => a.day.localeCompare(b.day) || (titles.get(a.project_id) ?? '').localeCompare(titles.get(b.project_id) ?? ''))
  const runs: TimelineRun[] = []
  let switches = 0
  for (const touch of touches) {
    const prev = runs[runs.length - 1]
    if (prev && prev.project_id === touch.project_id && dayNumber(touch.day) - dayNumber(prev.to) <= RUN_MERGE_GAP_DAYS) {
      if (touch.day > prev.to) {
        prev.to = touch.day
        prev.days += 1
      }
    } else {
      if (prev && prev.project_id !== touch.project_id) switches += 1
      runs.push({
        project_id: touch.project_id,
        title: titles.get(touch.project_id) ?? '',
        from: touch.day,
        to: touch.day,
        days: 1,
        outputs: [],
        glimpse: null,
        overlapped_with: [],
      })
    }
  }

  // Attach real outputs, note glimpses, and concurrent overlap partners to each run.
  for (const run of runs) {
    const runFrom = dayNumber(run.from)
    const runTo = dayNumber(run.to)
    const projOutputs = outputsByProj.get(run.project_id) ?? []
    run.outputs = projOutputs
      .filter(o => o.day >= run.from && o.day <= run.to)
      .slice(-3)
      .map(o => o.out)
    if (run.outputs.length === 0) {
      const projNotes = notesByProj.get(run.project_id) ?? []
      const match = projNotes.find(n => n.day >= run.from && n.day <= run.to)
      if (match) run.glimpse = match.text
    }
    const overlapSet = new Map<string, string>()
    for (const [otherId, otherDays] of byProject) {
      if (otherId === run.project_id) continue
      for (const od of otherDays) {
        const odNum = dayNumber(od)
        if (odNum >= runFrom - OVERLAP_WINDOW_DAYS && odNum <= runTo + OVERLAP_WINDOW_DAYS) {
          overlapSet.set(otherId, titles.get(otherId) ?? '')
          break
        }
      }
    }
    run.overlapped_with = [...overlapSet.entries()]
      .map(([project_id, title]) => ({ project_id, title }))
      .slice(0, 2)
  }

  // Count distinct ISO-like 7-day buckets where 2+ projects were active concurrently.
  const projectsByWeek = new Map<number, Set<string>>()
  for (const t of touches) {
    const wk = Math.floor(dayNumber(t.day) / 7)
    const set = projectsByWeek.get(wk) ?? new Set<string>()
    set.add(t.project_id)
    projectsByWeek.set(wk, set)
  }
  let concurrentWeeks = 0
  for (const set of projectsByWeek.values()) {
    if (set.size >= 2) concurrentWeeks += 1
  }

  const rows: YearProject[] = []
  const comebacks: Comeback[] = []
  const tracks: SwimlaneTrack[] = []
  for (const [id, set] of byProject) {
    const sorted = [...set].sort()
    const title = titles.get(id) ?? ''
    rows.push({ project_id: id, title, days: sorted.length, first: sorted[0], last: sorted[sorted.length - 1] })
    for (let i = 1; i < sorted.length; i++) {
      const gap = dayNumber(sorted[i]) - dayNumber(sorted[i - 1])
      if (gap >= COMEBACK_GAP_DAYS) comebacks.push({ project_id: id, title, day: sorted[i], gap })
    }
    // Build per-project swimlane spans (merge touches within 10 days on this project's own lane).
    const spans: { from: string; to: string; days: number }[] = []
    for (const d of sorted) {
      const prev = spans[spans.length - 1]
      if (prev && dayNumber(d) - dayNumber(prev.to) <= RUN_MERGE_GAP_DAYS) {
        prev.to = d
        prev.days += 1
      } else {
        spans.push({ from: d, to: d, days: 1 })
      }
    }
    tracks.push({ project_id: id, title, days: sorted.length, spans })
  }

  const recentProjects = rows
    .filter(r => toNum - dayNumber(r.last) <= 14)
    .sort((a, b) => b.last.localeCompare(a.last) || b.days - a.days)
    .map(r => ({ project_id: r.project_id, title: r.title, last: r.last }))

  const perMonth = new Map<string, number>()
  for (const d of all) perMonth.set(d.slice(0, 7), (perMonth.get(d.slice(0, 7)) ?? 0) + 1)
  let busiest: YearLedger['busiest_month'] = null
  for (const [month, days] of perMonth) {
    if (!busiest || days > busiest.days || (days === busiest.days && month > busiest.month)) busiest = { month, days }
  }

  return {
    from, to,
    days: [...all].sort(),
    projects: rows.sort((a, b) => b.days - a.days || a.title.localeCompare(b.title)),
    comebacks: comebacks.sort((a, b) => b.gap - a.gap).slice(0, 3),
    busiest_month: busiest && busiest.days >= 2 ? busiest : null,
    timeline: runs.reverse().slice(0, 32),
    tracks: tracks.sort((a, b) => b.days - a.days || a.title.localeCompare(b.title)).slice(0, 6),
    switches,
    concurrent_weeks: concurrentWeeks,
    recent_projects: recentProjects,
  }
}
