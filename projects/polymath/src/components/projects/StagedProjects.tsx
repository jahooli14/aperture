/**
 * The projects page in the owner's four stages (src/lib/projectStage.ts):
 * making now (pastel cards), the build list (always open, plain rows), ideas
 * and done (each folded under one tap). The whole card or row opens the
 * project; the only buttons are "Put on Today" and "Make now". Moving between Up next and Later lives on the
 * project page's stage pill.
 */

import { CoverImg } from './CoverImg'
import { motion, LayoutGroup, MotionConfig } from 'framer-motion'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronDown, Leaf, Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import type { Project } from '../../types'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { useProjectStore } from '../../stores/useProjectStore'
import { useHomeAnswerStore } from '../../stores/useHomeAnswerStore'
import { api } from '../../lib/apiClient'
import { groupByStage, ideaLine, projectStage, thumbnailsByProject, waitingLine } from '../../lib/projectStage'
import { nextPart } from '../../lib/projectShape'
import { useProjectPastel } from '../../hooks/useProjectPastel'
import { useProjectCover } from '../../hooks/useProjectCover'
import { useToast } from '../ui/toast'
import { GraveyardSection } from './GraveyardSection'
import { isBuildUpNext, putOnTodayLocally } from './StagePicker'
import { ProjectIdeasHome } from '../home/ProjectIdeasHome'
import { SpotlightCard } from '../home/SpotlightCard'
import { useMoveStore } from '../../stores/useMoveStore'
import { AddMadeSheet } from '../made/AddMadeSheet'
import { unitOf } from '../made/MadeShelf'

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
        boxShadow: 'var(--shadow-offset)',
      }}
    >
      {children}
    </Link>
  )
}

// One small outlined button on a pastel card. Never more than one per card.
function CardAction({ label, icon, onPress }: { label: string; icon?: ReactNode; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={e => { e.preventDefault(); e.stopPropagation(); onPress() }}
      className="relative before:absolute before:-inset-2 before:content-[''] inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-full text-[13px] font-semibold transition-transform active:translate-x-[1px] active:translate-y-[1px]"
      style={{ background: 'rgba(255, 255, 255, 0.55)', color: 'var(--ink)', border: '1.5px solid var(--ink)' }}
    >
      {icon}
      {label}
    </button>
  )
}

// Making now is the one place colour carries meaning, so it keeps pastel cards.
function ActiveCard({ project, thumb, onPutOnToday, onDropPiece }: {
  project: Project
  thumb: Thumb
  onPutOnToday: (id: string) => void
  onDropPiece: (project: Project) => void
}) {
  const onToday = project.state === 'live' || !!project.is_priority
  const isComposting = (project.metadata as { studio_mode?: string } | null | undefined)?.studio_mode === 'composting'
  const cover = useProjectCover(project, thumb)
  const upNext = isComposting ? null : nextPart(project.metadata)
  const line = ideaLine(project)
  const unit = unitOf(project)
  return (
    <Pastel project={project} thumb={cover} className="">
      {cover && <CoverImg src={cover} frame={16 / 9} className="border-b" style={{ borderColor: 'rgba(17, 21, 42, 0.2)' }} />}
      <div className="p-4">
        <div className="flex items-center justify-between gap-2 mb-1.5 min-h-[16px]">
          {onToday ? (
            <p className="eyebrow">On Today</p>
          ) : isComposting ? (
            <p className="eyebrow inline-flex items-center gap-1"><Leaf size={11} aria-hidden="true" /> Composting</p>
          ) : <span />}
          {onToday && isComposting && (
            <span className="eyebrow inline-flex items-center gap-1"><Leaf size={11} aria-hidden="true" /> Composting</span>
          )}
        </div>
        <h3 className="card-title text-[22px] leading-tight">{project.title}</h3>
        {upNext ? (
          <p className="text-[15px] mt-1.5 font-medium">Next: {upNext}</p>
        ) : line ? (
          <p className="text-[14px] mt-1.5 line-clamp-2">{line}</p>
        ) : null}
        <div className="mt-3">
          {onToday ? (
            <CardAction
              label={`Drop ${unit ? `a ${unit}` : 'a piece'}`}
              icon={<Plus size={13} aria-hidden="true" />}
              onPress={() => onDropPiece(project)}
            />
          ) : (
            <CardAction label="Put on Today" onPress={() => onPutOnToday(project.id)} />
          )}
        </div>
      </div>
    </Pastel>
  )
}

// Everything else is a plain row: a small swatch (their photo or its colour),
// the title, one quiet line, and at most one quiet action. Dividers, no boxes.
function ProjectRow({ project, thumb, line, action }: {
  project: Project; thumb: Thumb; line?: string | null
  action?: { label: string; onPress: () => void }
}) {
  const cover = useProjectCover(project, thumb)
  const pastel = useProjectPastel(project, cover)
  return (
    <div className="flex items-center gap-3 py-3 border-b" style={{ borderColor: 'var(--edge)' }}>
      <Link to={`/projects/${project.id}`} className="flex items-center gap-3 flex-1 min-w-0 min-h-[48px]">
        <span
          className="shrink-0 w-12 h-12 rounded-[10px] overflow-hidden"
          style={{ background: pastel.bg, border: '1px solid var(--edge)' }}
          aria-hidden="true"
        >
          {cover && (
            <img
              src={cover}
              alt=""
              loading="lazy"
              decoding="async"
              onError={e => { e.currentTarget.style.display = 'none' }}
              className="w-full h-full object-cover block"
            />
          )}
        </span>
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold leading-snug line-clamp-1">{project.title}</span>
          {line && <span className="block text-[13px] line-clamp-1" style={{ color: 'var(--brand-text-muted)' }}>{line}</span>}
        </span>
      </Link>
      {action && (
        <button
          type="button"
          onClick={action.onPress}
          className="shrink-0 min-h-[44px] px-2 text-[13px] font-semibold underline underline-offset-4"
        >
          {action.label}
        </button>
      )}
    </div>
  )
}

// A folded group (Ideas, Done): one tap opens it in place.
function Fold({ id, title, count, children }: { id: string; title: string; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <section id={id} className="scroll-mt-20">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="w-full flex items-center justify-between min-h-[48px] text-left border-b"
        style={{ borderColor: 'var(--edge)' }}
      >
        <span className="eyebrow">{title} · {count}</span>
        <ChevronDown className={`h-4 w-4 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} style={{ color: 'var(--brand-text-muted)' }} />
      </button>
      {open && <div className="mt-1 mb-4">{children}</div>}
    </section>
  )
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20">
      <h2 className="eyebrow mb-3">{title}</h2>
      {children}
    </section>
  )
}

export function StagedProjects({
  projects,
  graveyard,
  loading,
  onOpen,
  onRevive,
}: {
  projects: Project[]
  graveyard: Project[]
  loading?: boolean
  onOpen: (id: string) => void
  onRevive: (p: Project) => void
}) {
  const navigate = useNavigate()
  const { addToast } = useToast()
  const groups = useMemo(() => groupByStage(projects), [projects])

  // A photo on a note filed under a project is its thumbnail.
  const memories = useMemoryStore(s => s.memories)
  useEffect(() => { void useMemoryStore.getState().fetchMemories() }, [])
  const thumbs = useMemo(() => thumbnailsByProject(memories), [memories])
  const thumbFor = (p: Project): Thumb => {
    const photos = p.metadata?.photos
    return thumbs.get(p.id) ?? (Array.isArray(photos) && typeof photos[0] === 'string' ? photos[0] : null)
  }
  // Puts it in Making now AND on Today (the big home card). Whatever was on
  // Today stays in Making now: nothing is ever dropped to the build list.
  const handlePutOnToday = async (projectId: string) => {
    const before = useProjectStore.getState()
    const prevAll = before.allProjects
    const prevProjects = before.projects
    const target = prevAll.find(p => p.id === projectId)
    useProjectStore.setState({
      allProjects: putOnTodayLocally(prevAll, projectId),
      projects: putOnTodayLocally(prevProjects, projectId),
    })
    // Today shows the live project; a stale "show this instead" would hide it.
    useHomeAnswerStore.getState().clearOverride()
    navigate('/')
    try {
      if (!target || projectStage(target) !== 'active') {
        await api.post('projects?resource=stage', { project_id: projectId, stage: 'active' })
      }
      await useMoveStore.getState().declareLive(projectId)
      void useProjectStore.getState().fetchProjects(true)
    } catch {
      useProjectStore.setState({ allProjects: prevAll, projects: prevProjects })
      addToast({ title: "Couldn't promote project", description: 'Try again in a moment.', variant: 'destructive' })
    }
  }

  const [dropProject, setDropProject] = useState<Project | null>(null)

  if (loading && projects.length === 0) {
    return <p className="py-8 text-center text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>Loading…</p>
  }
  if (projects.length === 0) {
    return (
      <div className="py-16 text-center max-w-sm mx-auto">
        <h3 className="page-hero-sm mb-3">Nothing here yet.</h3>
        <p className="meta-serif">Tap + below (or hold it to talk) to start something.</p>
      </div>
    )
  }

  const upNext = groups.build.filter(isBuildUpNext)
  const later = groups.build.filter(p => !isBuildUpNext(p))
  const makeNow = (id: string) => { void handlePutOnToday(id) }
  const rowLine = (p: Project) => { const w = waitingLine(p); return w ? `Waiting on ${w}` : ideaLine(p) }

  const doneCount = groups.done.length + graveyard.length

  return (
    <MotionConfig reducedMotion="user"><LayoutGroup>
    <div className="space-y-8">
      {groups.active.length > 0 && (
        <Section id="stage-active" title="In the studio">
          <div className={groups.active.length > 1 ? 'grid grid-cols-1 sm:grid-cols-2 gap-4' : 'space-y-4'}>
            {groups.active.map(p => (
              <Moves key={p.id} id={p.id}>
                <ActiveCard project={p} thumb={thumbFor(p)} onPutOnToday={makeNow} onDropPiece={setDropProject} />
              </Moves>
            ))}
          </div>
        </Section>
      )}

      {/* The build list is always open, never a closed fold: a project in
          Later is still a project they mean to make (owner, Dec 2026: "I've
          lost petrol stations on the project list"). */}
      {upNext.length > 0 && (
        <Section id="stage-build" title="Up next">
          {upNext.map(p => <Moves key={p.id} id={p.id}><ProjectRow project={p} thumb={thumbFor(p)} line={rowLine(p)} action={{ label: 'Make now', onPress: () => makeNow(p.id) }} /></Moves>)}
        </Section>
      )}
      {later.length > 0 && (
        <Section id={upNext.length > 0 ? 'stage-later' : 'stage-build'} title={upNext.length > 0 ? 'Later' : 'Coming up'}>
          {later.map(p => <Moves key={p.id} id={p.id}><ProjectRow project={p} thumb={thumbFor(p)} line={rowLine(p)} action={{ label: 'Make now', onPress: () => makeNow(p.id) }} /></Moves>)}
        </Section>
      )}

      {/* Ideas and Done sit together as two folded rows, not two sections. */}
      <div>
      {groups.idea.length > 0 ? (
        <Fold id="stage-idea" title="Ideas" count={groups.idea.length}>
          {groups.idea.map(p => <Moves key={p.id} id={p.id}><ProjectRow project={p} thumb={thumbFor(p)} /></Moves>)}
          <div className="pt-6">
            <SpotlightCard />
          </div>
        </Fold>
      ) : null}

      {doneCount > 0 && (
        <Fold id="stage-done" title="Done" count={doneCount}>
          {groups.done.map(p => <Moves key={p.id} id={p.id}><ProjectRow project={p} thumb={thumbFor(p)} /></Moves>)}
          <GraveyardSection projects={graveyard} onOpen={onOpen} onRevive={onRevive} />
        </Fold>
      )}
      </div>

      {/* "Suggest a project" stays in sight, never inside a fold. */}
      <section id="stage-suggest" className="scroll-mt-20">
        <ProjectIdeasHome />
      </section>
    </div>
    {dropProject && (
      <AddMadeSheet
        projectId={dropProject.id}
        projectTitle={dropProject.title}
        unit={unitOf(dropProject)}
        onAdded={() => {
          window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: dropProject.id } }))
        }}
        onClose={() => setDropProject(null)}
      />
    )}
    </LayoutGroup></MotionConfig>
  )
}

/** A card that glides to its new place when its stage changes (owner,
 *  Dec 2026: "there should be animations when the status changes"). Same
 *  id across sections, so Up next -> Later moves rather than blinks. */
function Moves({ id, children }: { id: string; children: ReactNode }) {
  return (
    <motion.div layout="position" layoutId={`project-${id}`} transition={{ type: 'spring', stiffness: 420, damping: 38 }}>
      {children}
    </motion.div>
  )
}
