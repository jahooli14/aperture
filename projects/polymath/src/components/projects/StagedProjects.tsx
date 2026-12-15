/**
 * The projects page in the owner's four stages (src/lib/projectStage.ts):
 * making now (photo-forward hero card), the build list (Card Stack in All view),
 * ideas / building blocks (Card Stack in All view), and what's done (Card Stack
 * in All view). Every card is a flat pastel sampled from the project's own photo
 * (or its label's colour), with tactile Risograph Studio Print framing and zero
 * left-edge colour stripes.
 */

import { CoverImg } from './CoverImg'
import { motion, LayoutGroup, MotionConfig } from 'framer-motion'
import { useEffect, useMemo, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, ArrowUp } from 'lucide-react'
import type { Project } from '../../types'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { useProjectStore } from '../../stores/useProjectStore'
import { useHomeAnswerStore } from '../../stores/useHomeAnswerStore'
import { api } from '../../lib/apiClient'
import { groupByStage, ideaLine, projectStage, thumbnailsByProject, waitingLine } from '../../lib/projectStage'
import { nextPart } from '../../lib/projectShape'
import { useProjectPastel } from '../../hooks/useProjectPastel'
import { useProjectCover } from '../../hooks/useProjectCover'
import { CardStack } from '../ui/CardStack'
import { useToast } from '../ui/toast'
import { GraveyardSection } from './GraveyardSection'
import { isBuildUpNext, putOnTodayLocally, unpinUpNext } from './StagePicker'
import { ProjectIdeasHome } from '../home/ProjectIdeasHome'
import { SpotlightCard } from '../home/SpotlightCard'
import { useMoveStore } from '../../stores/useMoveStore'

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

type MediumKind = 'painting' | 'woodwork' | 'audio' | 'writing' | 'studio'

const MEDIUM_LABEL: Record<MediumKind, string> = {
  painting: 'PAINTING',
  woodwork: 'WOODWORK',
  audio: 'AUDIO',
  writing: 'WRITING',
  studio: 'STUDIO',
}

function inferProjectMedium(project: Project): { kind: MediumKind; label: string } {
  const tags = Array.isArray(project.metadata?.tags) ? project.metadata.tags.join(' ') : ''
  const haystack = `${project.title} ${tags} ${project.description ?? ''} ${project.type ?? ''}`.toLowerCase()
  let kind: MediumKind = 'studio'
  if (/\b(paint|painting|canvas|glass|colou?r|brush|qr|mural|sketch|print|drawing)\b/.test(haystack)) {
    kind = 'painting'
  } else if (/\b(wood|woodwork|table|willow|oak|timber|toy|carve|joinery|shelf|furniture|lathe)\b/.test(haystack)) {
    kind = 'woodwork'
  } else if (/\b(audio|dj|mix|music|sound|podcast|synth|track|vinyl|beat|mixtape)\b/.test(haystack)) {
    kind = 'audio'
  } else if (/\b(writ|writing|essay|book|zine|journal|poem|story|letter|notes?)\b/.test(haystack)) {
    kind = 'writing'
  }
  return { kind, label: MEDIUM_LABEL[kind] }
}

function MediumSvg({ kind }: { kind: MediumKind }) {
  switch (kind) {
    case 'painting':
      return (
        <svg viewBox="0 0 220 72" className="w-full h-full max-w-[230px]" fill="none">
          <rect x="20" y="14" width="54" height="44" rx="4" stroke="#11152a" strokeWidth="1.6" />
          <rect x="26" y="20" width="42" height="24" rx="2" stroke="#11152a" strokeWidth="1.2" strokeDasharray="3 2.5" />
          <circle cx="56" cy="29" r="5" fill="#11152a" fillOpacity="0.18" stroke="#11152a" strokeWidth="1.2" />
          <path d="M98 48 C118 24, 140 54, 162 24 C174 10, 192 34, 206 20" stroke="#11152a" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="122" cy="22" r="6" fill="#11152a" fillOpacity="0.14" />
          <circle cx="182" cy="48" r="8" stroke="#11152a" strokeWidth="1.3" strokeDasharray="2 3" />
        </svg>
      )
    case 'woodwork':
      return (
        <svg viewBox="0 0 220 72" className="w-full h-full max-w-[230px]" fill="none">
          <circle cx="48" cy="36" r="22" stroke="#11152a" strokeWidth="1.5" />
          <circle cx="48" cy="36" r="14" stroke="#11152a" strokeWidth="1.2" strokeDasharray="4 3" />
          <circle cx="48" cy="36" r="6" fill="#11152a" fillOpacity="0.16" stroke="#11152a" strokeWidth="1.2" />
          <path d="M92 24 H196 M92 36 H184 M92 48 H202" stroke="#11152a" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M126 16 V56 M166 16 V56" stroke="#11152a" strokeWidth="1.2" strokeDasharray="3 3" strokeOpacity="0.6" />
        </svg>
      )
    case 'audio':
      return (
        <svg viewBox="0 0 220 72" className="w-full h-full max-w-[230px]" fill="none">
          <circle cx="46" cy="36" r="22" stroke="#11152a" strokeWidth="1.6" />
          <circle cx="46" cy="36" r="11" stroke="#11152a" strokeWidth="1.2" strokeDasharray="3 2.5" />
          <circle cx="46" cy="36" r="3.5" fill="#11152a" />
          <path d="M94 36 V36 M106 24 V48 M118 16 V56 M130 28 V44 M142 18 V54 M154 26 V46 M166 20 V52 M178 30 V42 M190 22 V50" stroke="#11152a" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      )
    case 'writing':
      return (
        <svg viewBox="0 0 220 72" className="w-full h-full max-w-[230px]" fill="none">
          <rect x="22" y="14" width="60" height="44" rx="5" stroke="#11152a" strokeWidth="1.5" />
          <path d="M32 26 H72 M32 35 H66 M32 44 H58" stroke="#11152a" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M112 50 L144 18 L156 30 L124 62 L108 64 Z" stroke="#11152a" strokeWidth="1.5" fill="#11152a" fillOpacity="0.1" />
          <path d="M168 38 C178 24, 192 48, 206 32" stroke="#11152a" strokeWidth="1.5" strokeDasharray="3 3" strokeLinecap="round" />
        </svg>
      )
    default:
      return (
        <svg viewBox="0 0 220 72" className="w-full h-full max-w-[230px]" fill="none">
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
      )
  }
}

function MediumRisographMotif({ medium, label, compact = false }: { medium: MediumKind; label: string; compact?: boolean }) {
  return (
    <div
      className={`w-full ${compact ? 'h-20' : 'h-24'} relative overflow-hidden border-b flex items-center justify-between px-4`}
      style={{
        borderColor: 'rgba(17, 21, 42, 0.2)',
        background: 'rgba(255, 255, 255, 0.24)',
      }}
      aria-hidden="true"
    >
      <MediumSvg kind={medium} />
      <span
        className="text-[10px] uppercase tracking-[0.14em] px-2 py-0.5 rounded-full flex-shrink-0"
        style={{
          fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)',
          background: 'rgba(17, 21, 42, 0.1)',
          color: '#11152a',
        }}
      >
        {label}
      </span>
    </div>
  )
}

function ActiveCard({ project, thumb, onPutOnToday }: { project: Project; thumb: Thumb; onPutOnToday: (id: string) => void }) {
  const onToday = project.state === 'live' || !!project.is_priority
  const cover = useProjectCover(project, thumb)
  const upNext = nextPart(project.metadata)
  const line = ideaLine(project)
  const medium = inferProjectMedium(project)
  return (
    <Pastel project={project} thumb={cover} className="">
      {cover ? (
        <CoverImg src={cover} frame={16 / 9} className="border-b" style={{ borderColor: 'rgba(17, 21, 42, 0.2)' }} />
      ) : (
        <MediumRisographMotif medium={medium.kind} label={medium.label} />
      )}
      <div className="p-4">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span
            className="text-[11px] font-medium uppercase tracking-[0.12em]"
            style={{ fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)', color: 'rgba(17, 21, 42, 0.72)' }}
          >
            {onToday ? 'On Today' : 'Making now'}
          </span>
          <span
            className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
            style={{ background: '#11152a', color: '#f7f3ea' }}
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
        {!onToday && (
          <button
            type="button"
            onClick={e => { e.preventDefault(); e.stopPropagation(); onPutOnToday(project.id) }}
            className="mt-3 inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-full text-[13px] font-semibold"
            style={{ background: 'rgba(255, 255, 255, 0.5)', color: 'var(--ink)', border: '1.5px solid var(--ink)', boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.28)' }}
          >
            Put on Today
          </button>
        )}
      </div>
    </Pastel>
  )
}

function BuildCard({
  project,
  thumb,
  pinned = false,
  onToggleUpNext,
  onPutOnToday,
}: {
  project: Project
  thumb: Thumb
  pinned?: boolean
  onToggleUpNext: (projectId: string) => void
  onPutOnToday?: (projectId: string) => void
}) {
  const cover = useProjectCover(project, thumb)
  const waiting = waitingLine(project)
  const line = ideaLine(project)
  const medium = inferProjectMedium(project)

  return (
    <Pastel project={project} thumb={cover} className="flex flex-col h-full">
      <div className="relative">
        {cover ? (
          <CoverImg src={cover} frame={4 / 3} className="border-b" style={{ borderColor: 'rgba(17, 21, 42, 0.2)' }} />
        ) : (
          <div
            className="w-full aspect-[4/3] relative overflow-hidden border-b flex items-center justify-center px-3"
            style={{
              borderColor: 'rgba(17, 21, 42, 0.2)',
              background: 'rgba(255, 255, 255, 0.24)',
            }}
            aria-hidden="true"
          >
            <MediumSvg kind={medium.kind} />
          </div>
        )}
        {pinned && (
          <span
            className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-[0.08em]"
            style={{
              background: '#11152a',
              color: '#f7f3ea',
              boxShadow: '1.5px 1.5px 0 rgba(17, 21, 42, 0.28)',
            }}
          >
            Up next
          </span>
        )}
      </div>

      <div className="p-3 flex flex-col justify-between gap-2.5 flex-1">
        <div>
          <div className="flex items-center justify-between gap-1.5 mb-1">
            <span
              className="text-[10px] font-medium uppercase tracking-[0.1em] truncate"
              style={{
                fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)',
                color: 'rgba(17, 21, 42, 0.72)',
              }}
            >
              {medium.label}
            </span>
            <span
              className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0"
              style={{ background: 'rgba(17, 21, 42, 0.12)', color: 'var(--ink)' }}
              aria-hidden="true"
            >
              <ArrowRight className="w-3 h-3" />
            </span>
          </div>

          <h3 className="card-title text-[16px] leading-snug line-clamp-2">{project.title}</h3>
          {line && (
            <p className="text-[12.5px] mt-1 line-clamp-2 leading-snug opacity-80">
              {line}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
          {waiting ? (
            <span
              className="text-[11px] font-medium px-2 py-0.5 rounded-full truncate max-w-full"
              style={{ background: 'rgba(17, 21, 42, 0.1)', color: '#11152a' }}
            >
              Waiting on {waiting}
            </span>
          ) : null}

          <div className="flex items-center gap-1.5 ml-auto">
            {pinned ? (
              <>
                <button
                  type="button"
                  onClick={e => {
                    e.preventDefault()
                    e.stopPropagation()
                    onToggleUpNext(project.id)
                  }}
                  className="px-2 min-h-[28px] rounded-full text-[11px] font-medium relative before:absolute before:-inset-2 before:content-['']"
                  style={{
                    background: 'rgba(17, 21, 42, 0.1)',
                    color: '#11152a',
                  }}
                  title="Move to Later"
                >
                  Later
                </button>
                {onPutOnToday && (
                  <button
                    type="button"
                    onClick={e => {
                      e.preventDefault()
                      e.stopPropagation()
                      onPutOnToday(project.id)
                    }}
                    className="relative before:absolute before:-inset-2 before:content-[''] inline-flex items-center px-2.5 min-h-[28px] rounded-full text-[11px] font-semibold transition-transform active:translate-x-[1px] active:translate-y-[1px]"
                    style={{
                      background: 'rgba(255, 255, 255, 0.55)',
                      color: 'var(--ink)',
                      border: '1.5px solid var(--ink)',
                      boxShadow: '1.5px 1.5px 0 rgba(17, 21, 42, 0.24)',
                    }}
                    title="Promote to Making now and focus on Today"
                  >
                    Make now
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={e => {
                  e.preventDefault()
                  e.stopPropagation()
                  onToggleUpNext(project.id)
                }}
                className="relative inline-flex items-center gap-1 px-2.5 min-h-[28px] rounded-full text-[11px] font-semibold before:absolute before:-inset-2 before:content-['']"
                style={{
                  background: 'rgba(255, 255, 255, 0.5)',
                  color: 'var(--ink)',
                  border: '1px solid rgba(17, 21, 42, 0.35)',
                }}
                title="Move to Up next"
              >
                <ArrowUp className="w-3 h-3" /> Up next
              </button>
            )}
          </div>
        </div>
      </div>
    </Pastel>
  )
}

// Every tile is the same size (owner, 10 Dec 2026): the same picture box,
// with or without a photo, and a title area three lines tall.
function IdeaBlock({ project, thumb }: { project: Project; thumb: Thumb }) {
  const cover = useProjectCover(project, thumb)
  const medium = inferProjectMedium(project)
  return (
    <Pastel project={project} thumb={cover} className="flex flex-col h-full">
      {cover ? (
        <CoverImg src={cover} frame={4 / 3} className="border-b" style={{ borderColor: 'rgba(17, 21, 42, 0.15)' }} />
      ) : (
        <div className="w-full aspect-[4/3] overflow-hidden border-b flex items-center justify-center px-3" style={{ borderColor: 'rgba(17, 21, 42, 0.15)', background: 'rgba(255, 255, 255, 0.24)' }} aria-hidden="true">
          <MediumSvg kind={medium.kind} />
        </div>
      )}
      <div className="p-3 flex items-start justify-between gap-2 flex-1">
        <h3 className="card-title text-[15px] leading-snug line-clamp-3 min-h-[3.9em]">{project.title}</h3>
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
    <Pastel project={project} thumb={thumb} className="flex flex-col h-full">
      {thumb
        ? <img src={thumb} alt="" loading="lazy" className="w-full aspect-square object-cover border-b block" style={{ borderColor: 'rgba(17, 21, 42, 0.15)' }} />
        : <div className="w-full aspect-square border-b" style={{ borderColor: 'rgba(17, 21, 42, 0.15)', background: 'rgba(255, 255, 255, 0.24)' }} aria-hidden="true" />}
      <div className="p-3 flex items-start justify-between gap-1.5 flex-1">
        <h3 className="card-title text-[14px] leading-snug line-clamp-2 min-h-[2.6em]">{project.title}</h3>
        <ArrowRight className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 opacity-60" aria-hidden="true" />
      </div>
    </Pastel>
  )
}

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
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
      void useProjectStore.getState().fetchProjects()
    } catch {
      useProjectStore.setState({ allProjects: prevAll, projects: prevProjects })
      addToast({ title: "Couldn't promote project", description: 'Try again in a moment.', variant: 'destructive' })
    }
  }

  if (loading && projects.length === 0) {
    return <p className="py-8 text-center text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>Loading…</p>
  }
  if (projects.length === 0) {
    return (
      <div className="py-16 text-center max-w-sm mx-auto">
        <h3 className="page-hero-sm mb-3">Nothing here yet.</h3>
        <p className="meta-serif">Tap + New above, or tap + below (or hold it to talk) to start something.</p>
      </div>
    )
  }

  const upNext = groups.build.filter(isBuildUpNext)
  const later = groups.build.filter(p => !isBuildUpNext(p))

  const handleToggleUpNext = async (projectId: string) => {
    try {
      const target = projects.find(p => p.id === projectId)
      if (target && target.up_next_position == null && isBuildUpNext(target)) {
        await unpinUpNext(projectId)
        return
      }
      await useProjectStore.getState().setUpNext(projectId)
    } catch (err: any) {
      const isCapReached = err?.code === 'up_next_cap_reached'
        || (typeof err?.message === 'string' && err.message.toLowerCase().includes('up next'))
      addToast({
        title: isCapReached ? 'Up next is full (max 3)' : "Couldn't move that",
        description: isCapReached ? 'Move one to Later first.' : 'Try again in a moment.',
        variant: 'destructive',
      })
    }
  }

  const renderBuildContent = () => (
    <div className="space-y-5">
      {upNext.length > 0 && (
        <div>
          <h3 className="eyebrow mb-2.5">Up next</h3>
          <div className="grid grid-cols-2 gap-3">
            {upNext.map(p => (
              <Moves key={p.id} id={p.id}><BuildCard
                key={p.id}
                project={p}
                thumb={thumbFor(p)}
                pinned
                onToggleUpNext={handleToggleUpNext}
                onPutOnToday={id => { void handlePutOnToday(id) }}
              /></Moves>
            ))}
          </div>
        </div>
      )}
      {later.length > 0 && (
        <div>
          {upNext.length > 0 && <h3 className="eyebrow mb-2.5">Later</h3>}
          <div className="grid grid-cols-2 gap-3">
            {later.map(p => (
              <Moves key={p.id} id={p.id}><BuildCard
                key={p.id}
                project={p}
                thumb={thumbFor(p)}
                onToggleUpNext={handleToggleUpNext}
              /></Moves>
            ))}
          </div>
        </div>
      )}
    </div>
  )

  const renderIdeasContent = () => (
    <div className="space-y-4">
      {groups.idea.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5">
          {groups.idea.map(p => <Moves key={p.id} id={p.id}><IdeaBlock project={p} thumb={thumbFor(p)} /></Moves>)}
        </div>
      )}
      <SpotlightCard />
      <div className="pt-2 border-t" style={{ borderColor: 'var(--edge)' }}>
        <ProjectIdeasHome />
      </div>
    </div>
  )

  const renderDoneContent = () => (
    <div className="space-y-6">
      {groups.done.length > 0 && (
        <div className="grid grid-cols-3 gap-2.5">
          {groups.done.map(p => <Moves key={p.id} id={p.id}><DoneTile project={p} thumb={thumbFor(p)} /></Moves>)}
        </div>
      )}
      <GraveyardSection projects={graveyard} onOpen={onOpen} onRevive={onRevive} />
    </div>
  )

  const ideasSummary = groups.idea.slice(0, 3).map(p => p.title).join(', ')
  const doneCount = groups.done.length + graveyard.length
  const doneSummary = [...groups.done, ...graveyard].slice(0, 3).map(p => p.title).join(', ')

  return (
    <MotionConfig reducedMotion="user"><LayoutGroup>
    <div className="space-y-7 pb-24">
      {(stageFilter === 'all' || stageFilter === 'active') && groups.active.length > 0 && (
        <Section id="stage-active" title="Making now" note={groups.active.length > 1 ? 'Everything you’re making. One is on Today, the big card on your home page.' : undefined}>
          <div className={groups.active.length > 1 ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'space-y-3'}>
            {groups.active.map(p => <Moves key={p.id} id={p.id}><ActiveCard project={p} thumb={thumbFor(p)} onPutOnToday={id => { void handlePutOnToday(id) }} /></Moves>)}
          </div>
        </Section>
      )}

      {stageFilter === 'all' ? (
        <>
          {/* The build list is always open, never a closed stack: a project
              in Later is still a project they mean to make (owner, Dec 2026:
              "I've lost petrol stations on the project list"). */}
          {groups.build.length > 0 && (
            <Section id="stage-build" title="Build list" note="Up next first, then later. Tap one to open it.">
              {renderBuildContent()}
            </Section>
          )}

          {groups.idea.length > 0 ? (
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
          ) : (
            <section
              id="stage-idea"
              className="scroll-mt-20 pt-2 border-t"
              style={{ borderColor: 'var(--edge)' }}
            >
              <ProjectIdeasHome />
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

          {stageFilter === 'idea' && (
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
