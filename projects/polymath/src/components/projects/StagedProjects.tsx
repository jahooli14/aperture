/**
 * The projects page in the owner's four stages (src/lib/projectStage.ts):
 * making now, the build list (up next first, "waiting on" shown), ideas as
 * a grid of building blocks, and what's done. Every card is a flat pastel
 * sampled from the project's own photo (or its label's colour), with the
 * photo on the card when there is one.
 *
 * Nothing here ranks by quietness or counts days: an idea is never "going
 * cold", and the build list waits without being nagged.
 */

import { useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import type { Project } from '../../types'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { groupByStage, ideaLine, isUpNext, thumbnailsByProject, waitingLine } from '../../lib/projectStage'
import { nextPart } from '../../lib/projectShape'
import { useProjectPastel } from '../../hooks/useProjectPastel'
import { GraveyardSection } from './GraveyardSection'

type Thumb = string | null

function Pastel({ project, thumb, className, children }: {
  project: Project; thumb: Thumb; className: string; children: React.ReactNode
}) {
  const pastel = useProjectPastel(project, thumb)
  return (
    <Link to={`/projects/${project.id}`} className={`on-pastel block rounded-[14px] overflow-hidden ${className}`} style={{ background: pastel.bg }}>
      {children}
    </Link>
  )
}

function ActiveCard({ project, thumb }: { project: Project; thumb: Thumb }) {
  const upNext = nextPart(project.metadata)
  return (
    <Pastel project={project} thumb={thumb} className="p-4">
      <h3 className="card-title text-[24px] leading-tight">{project.title}</h3>
      {upNext && <p className="text-[15px] mt-1.5">Next: {upNext}</p>}
    </Pastel>
  )
}

function BuildCard({ project, thumb }: { project: Project; thumb: Thumb }) {
  const waiting = waitingLine(project)
  const line = ideaLine(project)
  return (
    <Pastel project={project} thumb={thumb} className="flex gap-3 p-3.5">
      {thumb && <img src={thumb} alt="" loading="lazy" className="w-[72px] h-[72px] rounded-[10px] object-cover flex-shrink-0" />}
      <div className="min-w-0 flex-1">
        <h3 className="card-title text-[19px] leading-snug line-clamp-2">{project.title}</h3>
        {line && <p className="text-[13px] mt-0.5 line-clamp-2">{line}</p>}
        {waiting && <span className="quiet-pill mt-2" data-on="true">Waiting on {waiting}</span>}
      </div>
    </Pastel>
  )
}

function IdeaBlock({ project, thumb }: { project: Project; thumb: Thumb }) {
  return (
    <Pastel project={project} thumb={thumb} className="">
      {thumb && <img src={thumb} alt="" loading="lazy" className="w-full aspect-[4/3] object-cover" />}
      <h3 className="card-title text-[17px] leading-snug line-clamp-4 p-3.5">{project.title}</h3>
    </Pastel>
  )
}

function DoneTile({ project, thumb }: { project: Project; thumb: Thumb }) {
  return (
    <Pastel project={project} thumb={thumb} className="">
      {thumb && <img src={thumb} alt="" loading="lazy" className="w-full aspect-square object-cover" />}
      <h3 className="card-title text-[15px] leading-snug line-clamp-2 p-3">{project.title}</h3>
    </Pastel>
  )
}

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20">
      <h2 className="eyebrow mb-1">{title}</h2>
      {note ? <p className="text-[13px] mb-3" style={{ color: 'var(--brand-text-muted)' }}>{note}</p> : <div className="mb-2" />}
      {children}
    </section>
  )
}

export function StagedProjects({ projects, graveyard, loading, onOpen, onRevive }: {
  projects: Project[]
  graveyard: Project[]
  loading?: boolean
  onOpen: (id: string) => void
  onRevive: (p: Project) => void
}) {
  const groups = useMemo(() => groupByStage(projects), [projects])

  // A photo on a note filed under a project is its thumbnail.
  const memories = useMemoryStore(s => s.memories)
  useEffect(() => { void useMemoryStore.getState().fetchMemories() }, [])
  const thumbs = useMemo(() => thumbnailsByProject(memories), [memories])
  const thumbFor = (p: Project): Thumb => {
    const photos = p.metadata?.photos
    return thumbs.get(p.id) ?? (Array.isArray(photos) && typeof photos[0] === 'string' ? photos[0] : null)
  }

  if (loading && projects.length === 0) {
    return <p className="py-8 text-center text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>Loading…</p>
  }
  if (projects.length === 0) {
    return (
      <div className="py-16 text-center max-w-sm mx-auto">
        <h3 className="page-hero-sm mb-3">Nothing here yet.</h3>
        <p className="meta-serif">Tap + to file an idea or start something.</p>
      </div>
    )
  }

  const upNext = groups.build.filter(isUpNext)
  const later = groups.build.filter(p => !isUpNext(p))

  return (
    <div className="space-y-9 pb-24">
      {groups.active.length > 0 && (
        <Section id="stage-active" title="Making now">
          <div className="space-y-3">{groups.active.map(p => <ActiveCard key={p.id} project={p} thumb={thumbFor(p)} />)}</div>
        </Section>
      )}

      {upNext.length > 0 && (
        <Section id="stage-build" title="Build list · up next">
          <div className="space-y-2.5">{upNext.map(p => <BuildCard key={p.id} project={p} thumb={thumbFor(p)} />)}</div>
        </Section>
      )}
      {later.length > 0 && (
        <Section id={upNext.length ? 'stage-later' : 'stage-build'} title={upNext.length ? 'Build list · later' : 'Build list'}>
          <div className="space-y-2.5">{later.map(p => <BuildCard key={p.id} project={p} thumb={thumbFor(p)} />)}</div>
        </Section>
      )}

      {groups.idea.length > 0 && (
        <Section id="stage-idea" title="Ideas · building blocks" note="Never nagged. They feed what you think about.">
          <div className="grid grid-cols-2 gap-2.5 items-start">
            {groups.idea.map(p => <IdeaBlock key={p.id} project={p} thumb={thumbFor(p)} />)}
          </div>
        </Section>
      )}

      {(groups.done.length > 0 || graveyard.length > 0) && (
        <Section id="stage-done" title="Done" note={groups.done.length ? 'Finished. They still feed your thinking.' : undefined}>
          {groups.done.length > 0 && (
            <div className="grid grid-cols-3 gap-2.5 items-start">
              {groups.done.map(p => <DoneTile key={p.id} project={p} thumb={thumbFor(p)} />)}
            </div>
          )}
          <GraveyardSection projects={graveyard} onOpen={onOpen} onRevive={onRevive} />
        </Section>
      )}
    </div>
  )
}
