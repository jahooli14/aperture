/**
 * The projects page in the owner's four stages (src/lib/projectStage.ts):
 * the one being made now, the build list (up next first), the ideas as a
 * calm grid of building blocks, and what's done, folded.
 *
 * Nothing here ranks by quietness or counts days: an idea is never "going
 * cold", and the build list waits without being nagged.
 */

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import type { Project } from '../../types'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { groupByStage, ideaLine, isUpNext, thumbnailsByProject, waitingLine } from '../../lib/projectStage'
import { nextPart } from '../../lib/projectShape'

function ActiveCard({ project }: { project: Project }) {
  const where = project.last_closeout_text?.trim() || null
  const upNext = nextPart(project.metadata)
  return (
    <Link to={`/projects/${project.id}`} className="glass-card neon-edge block p-5">
      <h3 className="card-title mb-1.5">{project.title}</h3>
      {where ? (
        <p className="text-[15px] leading-relaxed line-clamp-3" style={{ color: 'var(--brand-text-secondary)' }}>“{where}”</p>
      ) : project.description ? (
        <p className="text-[15px] leading-relaxed line-clamp-3" style={{ color: 'var(--brand-text-secondary)' }}>{project.description}</p>
      ) : null}
      {upNext && <p className="text-[13px] mt-2" style={{ color: 'var(--brand-text-muted)' }}>up next: {upNext}</p>}
    </Link>
  )
}

function BuildRow({ project }: { project: Project }) {
  const waiting = waitingLine(project)
  return (
    <Link to={`/projects/${project.id}`} className="glass-card-subtle flex items-start gap-3 p-4">
      <div className="min-w-0 flex-1">
        <h3 className="card-title line-clamp-2">{project.title}</h3>
        {project.description && (
          <p className="text-[13px] mt-1 line-clamp-1" style={{ color: 'var(--brand-text-secondary)' }}>{project.description}</p>
        )}
        {waiting && <p className="text-[13px] mt-1" style={{ color: 'var(--brand-text-muted)' }}>waiting on {waiting}</p>}
      </div>
      {isUpNext(project) && <span className="quiet-pill flex-shrink-0" data-on="true">up next</span>}
    </Link>
  )
}

function IdeaBlock({ project, thumb }: { project: Project; thumb: string | null }) {
  const line = ideaLine(project)
  return (
    <Link to={`/projects/${project.id}`} className="glass-card-subtle block overflow-hidden">
      {thumb && (
        <img src={thumb} alt="" loading="lazy" className="w-full aspect-[4/3] object-cover" />
      )}
      <div className="p-3.5">
        <h3 className="card-title line-clamp-3">{project.title}</h3>
        {line && <p className="text-[13px] mt-1.5 leading-snug line-clamp-4" style={{ color: 'var(--brand-text-secondary)' }}>{line}</p>}
      </div>
    </Link>
  )
}

function Section({ title, accent, children }: { title: string; accent: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="section-heading mb-3">{title} <span className="accent">{accent}</span></h2>
      {children}
    </section>
  )
}

export function StagedProjects({ projects, loading }: { projects: Project[]; loading?: boolean }) {
  const groups = useMemo(() => groupByStage(projects), [projects])
  const [doneOpen, setDoneOpen] = useState(false)

  // A photo on a note filed under an idea is its thumbnail.
  const memories = useMemoryStore(s => s.memories)
  useEffect(() => { void useMemoryStore.getState().fetchMemories() }, [])
  const thumbs = useMemo(() => thumbnailsByProject(memories), [memories])
  const thumbFor = (p: Project): string | null => {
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

  // Split ideas into two columns by order, so the grid stays calm and
  // uneven heights don't leave holes.
  const cols: Project[][] = [[], []]
  groups.idea.forEach((p, i) => cols[i % 2].push(p))

  return (
    <div className="space-y-10 pb-20">
      {groups.active.length > 0 && (
        <Section title="making" accent="now">
          <div className="space-y-3">
            {groups.active.map(p => <ActiveCard key={p.id} project={p} />)}
          </div>
        </Section>
      )}

      {groups.build.length > 0 && (
        <Section title="build" accent="list">
          <div className="space-y-2.5">
            {groups.build.map(p => <BuildRow key={p.id} project={p} />)}
          </div>
        </Section>
      )}

      {groups.idea.length > 0 && (
        <Section title="ideas" accent="to build on">
          <div className="flex gap-3 items-start">
            {cols.map((col, i) => (
              <div key={i} className="flex-1 min-w-0 flex flex-col gap-3">
                {col.map(p => <IdeaBlock key={p.id} project={p} thumb={thumbFor(p)} />)}
              </div>
            ))}
          </div>
        </Section>
      )}

      {groups.done.length > 0 && (
        <section>
          <button
            type="button"
            onClick={() => setDoneOpen(o => !o)}
            aria-expanded={doneOpen}
            className="w-full flex items-center justify-between text-left"
          >
            <h2 className="section-heading">done <span className="accent">({groups.done.length})</span></h2>
            <ChevronDown className="h-4 w-4 transition-transform" style={{ color: 'var(--brand-text-muted)', transform: doneOpen ? 'rotate(180deg)' : 'none' }} />
          </button>
          {doneOpen && (
            <div className="space-y-2.5 mt-3">
              {groups.done.map(p => (
                <Link key={p.id} to={`/projects/${p.id}`} className="glass-card-subtle block p-4">
                  <h3 className="card-title line-clamp-2">{p.title}</h3>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
