/**
 * EverythingElseMini — one swipeable row combining "still warm" (recently
 * touched) and "Up next" (pinned queue). Still warm first, then queue, so the
 * more immediately relevant projects come first without a swipe.
 */

import { useLayoutEffect, useRef } from 'react'
import { useFocusProjectId, useProjectStore, useRecentNonPriorityProjects, useUpNextMiniProjects } from '../../stores/useProjectStore'
import { pickFinishNext, readSkips } from '../../lib/finishNext'
import { ProjectMiniCard } from './ProjectMiniCard'
import { buildListMeta, mayNag, projectStage } from '../../lib/projectStage'
import type { Project } from '../../types'

function relative(dateStr?: string): string {
  if (!dateStr) return 'not started yet'
  const ms = Date.now() - new Date(dateStr).getTime()
  const days = Math.floor(ms / (1000 * 60 * 60 * 24))
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days}d ago`
  if (days < 30) return `${Math.floor(days / 7)}w ago`
  return `${Math.floor(days / 30)}mo ago`
}

/** Build-list things wait without a day count; ideas never sit in this row. */
const metaFor = (p: Project) => mayNag(p) ? relative(p.last_active || p.updated_at) : buildListMeta(p)

export function EverythingElseMini() {
  // The one on the "Finish next" card above isn't shown twice.
  const all = useProjectStore(s => s.allProjects)
  const focusId = useFocusProjectId()
  const finishing = pickFinishNext((all ?? []).filter(p => p.id !== focusId), readSkips())?.project.id
  const recent = useRecentNonPriorityProjects(3).filter(p => projectStage(p) !== 'idea' && p.id !== finishing).slice(0, 2)
  const upNext = useUpNextMiniProjects().filter(p => projectStage(p) !== 'idea' && p.id !== finishing).slice(0, 2)

  const rowRef = useRef<HTMLDivElement>(null)
  const cardKey = [...recent, ...upNext].map(p => p.id).join(',')
  useLayoutEffect(() => {
    if (rowRef.current) rowRef.current.scrollLeft = 0
  }, [cardKey])

  if (recent.length === 0 && upNext.length === 0) return null

  return (
    <>
      <div className="section-seam mb-6" aria-hidden />
      <h2 className="section-header" style={{ margin: '0 0 10px' }}>everything <span>else</span></h2>
      <div className="space-y-3">
        <div ref={rowRef} className="shelf-fade flex items-stretch gap-3 overflow-x-auto pb-2 -mx-5 px-5 scroll-pl-5 scroll-pr-5 sm:-mx-6 sm:px-6 sm:scroll-pl-6 sm:scroll-pr-6 lg:-mx-8 lg:px-8 lg:scroll-pl-8 lg:scroll-pr-8 snap-x snap-mandatory scrollbar-hide">
          {recent.map(p => (
            <div key={p.id} className="flex-shrink-0 w-[70vw] max-w-[260px] snap-start flex">
              <ProjectMiniCard project={p} variant="glass" meta={metaFor(p)} />
            </div>
          ))}
          {upNext.map(p => (
            <div key={p.id} className="flex-shrink-0 w-[70vw] max-w-[260px] snap-start flex">
              <ProjectMiniCard
                project={p}
                variant="glass"
                meta="Up next"
              />
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
