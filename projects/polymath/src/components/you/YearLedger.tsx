/**
 * Your Living Creative Timeline — replaces anonymous dots on a year grid with:
 *   1. Parallel multi-project swimlanes so you can see mediums overlapping in time
 *   2. A live multi-project concurrency pulse (nudge when single-threaded, or 1-tap
 *      "Collide in a 5-min walk" when two mediums are running side by side)
 *   3. A rich chronological stream of what you actually made (titles, liner notes,
 *      thumbnails, or 1-line update glimpses) with concurrent-overlap links.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Headphones } from 'lucide-react'
import { api } from '../../lib/apiClient'
import { shortDay } from '../../lib/yearGrid'
import { labelPastel } from '../../lib/pastel'
import { MakeEpisodeLink } from '../podcast/MakeEpisodeLink'

interface TimelineOutput {
  id: string
  title: string
  note?: string | null
  kind: string
  thumb?: string | null
}

interface TimelineRun {
  project_id: string
  title: string
  from: string
  to: string
  days: number
  outputs?: TimelineOutput[]
  glimpse?: string | null
  overlapped_with?: { project_id: string; title: string }[]
}

interface SwimlaneTrack {
  project_id: string
  title: string
  days: number
  spans: { from: string; to: string; days: number }[]
}

interface Year {
  from: string; to: string; days: string[]
  projects: { project_id: string; title: string; days: number; first: string; last: string }[]
  comebacks: { project_id: string; title: string; day: string; gap: number }[]
  busiest_month: { month: string; days: number } | null
  timeline?: TimelineRun[]
  tracks?: SwimlaneTrack[]
  switches?: number
  concurrent_weeks?: number
  recent_projects?: { project_id: string; title: string; last: string }[]
}

const DAY_MS = 86_400_000
const toDayNum = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY_MS)

function spanLabel(from: string, to: string): string {
  if (from === to) return shortDay(from)
  return `${shortDay(from)} – ${shortDay(to)}`
}

const YEAR_LEDGER_CACHE_KEY = 'year-ledger:v1'

function readCachedYear(): Year | null {
  try {
    const raw = localStorage.getItem(YEAR_LEDGER_CACHE_KEY)
    return raw ? (JSON.parse(raw) as Year) : null
  } catch {
    return null
  }
}

function axisDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return shortDay(iso)
  const mon = d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })
  const yr = String(d.getUTCFullYear()).slice(-2)
  return `${mon} ’${yr}`
}

export function YearLedger() {
  const [year, setYear] = useState<Year | null>(() => readCachedYear())
  const [failed, setFailed] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [filterProjectId, setFilterProjectId] = useState<string | null>(null)
  const [brokenThumbIds, setBrokenThumbIds] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    api.get(`utilities?resource=mirror&span=year&tz=${new Date().getTimezoneOffset()}`)
      .then((d: unknown) => {
        const next = (d as { year?: Year }).year ?? null
        setYear(next)
        if (next) {
          try { localStorage.setItem(YEAR_LEDGER_CACHE_KEY, JSON.stringify(next)) } catch { /* ignore */ }
        }
      })
      .catch(() => { if (!year) setFailed(true) })
  }, [])

  const range = useMemo(() => {
    if (!year || !year.days.length) return null
    const start = toDayNum(year.days[0])
    const end = Math.max(toDayNum(year.to), start + 14)
    return { start, end, total: Math.max(1, end - start), firstLabel: axisDate(year.days[0]), endLabel: axisDate(year.to) }
  }, [year])

  if (failed || !year) return null

  const fallbackRuns: TimelineRun[] = (year.timeline && year.timeline.length > 0)
    ? year.timeline
    : year.days.length > 0
      ? year.projects
          .map(p => ({
            project_id: p.project_id,
            title: p.title,
            from: p.first || year.days[0],
            to: p.last || year.days[year.days.length - 1],
            days: p.days,
          }))
          .sort((a, b) => b.to.localeCompare(a.to))
      : []

  const fallbackTracks: SwimlaneTrack[] = (year.tracks && year.tracks.length > 0)
    ? year.tracks
    : year.days.length > 0
      ? year.projects.map(p => ({
          project_id: p.project_id,
          title: p.title,
          days: p.days,
          spans: [{
            from: p.first || year.days[0],
            to: p.last || year.days[year.days.length - 1],
            days: p.days,
          }],
        }))
      : []

  const runs = fallbackRuns
  const tracks = fallbackTracks.slice(0, 5)
  const projectCount = year.projects.length
  const concurrentWeeks = year.concurrent_weeks ?? 0
  const recent = year.recent_projects ?? []
  const filteredRuns = filterProjectId ? runs.filter(r => r.project_id === filterProjectId) : runs
  const visibleRuns = showAll ? filteredRuns : filteredRuns.slice(0, 10)

  // Suggest a second medium to dip into when the last 14 days have been single-threaded
  const secondMediumSuggestion = recent.length === 1
    ? year.projects.find(p => p.project_id !== recent[0].project_id) ?? null
    : null

  return (
    <section aria-label="Creative timeline" className="space-y-5">
      {runs.length === 0 ? (
        <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>
          Nothing yet. Every time you log an update or add a piece to a project, your creative timeline builds itself here.
        </p>
      ) : (
        <>
          {/* Header */}
          <div className="space-y-1">
            <p className="eyebrow">Creative timeline</p>
            <p className="type-lead">
              {projectCount > 1 && concurrentWeeks > 0
                ? `${projectCount} projects woven across ${concurrentWeeks} overlapping ${concurrentWeeks === 1 ? 'week' : 'weeks'}.`
                : `${year.days.length} ${year.days.length === 1 ? 'day' : 'days'} making things across ${projectCount} ${projectCount === 1 ? 'project' : 'projects'}.`}
            </p>
            <p className="text-[14px]" style={{ color: 'var(--brand-text-secondary)' }}>
              The days you made or worked on something, this past year.
            </p>
          </div>

          {/* Live Multi-Project Concurrency Pulse (breeds cross-pollinated ideas) */}
          {recent.length >= 2 ? (
            <div
              className="on-pastel rounded-2xl p-4 space-y-2.5"
              style={{
                background: 'var(--butter)',
                color: '#11152a',
                border: '1.5px solid #11152a',
                boxShadow: '3px 3px 0 #11152a',
              }}
            >
              <p className="text-[11px] font-mono font-bold uppercase tracking-wider">
                Running side by side lately
              </p>
              <p className="text-[15px] font-semibold leading-snug">
                {recent[0].title} × {recent[1].title}
              </p>
              <div className="inline-flex items-center gap-1.5">
                <Headphones size={13} aria-hidden="true" />
                <MakeEpisodeLink
                  request={{
                    mode: 'custom',
                    project_ids: [recent[0].project_id, recent[1].project_id],
                    prompt: `Collide "${recent[0].title}" and "${recent[1].title}" — both have been active side by side lately. What unexpected creative angle jumps across from one medium to the other?`,
                  }}
                  label="Make a walk episode from these two →"
                  className="text-[13px] font-bold underline underline-offset-4"
                />
              </div>
            </div>
          ) : recent.length === 1 && secondMediumSuggestion ? (
            <div
              className="rounded-2xl p-4 space-y-1.5"
              style={{ background: 'var(--raised)', border: '1.5px solid var(--edge-bold)' }}
            >
              <p className="text-[11px] font-mono uppercase tracking-wider" style={{ color: 'var(--brand-text-muted)' }}>
                Cross-pollination nudge
              </p>
              <p className="text-[14px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
                All <span className="font-semibold" style={{ color: 'var(--txt)' }}>{recent[0].title}</span> lately — dipping into{' '}
                <Link
                  to={`/projects/${secondMediumSuggestion.project_id}`}
                  className="font-semibold underline underline-offset-2"
                  style={{ color: 'var(--txt)' }}
                >
                  {secondMediumSuggestion.title}
                </Link>{' '}
                for 15 minutes often shakes loose the best ideas.
              </p>
            </div>
          ) : null}

          {/* Parallel Multi-Project Swimlanes (tap a lane to filter) */}
          {range && tracks.length > 0 && (
            <div
              className="rounded-2xl p-4 space-y-2.5"
              style={{
                background: 'var(--raised)',
                border: '1.5px solid var(--edge-bold)',
                boxShadow: 'var(--shadow-offset)',
              }}
            >
              <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider" style={{ color: 'var(--brand-text-muted)' }}>
                <span>{range.firstLabel}</span>
                {filterProjectId ? (
                  <button
                    type="button"
                    onClick={() => setFilterProjectId(null)}
                    className="underline underline-offset-2 font-semibold"
                    style={{ color: 'var(--txt)' }}
                  >
                    Show all
                  </button>
                ) : (
                  <span>Parallel tracks</span>
                )}
                <span>{range.endLabel}</span>
              </div>

              <div className="space-y-2">
                {tracks.map(track => {
                  const pastel = labelPastel(undefined, undefined, track.title)
                  const isSelected = filterProjectId === track.project_id
                  const dimmed = Boolean(filterProjectId && !isSelected)
                  return (
                    <button
                      key={track.project_id}
                      type="button"
                      onClick={() => setFilterProjectId(prev => prev === track.project_id ? null : track.project_id)}
                      aria-pressed={isSelected}
                      className="w-full text-left flex items-center gap-3 group"
                    >
                      <span
                        className="w-32 sm:w-40 shrink-0 text-[12px] font-medium truncate group-hover:underline underline-offset-2"
                        style={{ color: isSelected ? 'var(--txt)' : dimmed ? 'var(--mut)' : 'var(--brand-text-secondary)' }}
                      >
                        {track.title}
                      </span>
                      <span
                        className="relative flex-1 h-2.5 rounded-full overflow-hidden"
                        style={{ background: 'var(--brand-bg)', border: '1px solid var(--edge)' }}
                      >
                        {track.spans.map((sp, i) => {
                          const leftPct = ((toDayNum(sp.from) - range.start) / range.total) * 100
                          const widthPct = Math.max(3, ((toDayNum(sp.to) - toDayNum(sp.from) + 1) / range.total) * 100)
                          return (
                            <span
                              key={`${sp.from}-${i}`}
                              title={`${track.title}: ${spanLabel(sp.from, sp.to)}`}
                              className="absolute top-0 bottom-0 rounded-full"
                              style={{
                                left: `${Math.min(97, Math.max(0, leftPct))}%`,
                                width: `${Math.min(100 - Math.max(0, leftPct), widthPct)}%`,
                                background: dimmed ? 'var(--edge)' : pastel.bg,
                                border: '1px solid rgba(17, 21, 42, 0.32)',
                              }}
                            />
                          )
                        })}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Chronological Creative Output Stream (newest first) */}
          <ol className="space-y-0 border-l-2 pl-4 ml-1.5" style={{ borderColor: 'var(--edge)' }}>
            {visibleRuns.map((run, i) => {
              const pastel = labelPastel(undefined, undefined, run.title)
              const outputs = run.outputs ?? []
              const overlaps = run.overlapped_with ?? []
              return (
                <li
                  key={`${run.project_id}-${run.from}-${i}`}
                  className="relative py-3 border-b last:border-b-0 space-y-2"
                  style={{ borderColor: 'var(--edge)' }}
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-[23px] top-4 w-3 h-3 rounded-full"
                    style={{ background: pastel.bg, border: '1.5px solid #11152a' }}
                  />
                  <div className="flex items-baseline justify-between gap-3">
                    <Link
                      to={`/projects/${run.project_id}`}
                      className="text-[15px] font-semibold truncate hover:underline underline-offset-2"
                      style={{ color: 'var(--txt)' }}
                    >
                      {run.title}
                    </Link>
                    <span
                      className="text-[12px] font-mono shrink-0"
                      style={{ color: 'var(--brand-text-muted)' }}
                    >
                      {spanLabel(run.from, run.to)}
                      {run.days > 1 ? ` · ${run.days}d` : ''}
                    </span>
                  </div>

                  {/* Actual pieces made during this run */}
                  {outputs.length > 0 && (
                    <ul className="space-y-1.5">
                      {outputs.map(out => (
                        <li key={out.id} className="flex items-start gap-2.5">
                          {out.thumb && !brokenThumbIds.has(out.id) && (
                            <img
                              src={out.thumb}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              onError={() => setBrokenThumbIds(prev => {
                                if (prev.has(out.id)) return prev
                                const next = new Set(prev)
                                next.add(out.id)
                                return next
                              })}
                              className="h-9 w-9 rounded-md object-cover shrink-0 border mt-0.5"
                              style={{ borderColor: 'var(--edge)' }}
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-[13.5px] font-medium leading-snug" style={{ color: 'var(--txt)' }}>
                              {out.title}
                            </p>
                            {out.note && out.note !== out.title && (
                              <p className="text-[12.5px] leading-snug line-clamp-2" style={{ color: 'var(--brand-text-secondary)' }}>
                                “{out.note}”
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Note/update glimpse when no output was logged */}
                  {outputs.length === 0 && run.glimpse && (
                    <p className="text-[13px] leading-relaxed line-clamp-2" style={{ color: 'var(--brand-text-secondary)' }}>
                      “{run.glimpse}”
                    </p>
                  )}

                  {/* Concurrent overlap affordance */}
                  {overlaps.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-[12px]" style={{ color: 'var(--brand-text-muted)' }}>
                      <span>Alongside {overlaps.map(o => o.title).join(' & ')}</span>
                      <span>·</span>
                      <MakeEpisodeLink
                        request={{
                          mode: 'custom',
                          project_ids: [run.project_id, overlaps[0].project_id],
                          prompt: `Collide "${run.title}" and "${overlaps[0].title}" — these two overlapped in the same week. What creative thread connects them?`,
                        }}
                        label="Make a walk episode"
                        className="text-[12px] font-semibold underline underline-offset-2 hover:opacity-80"
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ol>

          {filteredRuns.length > visibleRuns.length && (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="text-[13px] font-semibold underline underline-offset-4 min-h-[40px]"
              style={{ color: 'var(--brand-text-secondary)' }}
            >
              Show all {filteredRuns.length} chapters
            </button>
          )}

          {year.comebacks.length > 0 && !filterProjectId && (
            <ul className="pt-1 space-y-1.5">
              {year.comebacks.map(c => (
                <li key={c.project_id + c.day} className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>
                  Returned to {c.title} on {shortDay(c.day)} after {c.gap} days away.
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
