/**
 * Your creative timeline: replaces anonymous dots on a year grid with the
 * actual weave of projects you moved between (e.g. book → mix → painting),
 * colour-coded by each project's pastel so multi-project cross-pollination is
 * visible and rewarding. No streaks, no guilt.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../lib/apiClient'
import { shortDay } from '../../lib/yearGrid'
import { labelPastel } from '../../lib/pastel'

interface TimelineRun {
  project_id: string
  title: string
  from: string
  to: string
  days: number
}

interface Year {
  from: string; to: string; days: string[]
  projects: { project_id: string; title: string; days: number; first: string; last: string }[]
  comebacks: { project_id: string; title: string; day: string; gap: number }[]
  busiest_month: { month: string; days: number } | null
  timeline?: TimelineRun[]
  switches?: number
}

function spanLabel(from: string, to: string): string {
  if (from === to) return shortDay(from)
  return `${shortDay(from)} – ${shortDay(to)}`
}

export function YearLedger() {
  const [year, setYear] = useState<Year | null>(null)
  const [failed, setFailed] = useState(false)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    api.get(`utilities?resource=mirror&span=year&tz=${new Date().getTimezoneOffset()}`)
      .then((d: unknown) => setYear((d as { year?: Year }).year ?? null))
      .catch(() => setFailed(true))
  }, [])

  if (failed || !year) return null

  const runs = year.timeline ?? []
  const projectCount = year.projects.length
  const switches = year.switches ?? 0
  const visibleRuns = showAll ? runs : runs.slice(0, 10)
  // Chronological oldest → newest for the horizontal weave ribbon
  const ribbonRuns = [...runs].reverse()

  return (
    <section aria-label="Creative timeline" className="space-y-4">
      {runs.length === 0 ? (
        <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>
          Nothing yet. Every time you log an update or add a piece to a project, your creative weave shows up here.
        </p>
      ) : (
        <>
          <div className="space-y-1">
            <p className="eyebrow">Creative timeline</p>
            <p className="type-lead">
              {projectCount > 1 && switches > 0
                ? `${projectCount} projects woven together — ${switches} ${switches === 1 ? 'shift' : 'shifts'} between mediums.`
                : `${year.days.length} ${year.days.length === 1 ? 'day' : 'days'} making things this past year.`}
            </p>
          </div>

          {/* Horizontal colour-coded weave ribbon (oldest -> newest) */}
          {ribbonRuns.length > 1 && (
            <div
              className="flex items-stretch gap-1 h-3 w-full rounded-full overflow-hidden p-0.5"
              style={{ background: 'var(--raised)', border: '1px solid var(--edge-bold)' }}
              role="img"
              aria-label={`Weave across ${projectCount} projects`}
            >
              {ribbonRuns.map((r, i) => (
                <span
                  key={`${r.project_id}-${r.from}-${i}`}
                  title={`${r.title} (${spanLabel(r.from, r.to)})`}
                  className="h-full rounded-full"
                  style={{
                    flexGrow: Math.max(1, r.days),
                    background: labelPastel(undefined, undefined, r.title).bg,
                    border: '1px solid rgba(17, 21, 42, 0.28)',
                  }}
                />
              ))}
            </div>
          )}

          {/* Vertical chronological weave (newest first) */}
          <ol className="space-y-0 border-l-2 pl-4 ml-1.5" style={{ borderColor: 'var(--edge)' }}>
            {visibleRuns.map((run, i) => {
              const pastel = labelPastel(undefined, undefined, run.title)
              return (
                <li
                  key={`${run.project_id}-${run.from}-${i}`}
                  className="relative py-2.5 border-b last:border-b-0"
                  style={{ borderColor: 'var(--edge)' }}
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-[23px] top-4 w-3 h-3 rounded-full"
                    style={{ background: pastel.bg, border: '1.5px solid #11152a' }}
                  />
                  <Link
                    to={`/projects/${run.project_id}`}
                    className="flex items-baseline justify-between gap-3 group"
                  >
                    <span
                      className="text-[15px] font-semibold truncate group-hover:underline underline-offset-2"
                      style={{ color: 'var(--txt)' }}
                    >
                      {run.title}
                    </span>
                    <span
                      className="text-[12px] font-mono shrink-0"
                      style={{ color: 'var(--brand-text-muted)' }}
                    >
                      {spanLabel(run.from, run.to)}
                      {run.days > 1 ? ` · ${run.days}d` : ''}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ol>

          {runs.length > visibleRuns.length && (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="text-[13px] font-semibold underline underline-offset-4 min-h-[40px]"
              style={{ color: 'var(--brand-text-secondary)' }}
            >
              Show all {runs.length} chapters of your year
            </button>
          )}

          {year.comebacks.length > 0 && (
            <ul className="pt-2 space-y-1.5">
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
