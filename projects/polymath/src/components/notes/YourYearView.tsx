/**
 * "Your year": the single unified reflection room — what your ideas became
 * (each thing made this year beside the words it started as), the note from a year ago
 * today (when there is one), the 52-week YearLedger days-worked grid, monthly
 * postcard, compact Year Insights, your Portrait ("How you've changed" and
 * "What you keep coming back to"), and the last twelve months of notes.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { YearAgo } from '../home/YearAgo'
import { YearLedger } from '../you/YearLedger'
import { api } from '../../lib/apiClient'
import { useProjectStore } from '../../stores/useProjectStore'
import type { Memory } from '../../types'
import { isSpoken, noteDate, noteProjectId } from '../../lib/notesList'
import { labelPastel } from '../../lib/pastel'
import { NoteGroups } from './NoteGroups'
import { WhatGrew } from './WhatGrew'

const YEAR_MS = 365 * 86_400_000

interface PortraitLineRow {
  kind: string
  id: string
  title: string
  at?: string
}

interface PortraitLine {
  name: string
  rows: PortraitLineRow[]
  first?: string
  last?: string
}

interface PortraitPayload {
  portrait?: {
    lines?: PortraitLine[]
    shifts?: string[]
  } | null
}

const PORTRAIT_KIND: Record<string, string> = {
  project: 'project',
  memory: 'note',
  fragment: 'note',
  list_item: 'list',
  answer: 'your answer',
  article: 'article',
}

function formatPortraitMonth(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

export function YourYearView({ notes, onOpen }: { notes: Memory[]; onOpen: (note: Memory) => void }) {
  const projects = useProjectStore(s => s.allProjects)
  const fetchProjects = useProjectStore(s => s.fetchProjects)
  const [postcard, setPostcard] = useState<{ monthLabel: string; lines: string[] } | null>(null)

  const [portraitLines, setPortraitLines] = useState<PortraitLine[] | null>(null)
  const [portraitShifts, setPortraitShifts] = useState<string[]>([])
  const [portraitFailed, setPortraitFailed] = useState(false)
  const [portraitRefreshing, setPortraitRefreshing] = useState(false)
  const [openLine, setOpenLine] = useState<number | null>(null)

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

  const applyPortrait = useCallback((d: unknown) => {
    const p = (d as PortraitPayload)?.portrait
    setPortraitLines(p?.lines ?? [])
    setPortraitShifts(Array.isArray(p?.shifts) ? p.shifts : [])
    setPortraitFailed(false)
  }, [])

  useEffect(() => {
    let cancelled = false
    api.get('utilities?resource=portrait', { timeout: 60_000 })
      .then((d: unknown) => {
        if (cancelled) return
        applyPortrait(d)
      })
      .catch(() => {
        if (!cancelled) setPortraitFailed(true)
      })
    return () => { cancelled = true }
  }, [applyPortrait])

  const handleRefreshPortrait = useCallback(async () => {
    if (portraitRefreshing) return
    setPortraitRefreshing(true)
    setPortraitFailed(false)
    try {
      const d = await api.post('utilities?resource=portrait', {}, { timeout: 60_000 })
      applyPortrait(d)
    } catch {
      setPortraitFailed(true)
    } finally {
      setPortraitRefreshing(false)
    }
  }, [portraitRefreshing, applyPortrait])

  const lastYear = useMemo(() => {
    const cutoff = Date.now() - YEAR_MS
    return notes.filter(n => noteDate(n).getTime() >= cutoff)
  }, [notes])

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

  return (
    <div className="space-y-6">
      <WhatGrew notes={notes} projects={projects} />

      <YearAgo />

      <YearLedger />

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

      {lastYear.length > 0 && (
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
              className="glass-card p-3.5 col-span-2 flex flex-col justify-between gap-2.5"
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
          </div>
        </section>
      )}

      {/* Portrait: How you've changed */}
      {portraitShifts.length > 0 && (
        <section aria-label="How you've changed">
          <p className="eyebrow mb-2" style={{ color: 'var(--brand-text-muted)' }}>
            How you’ve changed
          </p>
          <div
            className="p-5 rounded-[14px] space-y-2.5"
            style={{
              background: 'var(--butter)',
              color: '#11152a',
              border: '1.5px solid #11152a',
              boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.25)',
            }}
          >
            {portraitShifts.map((shift, idx) => (
              <p
                key={idx}
                className="text-[15px] leading-relaxed"
                style={{ fontFamily: 'var(--brand-font-reading)' }}
              >
                {shift}
              </p>
            ))}
          </div>
        </section>
      )}

      {/* Portrait: What you keep coming back to */}
      <section aria-label="What you keep coming back to" className="space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="eyebrow mb-2" style={{ color: 'var(--brand-text-muted)' }}>
              What you keep coming back to
            </p>
            <p
              className="text-[15px] leading-relaxed"
              style={{
                fontFamily: 'var(--brand-font-reading)',
                color: 'var(--brand-text-secondary)',
              }}
            >
              An editorial dossier of the threads you return to. It reads everything you add, every night, so this fills in gently over time.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleRefreshPortrait()}
            disabled={portraitRefreshing}
            className="quiet-pill inline-flex items-center gap-1.5 flex-shrink-0"
            aria-label="Refresh portrait"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${portraitRefreshing ? 'animate-spin' : ''}`} />
            <span>{portraitRefreshing ? 'Refreshing…' : 'Refresh'}</span>
          </button>
        </div>

        {portraitFailed && (
          <div
            className="p-5 rounded-[14px] flex items-center justify-between gap-3 flex-wrap"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--edge-bold)',
              boxShadow: 'var(--shadow-offset)',
            }}
          >
            <p
              className="text-[15px]"
              style={{ fontFamily: 'var(--brand-font-reading)', color: 'var(--brand-text-secondary)' }}
            >
              Couldn&apos;t load your dossier right now. Try again in a moment.
            </p>
            <button
              type="button"
              onClick={() => void handleRefreshPortrait()}
              disabled={portraitRefreshing}
              className="quiet-pill inline-flex items-center gap-1.5"
            >
              Try again
            </button>
          </div>
        )}

        {!portraitFailed && portraitLines === null && (
          <div
            className="p-5 rounded-[14px]"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--edge-bold)',
              boxShadow: 'var(--shadow-offset)',
            }}
          >
            <p
              className="text-[15px]"
              style={{ fontFamily: 'var(--brand-font-reading)', color: 'var(--mut)' }}
            >
              Reading your notes…
            </p>
          </div>
        )}

        {!portraitFailed && portraitLines?.length === 0 && (
          <div
            className="p-5 rounded-[14px]"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--edge-bold)',
              boxShadow: 'var(--shadow-offset)',
            }}
          >
            <p
              className="text-[15px]"
              style={{ fontFamily: 'var(--brand-font-reading)', color: 'var(--brand-text-secondary)' }}
            >
              Nothing yet. Leave a few more notes and check back tomorrow.
            </p>
          </div>
        )}

        {portraitLines && portraitLines.length > 0 && (
          <div className="space-y-3.5">
            {portraitLines.map((l, i) => {
              const isOpen = openLine === i
              return (
                <div
                  key={l.name}
                  className="rounded-[14px] overflow-hidden transition-colors"
                  style={{
                    background: 'var(--raised)',
                    border: '1.5px solid var(--edge-bold)',
                    boxShadow: 'var(--shadow-offset)',
                  }}
                >
                  <button
                    type="button"
                    className="w-full text-left p-5 flex items-start justify-between gap-4 transition-colors"
                    onClick={() => setOpenLine(isOpen ? null : i)}
                    aria-expanded={isOpen}
                  >
                    <div className="min-w-0">
                      <p className="type-lead" style={{ color: 'var(--txt)' }}>{l.name}</p>
                      <p className="text-[13px] mt-1" style={{ color: 'var(--mut)' }}>
                        {l.rows.length} {l.rows.length === 1 ? 'thread' : 'threads'}
                        {l.first ? ` · since ${formatPortraitMonth(l.first)}` : ''}
                      </p>
                    </div>
                    <span
                      className="text-[16px] font-bold flex-shrink-0 mt-0.5"
                      style={{ color: 'var(--txt)' }}
                      aria-hidden
                    >
                      {isOpen ? '↑' : '→'}
                    </span>
                  </button>

                  {isOpen && (
                    <ul
                      className="px-5 pb-5 pt-3 space-y-2.5"
                      style={{ borderTop: '1px solid var(--edge)' }}
                    >
                      {l.rows.map(r => (
                        <li
                          key={r.id}
                          className="text-[15px] leading-relaxed flex items-baseline gap-2.5"
                          style={{
                            fontFamily: 'var(--brand-font-reading)',
                            color: 'var(--brand-text-secondary)',
                          }}
                        >
                          <span
                            className="eyebrow px-2 py-0.5 rounded-full flex-shrink-0"
                            style={{
                              background: 'var(--raised-2)',
                              border: '1px solid var(--edge)',
                              color: 'var(--txt)',
                            }}
                          >
                            {PORTRAIT_KIND[r.kind] ?? r.kind}
                          </span>
                          <span className="min-w-0">{r.title}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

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
        <NoteGroups notes={lastYear} onOpen={onOpen} />
      )}
    </div>
  )
}
