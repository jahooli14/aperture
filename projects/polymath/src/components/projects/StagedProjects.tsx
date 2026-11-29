/**
 * The projects page in the owner's four stages (src/lib/projectStage.ts):
 * making now (photo-forward hero card), the build list (Card Stack in All view),
 * ideas / building blocks (Card Stack in All view), and what's done (Card Stack
 * in All view). Every card is a flat pastel sampled from the project's own photo
 * (or its label's colour), with tactile Risograph Studio Print framing and zero
 * left-edge colour stripes.
 */

import { useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import type { Project } from '../../types'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { groupByStage, ideaLine, isUpNext, thumbnailsByProject, waitingLine } from '../../lib/projectStage'
import { nextPart } from '../../lib/projectShape'
import { useProjectPastel } from '../../hooks/useProjectPastel'
import { CardStack } from '../ui/CardStack'
import { GraveyardSection } from './GraveyardSection'

export type ProjectStageFilter = 'all' | 'active' | 'build' | 'idea' | 'done'

type Thumb = string | null

function Pastel({ project, thumb, className, children }: {
  project: Project; thumb: Thumb; className: string; children: React.ReactNode
}) {
  const pastel = useProjectPastel(project, thumb)
  return (
    <Link
      to={`/projects/${project.id}`}
      className={`on-pastel block rounded-[14px] overflow-hidden transition-transform duration-150 active:translate-x-[1.5px] active:translate-y-[1.5px] ${className}`}
      style={{
        background: pastel.bg,
        border: '1.5px solid var(--ink)',
        boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.32)',
      }}
    >
      {children}
    </Link>
  )
}

function RisographPrintMotif() {
  return (
    <div
      className="w-full h-24 relative overflow-hidden border-b flex items-center justify-between px-4"
      style={{
        borderColor: 'rgba(17, 21, 42, 0.2)',
        background: 'rgba(255, 255, 255, 0.24)',
      }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 220 72" className="w-full h-full max-w-[240px]" fill="none">
        <circle cx="44" cy="36" r="24" stroke="#11152a" strokeWidth="1.5" strokeDasharray="3 3" />
        <circle cx="72" cy="36" r="24" stroke="#11152a" strokeWidth="1.5" />
        <circle cx="58" cy="36" r="9" fill="#11152a" fillOpacity="0.14" />
        <path
          d="M112 44 C128 22, 144 52, 160 28 C176 8, 192 48, 208 26"
          stroke="#11152a"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M112 56 C128 34, 144 64, 160 40 C176 20, 192 60, 208 38"
          stroke="#11152a"
          strokeWidth="1.2"
          strokeOpacity="0.45"
          strokeLinecap="round"
        />
      </svg>
      <span
        className="text-[10px] uppercase tracking-[0.14em] px-2 py-0.5 rounded-full"
        style={{
          fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)',
          background: 'rgba(17, 21, 42, 0.1)',
          color: '#11152a',
        }}
      >
        STUDIO
      </span>
    </div>
  )
}

function ActiveCard({ project, thumb }: { project: Project; thumb: Thumb }) {
  const upNext = nextPart(project.metadata)
  const line = ideaLine(project)
  return (
    <Pastel project={project} thumb={thumb} className="">
      {thumb ? (
        <img src={thumb} alt="" loading="lazy" className="w-full aspect-[16/9] object-cover border-b" style={{ borderColor: 'rgba(17, 21, 42, 0.2)' }} />
      ) : (
        <RisographPrintMotif />
      )}
      <div className="p-4">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span
            className="text-[11px] font-medium uppercase tracking-[0.12em]"
            style={{ fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)', color: 'rgba(17, 21, 42, 0.72)' }}
          >
            Making now
          </span>
          <span
            className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
            style={{ background: 'var(--ink)', color: 'var(--txt)' }}
            aria-hidden="true"
          >
            <ArrowRight className="w-4 h-4" />
          </span>
        </div>
        <h3 className="card-title text-[24px] leading-tight">{project.title}</h3>
        {upNext ? (
          <p className="text-[15px] mt-1.5 font-medium">Next: {upNext}</p>
        ) : line ? (
          <p className="text-[14px] mt-1.5 line-clamp-2">{line}</p>
        ) : null}
      </div>
    </Pastel>
  )
}

function BuildCard({ project, thumb }: { project: Project; thumb: Thumb }) {
  const waiting = waitingLine(project)
  const line = ideaLine(project)
  return (
    <Pastel project={project} thumb={thumb} className="flex items-center gap-3 p-3.5">
      {thumb && <img src={thumb} alt="" loading="lazy" className="w-[72px] h-[72px] rounded-[10px] object-cover flex-shrink-0" />}
      <div className="min-w-0 flex-1">
        <h3 className="card-title text-[19px] leading-snug line-clamp-2">{project.title}</h3>
        {line && <p className="text-[13px] mt-0.5 line-clamp-2">{line}</p>}
        {waiting && <span className="quiet-pill mt-2" data-on="true">Waiting on {waiting}</span>}
      </div>
      <span
        className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0"
        style={{ background: 'rgba(17, 21, 42, 0.12)', color: 'var(--ink)' }}
        aria-hidden="true"
      >
        <ArrowRight className="w-3.5 h-3.5" />
      </span>
    </Pastel>
  )
}

function IdeaBlock({ project, thumb }: { project: Project; thumb: Thumb }) {
  return (
    <Pastel project={project} thumb={thumb} className="">
      {thumb && <img src={thumb} alt="" loading="lazy" className="w-full aspect-[4/3] object-cover border-b" style={{ borderColor: 'rgba(17, 21, 42, 0.15)' }} />}
      <div className="p-3.5 flex items-start justify-between gap-2">
        <h3 className="card-title text-[17px] leading-snug line-clamp-4">{project.title}</h3>
        <span
          className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5"
          style={{ background: 'rgba(17, 21, 42, 0.12)', color: 'var(--ink)' }}
          aria-hidden="true"
        >
          <ArrowRight className="w-3 h-3" />
        </span>
      </div>
    </Pastel>
  )
}

function DoneTile({ project, thumb }: { project: Project; thumb: Thumb }) {
  return (
    <Pastel project={project} thumb={thumb} className="">
      {thumb && <img src={thumb} alt="" loading="lazy" className="w-full aspect-square object-cover border-b" style={{ borderColor: 'rgba(17, 21, 42, 0.15)' }} />}
      <div className="p-3 flex items-start justify-between gap-1.5">
        <h3 className="card-title text-[15px] leading-snug line-clamp-2">{project.title}</h3>
        <ArrowRight className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 opacity-60" aria-hidden="true" />
      </div>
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

export function StagedProjects({
  projects,
  graveyard,
  loading,
  stageFilter = 'all',
  onOpen,
  onRevive,
}: {
  projects: Project[]
  graveyard: Project[]
  loading?: boolean
  stageFilter?: ProjectStageFilter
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

  const renderBuildContent = () => (
    <div className="space-y-6">
      {upNext.length > 0 && (
        <div>
          <h3 className="eyebrow mb-2">Up next</h3>
          <div className="space-y-2.5">
            {upNext.map(p => <BuildCard key={p.id} project={p} thumb={thumbFor(p)} />)}
          </div>
        </div>
      )}
      {later.length > 0 && (
        <div>
          {upNext.length > 0 && <h3 className="eyebrow mb-2">Later</h3>}
          <div className="space-y-2.5">
            {later.map(p => <BuildCard key={p.id} project={p} thumb={thumbFor(p)} />)}
          </div>
        </div>
      )}
    </div>
  )

  const renderIdeasContent = () => (
    <div className="grid grid-cols-2 gap-2.5 items-start">
      {groups.idea.map(p => <IdeaBlock key={p.id} project={p} thumb={thumbFor(p)} />)}
    </div>
  )

  const renderDoneContent = () => (
    <div className="space-y-6">
      {groups.done.length > 0 && (
        <div className="grid grid-cols-3 gap-2.5 items-start">
          {groups.done.map(p => <DoneTile key={p.id} project={p} thumb={thumbFor(p)} />)}
        </div>
      )}
      <GraveyardSection projects={graveyard} onOpen={onOpen} onRevive={onRevive} />
    </div>
  )

  const buildSummary = groups.build.slice(0, 3).map(p => p.title).join(', ')
  const ideasSummary = groups.idea.slice(0, 3).map(p => p.title).join(', ')
  const doneCount = groups.done.length + graveyard.length
  const doneSummary = [...groups.done, ...graveyard].slice(0, 3).map(p => p.title).join(', ')

  return (
    <div className="space-y-7 pb-24">
      {(stageFilter === 'all' || stageFilter === 'active') && groups.active.length > 0 && (
        <Section id="stage-active" title="Making now">
          <div className="space-y-3">{groups.active.map(p => <ActiveCard key={p.id} project={p} thumb={thumbFor(p)} />)}</div>
        </Section>
      )}

      {stageFilter === 'all' ? (
        <>
          {groups.build.length > 0 && (
            <section id="stage-build" className="scroll-mt-20">
              <CardStack
                eyebrow="Project stack"
                title="Build list"
                subtitle={buildSummary}
                count={groups.build.length}
                accent="mint"
                preview={
                  upNext.length > 0 ? (
                    <span
                      className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold"
                      style={{ background: 'rgba(17, 21, 42, 0.12)', color: 'var(--ink)' }}
                    >
                      {upNext.length} up next
                    </span>
                  ) : undefined
                }
              >
                {renderBuildContent()}
              </CardStack>
            </section>
          )}

          {groups.idea.length > 0 && (
            <section id="stage-idea" className="scroll-mt-20">
              <CardStack
                eyebrow="Building blocks"
                title="Ideas"
                subtitle={ideasSummary}
                count={groups.idea.length}
                accent="lilac"
              >
                <p className="text-[13px] mb-3" style={{ color: 'var(--brand-text-muted)' }}>
                  Never nagged. They feed what you think about.
                </p>
                {renderIdeasContent()}
              </CardStack>
            </section>
          )}

          {doneCount > 0 && (
            <section id="stage-done" className="scroll-mt-20">
              <CardStack
                eyebrow="Archive"
                title="Done"
                subtitle={doneSummary}
                count={doneCount}
                accent="butter"
              >
                {groups.done.length > 0 && (
                  <p className="text-[13px] mb-3" style={{ color: 'var(--brand-text-muted)' }}>
                    Finished. They still feed your thinking.
                  </p>
                )}
                {renderDoneContent()}
              </CardStack>
            </section>
          )}
        </>
      ) : (
        <>
          {stageFilter === 'build' && groups.build.length > 0 && (
            <Section id="stage-build" title="Build list">
              {renderBuildContent()}
            </Section>
          )}

          {stageFilter === 'idea' && groups.idea.length > 0 && (
            <Section id="stage-idea" title="Ideas · building blocks" note="Never nagged. They feed what you think about.">
              {renderIdeasContent()}
            </Section>
          )}

          {stageFilter === 'done' && doneCount > 0 && (
            <Section id="stage-done" title="Done" note={groups.done.length ? 'Finished. They still feed your thinking.' : undefined}>
              {renderDoneContent()}
            </Section>
          )}
        </>
      )}
    </div>
  )
}
