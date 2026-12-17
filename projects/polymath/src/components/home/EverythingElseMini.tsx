/**
 * EverythingElseMini — one swipeable row of every other "Making now" project
 * (most recently touched first) followed by every pinned "Up next" project, so
 * peripheral / slow-burn projects stay in view without getting cut off.
 */

import { useLayoutEffect, useRef, useState } from 'react'
import { useFocusProjectId, useProjectStore } from '../../stores/useProjectStore'
import { useHomeAnswerStore } from '../../stores/useHomeAnswerStore'
import { byRecency, displacedFocusProjectId } from '../../stores/focusProjectOps'
import { ProjectMiniCard } from './ProjectMiniCard'
import { buildListMeta, isUpNext, mayNag, projectStage, waitingLine } from '../../lib/projectStage'
import { rowLine } from '../../lib/rowLine'
import { UpdateSheet } from '../projects/UpdateSheet'
import type { Project } from '../../types'

function relative(dateStr?: string): string {
  if (!dateStr) return 'not started yet'
  const ms = Date.now() - new Date(dateStr).getTime()
  const days = Math.floor(ms / (1000 * 60 * 60 * 24))
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  const weeks = Math.floor(days / 7)
  if (days < 30) return weeks === 1 ? 'a week ago' : `${weeks} weeks ago`
  const months = Math.floor(days / 30)
  return months === 1 ? 'a month ago' : `${months} months ago`
}

/** Build-list things wait without a day count; ideas never sit in this row. */
const metaFor = (p: Project) => mayNag(p) ? relative(p.last_active || p.updated_at) : buildListMeta(p)

const isLiveRowEligible = (p: Project) =>
  !waitingLine(p) &&
  p.status !== 'completed' &&
  p.status !== 'abandoned' &&
  p.status !== 'archived' &&
  p.status !== 'graveyard' &&
  p.state !== 'harvested'

export function EverythingElseMini() {
  const all = useProjectStore(s => s.allProjects) ?? []
  const focusId = useFocusProjectId()
  const overrideProjectId = useHomeAnswerStore(s => s.overrideProjectId)
  const displacedId = displacedFocusProjectId(all, overrideProjectId)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  // Read fresh from the store, so the sheet sees the move an Update just wrote.
  const updating = updatingId ? all.find(p => p.id === updatingId) ?? null : null

  const recent = all
    .filter(p => p.id !== focusId && projectStage(p) === 'active' && isLiveRowEligible(p))
    .sort((a, b) => {
      if (a.id === displacedId) return -1
      if (b.id === displacedId) return 1
      return byRecency(a, b)
    })

  const shownIds = new Set(recent.map(p => p.id))
  const upNext = all
    .filter(p =>
      p.id !== focusId &&
      !shownIds.has(p.id) &&
      (p.up_next_position != null || isUpNext(p)) &&
      projectStage(p) !== 'idea' &&
      projectStage(p) !== 'done' &&
      isLiveRowEligible(p),
    )
    .sort((a, b) => (a.up_next_position ?? 99) - (b.up_next_position ?? 99))

  const rowRef = useRef<HTMLDivElement>(null)
  const cardKey = [...recent, ...upNext].map(p => p.id).join(',')
  useLayoutEffect(() => {
    if (rowRef.current) rowRef.current.scrollLeft = 0
  }, [cardKey])

  if (recent.length === 0 && upNext.length === 0) return null
  const cardWidth = 'w-[70vw] max-w-[260px]'

  return (
    <>
      <div className="section-seam mb-6" aria-hidden />
      <h2 className="section-header" style={{ margin: '0 0 10px' }}>everything <span>else</span></h2>
      <div className="space-y-3">
        <div ref={rowRef} className="shelf-fade flex items-stretch gap-3 overflow-x-auto pb-2 -mx-5 px-5 scroll-pl-5 scroll-pr-5 sm:-mx-6 sm:px-6 sm:scroll-pl-6 sm:scroll-pr-6 lg:-mx-8 lg:px-8 lg:scroll-pl-8 lg:scroll-pr-8 snap-x snap-mandatory scrollbar-hide">
          {recent.map(p => (
            <div key={p.id} className={`flex-shrink-0 ${cardWidth} snap-start flex`}>
              <ProjectMiniCard
                project={p}
                variant="glass"
                meta={metaFor(p)}
                line={rowLine(p)}
                onUpdate={() => setUpdatingId(p.id)}
              />
            </div>
          ))}
          {upNext.map(p => (
            <div key={p.id} className={`flex-shrink-0 ${cardWidth} snap-start flex`}>
              <ProjectMiniCard
                project={p}
                variant="glass"
                meta="Up next"
              />
            </div>
          ))}
        </div>
      </div>
      {updating && <UpdateSheet project={updating} onClose={() => setUpdatingId(null)} />}
    </>
  )
}
