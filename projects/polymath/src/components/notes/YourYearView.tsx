/**
 * "Your year": the note from a year ago today (when there is one), a 52-week
 * Risograph activity heatmap, Year Insights bento grid, and the last twelve
 * months of notes, month by month.
 */

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { YearAgo } from '../home/YearAgo'
import { api } from '../../lib/apiClient'
import { useProjectStore } from '../../stores/useProjectStore'
import type { Memory } from '../../types'
import { isSpoken, noteDate, noteProjectId } from '../../lib/notesList'
import { labelPastel } from '../../lib/pastel'
import { NoteGroups } from './NoteGroups'

const YEAR_MS = 365 * 86_400_000
const WEEKS = 52
const DAYS = 7

function localDayKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

interface HeatmapCell {
  key: string
  date: Date
  count: number
  col: number
  row: number
  future: boolean
}

function buildHeatmap(notes: Memory[], now: Date = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const counts = new Map<string, number>()

  for (const n of notes) {
    const d = noteDate(n)
    if (Number.isNaN(d.getTime())) continue
    const k = localDayKey(d)
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }

  // Monday = 0 .. Sunday = 6
  const todayRow = (today.getDay() + 6) % 7
  const totalGridDays = (WEEKS - 1) * DAYS + (todayRow + 1)
  const start = new Date(today)
  start.setDate(today.getDate() - (totalGridDays - 1))

  const cells: HeatmapCell[] = []
  let maxCount = 0

  for (let col = 0; col < WEEKS; col++) {
    for (let row = 0; row < DAYS; row++) {
      const offset = col * DAYS + row
      const cellDate = new Date(start)
      cellDate.setDate(start.getDate() + offset)
      const future = cellDate.getTime() > today.getTime()
      const key = localDayKey(cellDate)
      const count = future ? 0 : (counts.get(key) ?? 0)
      if (count > maxCount) maxCount = count
      cells.push({ key, date: cellDate, count, col, row, future })
    }
  }

  // Active days and active months over the last 365 days
  let activeDays = 0
  const activeMonthKeys = new Set<string>()
  for (let i = 364; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(today.getDate() - i)
    const c = counts.get(localDayKey(d)) ?? 0
    if (c > 0) {
      activeDays++
      activeMonthKeys.add(`${d.getFullYear()}-${d.getMonth()}`)
    }
  }

  return { cells, maxCount, activeDays, activeMonths: activeMonthKeys.size }
}

function cellFill(count: number, maxCount: number): string {
  if (count <= 0) return 'var(--raised-2)'
  if (count === 1) return 'var(--butter)'
  if (count === 2) return 'var(--peach)'
  const peakThreshold = Math.max(4, maxCount)
  if (count >= peakThreshold || count >= 5) return '#11152a'
  return 'var(--mint)'
}

export function YourYearView({ notes, onOpen }: { notes: Memory[]; onOpen: (note: Memory) => void }) {
  const projects = useProjectStore(s => s.allProjects)
  const fetchProjects = useProjectStore(s => s.fetchProjects)
  const [postcard, setPostcard] = useState<{ monthLabel: string; lines: string[] } | null>(null)
  useEffect(() => {
    if (projects.length === 0) void fetchProjects()
  }, [projects.length, fetchProjects])

  useEffect(() => {
    let cancelled = false
    const now = new Date()
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const cacheKey = `monthly-postcard:${monthKey}`
    try {
      const cached = sessionStorage.getItem(cacheKey)
      if (cached) {
        setPostcard(JSON.parse(cached))
        return
      }
    } catch { /* ignore storage errors */ }

    api.get(`utilities?resource=monthly-postcard&month=${monthKey}`, { timeout: 20_000 })
      .then((d: unknown) => {
        if (cancelled) return
        const pc = (d as { postcard?: { monthLabel: string; lines: string[] } | null })?.postcard ?? null
        if (pc) {
          setPostcard(pc)
          try { sessionStorage.setItem(cacheKey, JSON.stringify(pc)) } catch { /* ignore */ }
        }
      })
      .catch(() => {})

    return () => { cancelled = true }
  }, [])

  const cutoff = Date.now() - YEAR_MS
  const lastYear = useMemo(
    () => notes.filter(n => noteDate(n).getTime() >= cutoff),
    [notes, cutoff],
  )

  const heatmap = useMemo(() => buildHeatmap(lastYear), [lastYear])

  const insights = useMemo(() => {
    const total = lastYear.length
    let spokenCount = 0
    const monthCounts = new Map<string, { label: string; count: number }>()
    const weekdayCounts = new Array<number>(7).fill(0)
    const themeCounts = new Map<string, { label: string; count: number; color: string }>()

    for (const n of lastYear) {
      if (isSpoken(n)) spokenCount++

      const d = noteDate(n)
      if (!Number.isNaN(d.getTime())) {
        const mKey = `${d.getFullYear()}-${d.getMonth()}`
        const mLabel = d.toLocaleDateString('en-US', { month: 'short' })
        const existingMonth = monthCounts.get(mKey)
        if (existingMonth) existingMonth.count++
        else monthCounts.set(mKey, { label: mLabel, count: 1 })

        weekdayCounts[d.getDay()]++
      }

      const pid = noteProjectId(n)
      const proj = pid ? projects.find(p => p.id === pid) : null
      if (proj) {
        const key = `proj:${proj.id}`
        const prev = themeCounts.get(key)
        if (prev) prev.count++
        else {
          themeCounts.set(key, {
            label: proj.title,
            count: 1,
            color: labelPastel([], proj.type ?? undefined, proj.title).bg,
          })
        }
      }

      const rawThemes = [...(n.tags ?? []), ...(n.themes ?? [])]
      for (const raw of rawThemes) {
        const clean = raw?.trim()
        if (!clean) continue
        const key = `tag:${clean.toLowerCase()}`
        const prev = themeCounts.get(key)
        if (prev) prev.count++
        else {
          themeCounts.set(key, {
            label: clean,
            count: 1,
            color: labelPastel([clean], undefined, clean).bg,
          })
        }
      }
    }

    const writtenCount = total - spokenCount
    const spokenPct = total > 0 ? Math.round((spokenCount / total) * 100) : 0
    const writtenPct = total > 0 ? 100 - spokenPct : 0

    let peakMonth = '—'
    let peakMonthCount = 0
    for (const entry of monthCounts.values()) {
      if (entry.count > peakMonthCount) {
        peakMonthCount = entry.count
        peakMonth = entry.label
      }
    }

    const weekdayNames = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays']
    let peakDayIdx = 0
    let peakDayCount = 0
    weekdayCounts.forEach((c, idx) => {
      if (c > peakDayCount) {
        peakDayCount = c
        peakDayIdx = idx
      }
    })
    const peakDay = peakDayCount > 0 ? weekdayNames[peakDayIdx] : '—'

    const topThemes = Array.from(themeCounts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)

    return {
      spokenCount,
      writtenCount,
      spokenPct,
      writtenPct,
      peakMonth,
      peakMonthCount,
      peakDay,
      peakDayCount,
      topThemes,
    }
  }, [lastYear, projects])

  // SVG geometry: 52 columns x 7 rows, fits 390px cleanly without overflow
  const cellSize = 5
  const cellGap = 2
  const svgWidth = WEEKS * (cellSize + cellGap) - cellGap
  const svgHeight = DAYS * (cellSize + cellGap) - cellGap

  return (
    <div className="space-y-6">
      <YearAgo />

      {postcard && (
        <section
          aria-label="Monthly postcard"
          className="riso-slip p-5 pr-7 space-y-2"
        >
          <p className="eyebrow" style={{ color: 'var(--brand-text-muted)' }}>
            {postcard.monthLabel} postcard
          </p>
          <div className="space-y-1.5">
            {postcard.lines.map((line, i) => (
              <p
                key={i}
                className="text-[15px] leading-relaxed"
                style={{ fontFamily: 'var(--brand-font-reading)', color: 'var(--txt)' }}
              >
                {line}
              </p>
            ))}
          </div>
        </section>
      )}

      {lastYear.length === 0 ? (
        <div className="space-y-3 py-4">
          <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>
            Nothing from the last year yet. Say something and it lands here.
          </p>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('openVoiceCapture'))}
            className="quiet-pill inline-flex items-center gap-1.5"
          >
            Say something
          </button>
        </div>
      ) : (
        <>
          {/* 52-week Risograph Activity Heatmap */}
          <section
            className="glass-card p-4"
            style={{ background: 'var(--raised)', borderColor: 'var(--edge)' }}
            aria-label="52-week activity heatmap"
          >
            <div className="flex items-baseline justify-between gap-3 mb-3 flex-wrap">
              <div>
                <p className="eyebrow" style={{ color: 'var(--brand-text-muted)' }}>
                  52-week rhythm
                </p>
                <p className="text-[13px] mt-0.5" style={{ color: 'var(--txt)' }}>
                  {lastYear.length} {lastYear.length === 1 ? 'note' : 'notes'} in the last year
                </p>
              </div>
              <div
                className="flex items-center gap-4 text-[12px]"
                style={{
                  fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)',
                  fontVariantNumeric: 'tabular-nums',
                  color: 'var(--brand-text-muted)',
                }}
              >
                <span>
                  <strong style={{ color: 'var(--txt)', fontWeight: 600 }}>{heatmap.activeDays}</strong> active {heatmap.activeDays === 1 ? 'day' : 'days'}
                </span>
                <span>
                  <strong style={{ color: 'var(--txt)', fontWeight: 600 }}>{heatmap.activeMonths}</strong> active {heatmap.activeMonths === 1 ? 'month' : 'months'}
                </span>
              </div>
            </div>

            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full h-auto block"
              role="img"
              aria-label={`Activity heatmap showing ${heatmap.activeDays} active days over the last 52 weeks`}
            >
              {heatmap.cells.map(cell => {
                if (cell.future) return null
                const fill = cellFill(cell.count, heatmap.maxCount)
                const isPeak = fill === '#11152a'
                return (
                  <rect
                    key={cell.key}
                    x={cell.col * (cellSize + cellGap)}
                    y={cell.row * (cellSize + cellGap)}
                    width={cellSize}
                    height={cellSize}
                    rx={1.25}
                    fill={fill}
                    stroke={isPeak ? 'var(--edge-bold)' : 'none'}
                    strokeWidth={isPeak ? 0.5 : 0}
                  >
                    <title>
                      {cell.key}: {cell.count} {cell.count === 1 ? 'note' : 'notes'}
                    </title>
                  </rect>
                )
              })}
            </svg>

            <div
              className="flex items-center justify-between mt-2.5 text-[11px]"
              style={{
                fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)',
                color: 'var(--brand-text-muted)',
              }}
            >
              <span>52w ago</span>
              <div className="flex items-center gap-1.5">
                <span>Less</span>
                {['var(--raised-2)', 'var(--butter)', 'var(--peach)', 'var(--mint)', '#11152a'].map((swatch, idx) => (
                  <span
                    key={idx}
                    className="inline-block w-2.5 h-2.5 rounded-[2px]"
                    style={{
                      background: swatch,
                      border: swatch === '#11152a' ? '1px solid var(--edge-bold)' : '1px solid var(--edge)',
                    }}
                    aria-hidden="true"
                  />
                ))}
                <span>More</span>
              </div>
              <span>Today</span>
            </div>
          </section>

          {/* Year Insights 2-column bento grid */}
          <section aria-label="Year insights">
            <h2 className="eyebrow mb-2.5" style={{ color: 'var(--brand-text-muted)' }}>
              Year insights
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {/* Voice vs. Written */}
              <div
                className="glass-card p-3.5 flex flex-col justify-between gap-2.5"
                style={{ background: 'var(--raised)', borderColor: 'var(--edge)' }}
              >
                <p className="eyebrow" style={{ color: 'var(--brand-text-muted)' }}>
                  Voice vs. written
                </p>
                <div>
                  <p
                    className="text-[16px] font-semibold leading-tight"
                    style={{
                      color: 'var(--txt)',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {insights.spokenPct}% voice
                  </p>
                  <p
                    className="text-[12px] mt-1"
                    style={{
                      fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)',
                      fontVariantNumeric: 'tabular-nums',
                      color: 'var(--brand-text-muted)',
                    }}
                  >
                    {insights.spokenCount} spoken · {insights.writtenCount} written
                  </p>
                </div>
                <div
                  className="h-2 w-full rounded-full overflow-hidden flex"
                  style={{ background: 'var(--raised-2)' }}
                  aria-hidden="true"
                >
                  {insights.spokenPct > 0 && (
                    <div style={{ width: `${insights.spokenPct}%`, background: 'var(--lilac)' }} />
                  )}
                  {insights.writtenPct > 0 && (
                    <div style={{ width: `${insights.writtenPct}%`, background: 'var(--butter)' }} />
                  )}
                </div>
              </div>

              {/* Peak Month & Most Active Day */}
              <div
                className="glass-card p-3.5 flex flex-col justify-between gap-2.5"
                style={{ background: 'var(--raised)', borderColor: 'var(--edge)' }}
              >
                <p className="eyebrow" style={{ color: 'var(--brand-text-muted)' }}>
                  Peak cadence
                </p>
                <div>
                  <p className="text-[16px] font-semibold leading-tight" style={{ color: 'var(--txt)' }}>
                    {insights.peakMonth} · {insights.peakDay}
                  </p>
                  <p
                    className="text-[12px] mt-1"
                    style={{
                      fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)',
                      fontVariantNumeric: 'tabular-nums',
                      color: 'var(--brand-text-muted)',
                    }}
                  >
                    {insights.peakMonthCount} in {insights.peakMonth} · {insights.peakDayCount} on {insights.peakDay}
                  </p>
                </div>
              </div>

              {/* Top Themes / Projects */}
              <div
                className="glass-card p-3.5 flex flex-col justify-between gap-2.5"
                style={{ background: 'var(--raised)', borderColor: 'var(--edge)' }}
              >
                <p className="eyebrow" style={{ color: 'var(--brand-text-muted)' }}>
                  Top themes
                </p>
                {insights.topThemes.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {insights.topThemes.map(theme => (
                      <span
                        key={theme.label}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-[11px] font-medium max-w-full"
                        style={{
                          background: 'var(--raised-2)',
                          color: 'var(--txt)',
                          border: '1px solid var(--edge)',
                        }}
                      >
                        <span
                          className="w-2 h-2 rounded-full flex-shrink-0"
                          style={{ background: theme.color }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{theme.label}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[12px]" style={{ color: 'var(--brand-text-muted)' }}>
                    No themes tagged yet
                  </p>
                )}
              </div>

              {/* What Theseus knows about you -> /you */}
              <Link
                to="/you"
                className="glass-card p-3.5 flex flex-col justify-between gap-2.5 group transition-transform active:translate-y-[1px]"
                style={{
                  background: 'var(--raised)',
                  borderColor: 'var(--edge-bold)',
                }}
              >
                <p className="eyebrow" style={{ color: 'var(--brand-text-muted)' }}>
                  Your portrait
                </p>
                <div className="flex items-end justify-between gap-2">
                  <span className="text-[14px] font-semibold leading-snug" style={{ color: 'var(--txt)' }}>
                    What Theseus knows about you
                  </span>
                  <span
                    className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 transition-transform group-hover:translate-x-0.5"
                    style={{
                      background: '#11152a',
                      color: '#f7f3ea',
                      border: '1px solid var(--edge-bold)',
                    }}
                    aria-hidden="true"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </Link>
            </div>
          </section>

          <NoteGroups notes={lastYear} onOpen={onOpen} />
        </>
      )}
    </div>
  )
}
