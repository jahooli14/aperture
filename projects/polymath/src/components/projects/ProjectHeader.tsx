/**
 * The top of a project page: one pastel panel (sampled from the project's
 * photo, or from its label when it has none) holding the title, where it
 * sits, and a photo if there is one. Below it, on ink, the stage pills.
 *
 * Nothing here counts days or nags: an idea says what it is, a build-list
 * item says what it is waiting on, the active project says when it was
 * last worked on.
 */

import { useEffect, useState } from 'react'
import type { Project } from '../../types'
import { useProjectPastel, projectPhoto } from '../../hooks/useProjectPastel'
import { loadSpace } from '../../lib/projectSpace'
import { photosOf } from '../../lib/projectSpaceOps'
import { projectStage, isUpNext, waitingLine, STAGES } from '../../lib/projectStage'

/** The first photo the project has: one saved on it, else the newest on its notes. */
function useHeaderPhoto(project: Project): string | null {
  const own = projectPhoto(project)
  const [fromNotes, setFromNotes] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    setFromNotes(null)
    if (own) return
    loadSpace(project.id)
      .then(d => {
        const first = photosOf(d).find(p => p.url)
        if (alive && first?.url) setFromNotes(first.url)
      })
      .catch(() => { /* no photo is fine */ })
    return () => { alive = false }
  }, [project.id, own])
  return own ?? fromNotes
}

export function ProjectHeader({ project, lastWorked, children }: {
  project: Project
  /** A short date, shown only on the active project. */
  lastWorked: string | null
  /** Stage pills and other controls sit under the panel. */
  children?: React.ReactNode
}) {
  const photo = useHeaderPhoto(project)
  const pastel = useProjectPastel(project, photo)
  const stage = projectStage(project)
  const label = STAGES.find(s => s.id === stage)?.label ?? ''
  const waiting = stage === 'build' ? waitingLine(project) : null
  const tags = ((project.metadata?.tags as string[] | undefined) ?? []).slice(0, 2)

  return (
    <div className="mb-5">
      <div className="pastel-panel on-pastel overflow-hidden" style={{ background: pastel.bg, padding: 0 }}>
        {photo && <img src={photo} alt="" className="w-full aspect-[16/9] object-cover" />}
        <div className="p-4">
          <p className="eyebrow mb-1.5">
            {stage === 'active' ? 'Making now' : label}{tags.length > 0 && ` · ${tags.join(' · ')}`}
          </p>
          <h1 className="page-hero text-[28px] leading-tight break-words" style={{ color: pastel.ink }}>{project.title}</h1>
          {(waiting || (stage === 'build' && isUpNext(project)) || (stage === 'active' && lastWorked)) && (
            <div className="flex flex-wrap gap-2 mt-3">
              {stage === 'build' && isUpNext(project) && <span className="quiet-pill" data-on="true">Up next</span>}
              {waiting && <span className="quiet-pill" data-on="true">Waiting on {waiting}</span>}
              {stage === 'active' && lastWorked && <span className="quiet-pill" data-on="true">Last worked {lastWorked}</span>}
            </div>
          )}
        </div>
      </div>
      {children && <div className="mt-3">{children}</div>}
    </div>
  )
}
