/**
 * Project Detail Page
 *
 * Two jobs, and nothing else competing with them:
 *   - a project you're working on: the one next move, Go, and a box to tell
 *     it what changed (ProjectBrief);
 *   - a project you've put down: enough to remember what it is and where you
 *     stopped — what it's about, when you last touched it, your own last
 *     note, a move that gets you back in — so you can pick it up in a minute.
 *
 * Below the move: the finish line if there is one, how far along it is, what
 * you've made, and a notes space. The Guide chat, the old step list, the
 * lineage breadcrumb and the "what's pausing this" prompt used to sit here
 * too; each answered "what next?" a little differently from the card above it.
 */

import { CoverImg } from '../components/projects/CoverImg'
import { useEffect, useState, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ChevronDown, Loader2, MoreVertical, Sprout } from 'lucide-react'
import { useProjectStore } from '../stores/useProjectStore'
import { api } from '../lib/apiClient'
import { ProjectBrief } from '../components/projects/ProjectBrief'
import { WhatItIs } from '../components/projects/WhatItIs'
import { ProjectParts } from '../components/projects/ProjectParts'
import { ProjectSpace } from '../components/projects/ProjectSpace'
import { isOwnWords } from '../lib/projectBrief'
import { photosOf } from '../lib/projectSpaceOps'
import { ProjectThemes } from '../components/projects/ProjectThemes'
import { UpdateSheet } from '../components/projects/UpdateSheet'
import { useProjectUpdates } from '../components/projects/ProjectUpdates'
import { isActivelyWorked, readThemes } from '../lib/projectThemes'
import { projectShape, SHAPES } from '../lib/projectShape'
import { projectRhythm, RHYTHMS } from '../lib/projectRhythm'
import { Button } from '../components/ui/button'
import { useToast } from '../components/ui/toast'
import { useConfirmDialog } from '../components/ui/confirm-dialog'
import { EditProjectDialog } from '../components/projects/EditProjectDialog'
import { blockedReason } from '../lib/season'
import { FinishedItButton } from '../components/projects/FinishedItButton'
import { StagePicker, isBuildUpNext } from '../components/projects/StagePicker'
import { projectStage, waitingLine, STAGES } from '../lib/projectStage'
import { useProjectPastel, projectPhoto } from '../hooks/useProjectPastel'
import { useProjectCover, regenerateProjectCover, resetProjectCoverToAI } from '../hooks/useProjectCover'
import { loadSpace } from '../lib/projectSpace'
import type { Project, Memory } from '../types'
import { supabase } from '../lib/supabase'
import { isRetired, isGraveyard, GRAVEYARD_STATUS } from '../utils/projectStatus'

import { SubtleBackground } from '../components/SubtleBackground'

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

function RisographMotif({ kind }: { kind: MediumKind }) {
  switch (kind) {
    case 'painting':
      return (
        <svg viewBox="0 0 220 64" className="h-12 w-auto" fill="none" aria-hidden="true">
          <rect x="12" y="10" width="48" height="42" rx="4" stroke="#11152a" strokeWidth="1.6" />
          <rect x="18" y="16" width="36" height="22" rx="2" stroke="#11152a" strokeWidth="1.2" strokeDasharray="3 2.5" />
          <circle cx="44" cy="25" r="4.5" fill="#11152a" fillOpacity="0.18" stroke="#11152a" strokeWidth="1.2" />
          <path d="M84 44 C106 20, 128 50, 152 20 C166 8, 186 30, 204 16" stroke="#11152a" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="176" cy="44" r="7" stroke="#11152a" strokeWidth="1.3" strokeDasharray="2 3" />
        </svg>
      )
    case 'woodwork':
      return (
        <svg viewBox="0 0 220 64" className="h-12 w-auto" fill="none" aria-hidden="true">
          <circle cx="38" cy="32" r="20" stroke="#11152a" strokeWidth="1.5" />
          <circle cx="38" cy="32" r="12" stroke="#11152a" strokeWidth="1.2" strokeDasharray="4 3" />
          <circle cx="38" cy="32" r="5" fill="#11152a" fillOpacity="0.16" stroke="#11152a" strokeWidth="1.2" />
          <path d="M82 20 H196 M82 32 H184 M82 44 H202" stroke="#11152a" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M120 12 V52 M162 12 V52" stroke="#11152a" strokeWidth="1.2" strokeDasharray="3 3" strokeOpacity="0.6" />
        </svg>
      )
    case 'audio':
      return (
        <svg viewBox="0 0 220 64" className="h-12 w-auto" fill="none" aria-hidden="true">
          <circle cx="38" cy="32" r="20" stroke="#11152a" strokeWidth="1.6" />
          <circle cx="38" cy="32" r="10" stroke="#11152a" strokeWidth="1.2" strokeDasharray="3 2.5" />
          <circle cx="38" cy="32" r="3" fill="#11152a" />
          <path d="M84 32 V32 M96 20 V44 M108 14 V50 M120 24 V40 M132 16 V48 M144 22 V42 M156 18 V46 M168 26 V38 M180 18 V46" stroke="#11152a" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      )
    case 'writing':
      return (
        <svg viewBox="0 0 220 64" className="h-12 w-auto" fill="none" aria-hidden="true">
          <rect x="16" y="10" width="44" height="44" rx="4" stroke="#11152a" strokeWidth="1.5" />
          <path d="M24 22 H52 M24 30 H48 M24 38 H50 M24 46 H40" stroke="#11152a" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M84 44 L118 16 L132 30 L98 52 L80 54 Z" stroke="#11152a" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M150 48 H202" stroke="#11152a" strokeWidth="1.5" strokeDasharray="3 3" strokeLinecap="round" />
        </svg>
      )
    default:
      return (
        <svg viewBox="0 0 220 64" className="h-12 w-auto" fill="none" aria-hidden="true">
          <circle cx="42" cy="32" r="18" stroke="#11152a" strokeWidth="1.5" />
          <circle cx="62" cy="32" r="18" stroke="#11152a" strokeWidth="1.5" strokeDasharray="3.5 3" />
          <path d="M104 22 H198 M104 34 H182 M104 46 H166" stroke="#11152a" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      )
  }
}

function useHeroPhoto(project?: Project): string | null {
  const own = project ? projectPhoto(project) : null
  const [fromNotes, setFromNotes] = useState<string | null>(null)
  useEffect(() => {
    if (!project) { setFromNotes(null); return }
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
  }, [project?.id, own])
  return own ?? fromNotes
}

/** A date, not "3 months ago": the date is a fact about the project, the
 *  count of months reads as an accusation (SPEC.md: never show time since
 *  last touched as a number). */
function lastWorkedOn(iso: string): string {
  const d = new Date(iso)
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })
}

export function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const { deleteProject, updateProject, syncProject } = useProjectStore()
  const [updateOpen, setUpdateOpen] = useState(false)
  const [addingMade, setAddingMade] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState<boolean | null>(null)
  // Where it is (Making now, Up next…) is one pill; tap it to move it.
  // One tap away, not in a menu, but not five pills above the page.
  const [stageOpen, setStageOpen] = useState(false)

  const project = useProjectStore(state => state.allProjects.find(p => p.id === id))
  const updates = useProjectUpdates(project)

  const [sparkedByMemories, setSparkedByMemories] = useState<Memory[]>([])

  // Local-first: only block on a loader when the project isn't in the store.
  const [loading, setLoading] = useState(!project)
  const [showMenu, setShowMenu] = useState(false)
  const [regeneratingCover, setRegeneratingCover] = useState(false)
  const [showEditDialog, setShowEditDialog] = useState(false)

  const { addToast } = useToast()
  const { confirm, dialog: confirmDialog } = useConfirmDialog()
  // The project currently in view. A fetch for a previous project (after
  // navigating A->B) must not write its details onto B's page.
  const activeIdRef = useRef(id)

  const loadProjectDetails = useCallback(async () => {
    if (!id) return
    if (!useProjectStore.getState().allProjects.find(p => p.id === id)) setLoading(true)
    try {
      const data = await api.get(`projects?id=${id}`) as { project?: Project }
      if (data?.project && activeIdRef.current === id) syncProject(data.project)
    } catch (error) {
      console.warn('[ProjectDetail] Fetch failed:', error)
      // Only say anything if there's cached content to fall back on, and tell
      // a real offline state from a server failure.
      if (activeIdRef.current === id && useProjectStore.getState().allProjects.find(p => p.id === id)) {
        const offline = typeof navigator !== 'undefined' && !navigator.onLine
        addToast({
          title: offline ? 'Offline' : "Couldn't refresh",
          description: 'Showing cached project content',
          variant: 'default',
        })
      }
    } finally {
      if (activeIdRef.current === id) setLoading(false)
    }
  }, [id, syncProject, addToast])

  useEffect(() => {
    activeIdRef.current = id
    // The same page instance serves every project: nothing from the last one
    // may carry over.
    setSparkedByMemories([])
    setDetailsOpen(null)
    void loadProjectDetails()
  }, [id, loadProjectDetails])

  // The thought(s) this project grew from.
  useEffect(() => {
    if (!id) return
    let cancelled = false
    const loadSparkedBy = async () => {
      const { data: connections } = await supabase
        .from('connections')
        .select('source_id')
        .eq('target_type', 'project')
        .eq('target_id', id)
        .eq('connection_type', 'inspired_by')
        .eq('source_type', 'memory')
      if (cancelled) return
      if (!connections?.length) { setSparkedByMemories([]); return }
      const memoryIds = connections.map((c: { source_id: string }) => c.source_id)
      const { data: memories } = await supabase
        .from('memories')
        .select('id, title, body, created_at')
        .in('id', memoryIds)
      if (!cancelled) setSparkedByMemories((memories as Memory[]) || [])
    }
    loadSparkedBy().catch(console.warn)
    return () => { cancelled = true }
  }, [id])

  const handleDelete = async () => {
    if (!project) return
    const confirmed = await confirm({
      title: `Delete "${project.title}"?`,
      description: 'This action cannot be undone. The project and all its notes will be permanently removed.',
      confirmText: 'Delete',
      cancelText: 'Cancel',
      variant: 'destructive',
    })
    if (!confirmed) return
    try {
      await deleteProject(project.id)
      addToast({ title: 'Project deleted', description: `"${project.title}" has been removed.`, variant: 'success' })
      navigate('/projects')
    } catch (error) {
      addToast({
        title: 'Failed to delete project',
        description: error instanceof Error ? error.message : 'Try again in a moment.',
        variant: 'destructive',
      })
    }
  }

  const handleStatusChange = async (newStatus: Project['status']) => {
    if (!project) return
    try {
      await updateProject(project.id, { status: newStatus })
      const said: Record<string, string> = { dormant: 'Parked. It waits on your build list.', active: 'Back in play.', abandoned: 'Sent to the graveyard.' }
      addToast({ title: said[newStatus] ?? 'Saved', variant: 'success' })
    } catch (error) {
      addToast({
        title: 'Failed to update status',
        description: error instanceof Error ? error.message : 'Try again in a moment.',
        variant: 'destructive',
      })
    }
  }

  const noteHeroPhoto = useHeroPhoto(project)
  const heroPhoto = useProjectCover(project, noteHeroPhoto)
  const pastel = useProjectPastel(project ?? { title: '' }, heroPhoto)

  // Which one project is live: the one the home card is built around. The
  // old "priority" star and the live state are the same thing now; only the
  // wording was out of date.
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--brand-bg)' }}>
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" style={{ color: 'var(--brand-primary)' }} />
          <p style={{ color: 'var(--brand-text-secondary)' }}>Loading project...</p>
        </div>
      </div>
    )
  }

  if (!project) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--brand-bg)' }}>
        <div className="text-center">
          <h2 className="text-xl font-semibold mb-2" style={{ color: 'var(--brand-text-primary)' }}>Project not found</h2>
          <Button onClick={() => navigate('/projects')} variant="outline">Back to Projects</Button>
        </div>
      </div>
    )
  }

  const buried = isGraveyard(project.status)
  const lastTouched = project.last_active || project.updated_at || null
  // An ongoing project being worked on, with threads: they lead and the move
  // steps aside. A one-off keeps its move even if it has threads. Otherwise the move is the way back in. Either way: notes below.
  // Its shape decides the page (projectShape.ts): a quick job is its move
  // and "Finished it"; a big project leads with what it is now and the
  // things to tick off; something you keep at leads with its threads.
  const shape = projectShape(project)
  const rhythm = projectRhythm(project)
  const shapeLabel = SHAPES.find(s => s.id === shape)?.label ?? 'One-off'
  const paceLabel = RHYTHMS.find(r => r.id === rhythm)?.short ?? 'Dip in · 20m'
  const hasIdeaSummary = Boolean(
    (project.metadata as { summary?: { text?: unknown } } | null | undefined)?.summary?.text,
  )
  const steering = project.status !== 'completed' && !isGraveyard(project.status)
    && readThemes(project.metadata).length > 0 && isActivelyWorked(project)
    && shape !== 'quick'

  // A one-off leads with its next move; an ongoing one leads with its
  // threads. A blocked small finish gets thinking, never a move.
  const oneOff = shape === 'quick'
  // An idea is a building block: no next move, no "finished", no date
  // since it was last touched (src/lib/projectStage.ts).
  const stage = projectStage(project)
  const stageLabel = STAGES.find(s => s.id === stage)?.label ?? ''
  const waiting = stage === 'build' ? waitingLine(project) : null
  const heroTags = ((project.metadata?.tags as string[] | undefined) ?? []).slice(0, 2)
  const lastWorked = lastTouched && stage === 'active' ? lastWorkedOn(lastTouched) : null
  const medium = inferProjectMedium(project)
  const isIdea = stage === 'idea'
  const hideMove = steering || !!blockedReason(project) || isIdea
  const isActive = stage === 'active'
  const showThemes = (isActive || (stage === 'build' && readThemes(project.metadata).length > 0)) && !buried
  const hasDetailsAndHistory = showThemes || sparkedByMemories.length > 0
  const detailsLabel = showThemes ? 'Threads' : 'Sparked by'
  const isDetailsOpen = detailsOpen ?? steering
  // On a project being made the Update box above is where words go, and its
  // newest Update shows there: the space doesn't repeat either.
  const space = <ProjectSpace project={project} addingMade={addingMade} onAddingMadeChange={setAddingMade} updateAbove={isActive} lastUpdateAbove={isActive && isOwnWords(project.last_closeout_text)} />

  return (
    <div className="h1-project-detail min-h-screen page-bottom relative" style={{ backgroundColor: 'var(--brand-bg)' }}>
      <style>{`
        .h1-project-detail .h1-stage-row .quiet-pill {
          background: var(--raised);
          color: var(--txt);
          border: 1.5px solid var(--edge-bold);
          box-shadow: 2px 2px 0 rgba(17, 21, 42, 0.24);
          min-height: 36px;
        }
        .h1-project-detail .h1-stage-row .quiet-pill:not([data-on='true']):hover {
          background: var(--raised-2);
        }
        .h1-project-detail .h1-stage-row .quiet-pill[data-on='true'] {
          background: var(--peach);
          color: #11152a;
          border-color: #11152a;
          box-shadow: 2px 2px 0 rgba(17, 21, 42, 0.35);
        }
        .h1-project-detail .h1-parts-wrap {
          margin-top: 2px;
        }
        .h1-project-detail .h1-parts-wrap > button {
          min-height: 32px;
          margin-bottom: 0;
          padding: 4px 12px;
          border-radius: 9999px;
          font-size: 12px;
          font-weight: 600;
          background: var(--raised);
          color: var(--txt) !important;
          border: 1.5px solid var(--edge-bold);
          box-shadow: 2px 2px 0 rgba(17, 21, 42, 0.22);
        }
        .h1-project-detail .h1-parts-wrap > button:hover {
          background: var(--raised-2);
        }
        .h1-project-detail section[aria-label="Where this project is"].glass-card {
          background: var(--raised);
          border: 1.5px solid var(--edge-bold);
          border-radius: 16px;
          box-shadow: var(--shadow-offset);
          padding: 18px;
        }
        .h1-project-detail section[aria-label="Where this project is"] .type-lead {
          font-family: var(--brand-font-serif);
          font-style: italic;
          font-size: 17px;
          font-weight: 500;
          line-height: 1.5;
          color: var(--txt);
        }
        .h1-project-detail section[aria-label="Where this project is"] .neon-button {
          border: 1.5px solid #11152a;
          box-shadow: var(--shadow-offset);
          border-radius: 12px;
        }
        .h1-project-detail .h1-threads-wrap .glass-card,
        .h1-project-detail .h1-threads-wrap .glass-card-subtle {
          background: var(--raised);
          border: 1.5px solid var(--edge-bold);
          border-radius: 16px;
          box-shadow: var(--shadow-offset);
          padding: 18px;
        }
        .h1-project-detail .h1-threads-wrap ul li {
          background: var(--butter);
          color: #11152a;
          border: 1.5px solid #11152a;
          box-shadow: 2px 2px 0 rgba(17, 21, 42, 0.22);
          font-weight: 700;
        }
        .h1-project-detail .h1-threads-wrap .flex.items-center.justify-between button {
          padding: 4px 12px;
          margin-right: 0;
          border-radius: 9999px;
          font-size: 12px;
          font-weight: 600;
          background: var(--raised-2);
          color: var(--txt) !important;
          border: 1.5px solid var(--edge-bold);
          box-shadow: 2px 2px 0 rgba(17, 21, 42, 0.2);
        }
        .h1-project-detail section[aria-label="Your notes, photos and links"] .rich-text {
          background: var(--raised);
          color: var(--txt);
          border: 1.5px solid var(--edge-bold);
          border-radius: 14px;
          box-shadow: var(--shadow-offset);
          padding: 14px 16px;
        }
        .h1-project-detail section[aria-label="Your notes, photos and links"] .quiet-pill {
          background: var(--raised);
          color: var(--txt);
          border: 1.5px solid var(--edge-bold);
          box-shadow: 2px 2px 0 rgba(17, 21, 42, 0.22);
        }
        .h1-project-detail section[aria-label="Your notes, photos and links"] .quiet-pill:hover {
          background: var(--raised-2);
        }
      `}</style>
      <SubtleBackground />
      <div className="max-w-2xl mx-auto px-5 sm:px-6 pb-3 pt-3 relative">
        {/* H1 Tactile Print Hero Pastel Card */}
        <div className="mb-3">
          <div
            className="on-pastel rounded-[18px] relative"
            style={{
              background: pastel.bg,
              border: '1.5px solid #11152a',
              boxShadow: '4px 4px 0 rgba(17, 21, 42, 0.35)',
            }}
          >
            {/* Top-right tactile menu button */}
            <div className="absolute right-3 top-3">
              <div className="relative">
                <button
                  onClick={() => setShowMenu(!showMenu)}
                  className="relative z-20 w-10 h-10 rounded-xl flex items-center justify-center transition-transform active:translate-x-[1.5px] active:translate-y-[1.5px]"
                  style={{
                    background: '#f7f3ea',
                    color: '#11152a',
                    border: '1.5px solid #11152a',
                    boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.32)',
                  }}
                  aria-label="More options"
                >
                  <MoreVertical className="h-5 w-5" />
                </button>

                {showMenu && (
                  <>
                    <div className="fixed inset-0 z-50" onClick={() => setShowMenu(false)} />
                    <div
                      className="absolute right-0 top-full mt-2 w-52 max-w-[calc(100vw-2rem)] p-1.5 z-[60] rounded-2xl"
                      style={{
                        background: 'var(--raised)',
                        color: 'var(--txt)',
                        border: '1.5px solid var(--edge-bold)',
                        boxShadow: '4px 4px 0 rgba(17, 21, 42, 0.42)',
                      }}
                    >
                      <button
                        onClick={() => { setShowMenu(false); setShowEditDialog(true) }}
                        className="w-full px-3.5 py-3 text-left text-[14px] font-semibold transition-colors hover:bg-black/10 rounded-xl min-h-[44px]"
                        style={{ color: 'var(--txt)' }}
                      >
                        Edit details
                      </button>
                      {(project.metadata as { cover_source?: string } | undefined)?.cover_source === 'output' && (
                        <button
                          onClick={async () => {
                            if (!project || regeneratingCover) return
                            setShowMenu(false)
                            setRegeneratingCover(true)
                            try {
                              const url = await resetProjectCoverToAI(project.id)
                              if (url) {
                                await loadProjectDetails()
                                addToast({ title: 'Switched back to AI cartoon cover', variant: 'success' })
                              } else {
                                addToast({ title: 'Could not switch cover', variant: 'destructive' })
                              }
                            } catch (error) {
                              addToast({
                                title: 'Failed to switch cover',
                                description: error instanceof Error ? error.message : 'Try again in a moment.',
                                variant: 'destructive',
                              })
                            } finally {
                              setRegeneratingCover(false)
                            }
                          }}
                          disabled={regeneratingCover}
                          className="w-full px-3.5 py-3 text-left text-[14px] font-semibold transition-colors hover:bg-black/10 rounded-xl min-h-[44px] disabled:opacity-50"
                          style={{ color: 'var(--txt)' }}
                        >
                          Use AI cartoon cover
                        </button>
                      )}
                      <button
                        onClick={async () => {
                          if (!project || regeneratingCover) return
                          setShowMenu(false)
                          setRegeneratingCover(true)
                          try {
                            const url = await regenerateProjectCover(project.id)
                            if (url) {
                              await loadProjectDetails()
                              addToast({ title: 'AI cover regenerated', variant: 'success' })
                            } else {
                              addToast({ title: 'Could not regenerate cover', variant: 'destructive' })
                            }
                          } catch (error) {
                            addToast({
                              title: 'Failed to regenerate cover',
                              description: error instanceof Error ? error.message : 'Try again in a moment.',
                              variant: 'destructive',
                            })
                          } finally {
                            setRegeneratingCover(false)
                          }
                        }}
                        disabled={regeneratingCover}
                        className="w-full px-3.5 py-3 text-left text-[14px] font-semibold transition-colors hover:bg-black/10 rounded-xl min-h-[44px] disabled:opacity-50"
                        style={{ color: 'var(--txt)' }}
                      >
                        {regeneratingCover ? 'Regenerating cover…' : 'Regenerate AI cover'}
                      </button>
                      {!isRetired(project.status) && (
                        <button
                          onClick={async () => {
                            setShowMenu(false)
                            const ok = await confirm({
                              title: `Send "${project.title}" to the graveyard?`,
                              description: 'It stops surfacing on Home but stays in the graveyard view — you can revive it later.',
                              confirmText: 'Send to graveyard',
                              cancelText: 'Cancel',
                              variant: 'destructive',
                            })
                            if (ok) handleStatusChange(GRAVEYARD_STATUS)
                          }}
                          className="w-full px-3.5 py-3 text-left text-[14px] font-semibold transition-colors hover:bg-black/10 rounded-xl min-h-[44px]"
                          style={{ color: 'var(--txt)' }}
                        >
                          Send to graveyard
                        </button>
                      )}
                      <button
                        onClick={() => { setShowMenu(false); handleDelete() }}
                        className="w-full px-3.5 py-3 text-left text-[14px] font-semibold transition-colors hover:bg-red-500/10 rounded-xl text-red-500 min-h-[44px]"
                      >
                        Delete
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Cover photo or Risograph print motif */}
            {heroPhoto ? (
              <div className="relative border-b-[1.5px] border-[#11152a] overflow-hidden rounded-t-[16.5px]">
                <CoverImg src={heroPhoto} frame={16 / 9} priority />
                {regeneratingCover && (
                  <div className="absolute inset-0 bg-[#11152a]/55 flex items-center justify-center gap-2 text-[#f7f3ea] text-[13px] font-semibold">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating cover…
                  </div>
                )}
              </div>
            ) : (
              <div
                className="px-4 py-3 pr-16 flex items-center justify-between border-b-[1.5px] border-[#11152a]/20 rounded-t-[16.5px]"
                style={{ background: 'rgba(255, 255, 255, 0.28)' }}
              >
                <RisographMotif kind={medium.kind} />
                <span
                  className="font-mono text-[10px] font-bold tracking-[0.12em] uppercase px-2 py-0.5 rounded-md"
                  style={{
                    color: '#11152a',
                    background: 'rgba(247, 243, 234, 0.72)',
                    border: '1px solid rgba(17, 21, 42, 0.35)',
                  }}
                >
                  {medium.label}
                </span>
              </div>
            )}

            <div className="p-4">
              {(heroTags.length > 0 || heroPhoto) && (
                <p className="eyebrow mb-1.5" style={{ color: '#1d2243' }}>
                  {heroTags.length > 0 ? heroTags.join(' · ') : medium.label}
                </p>
              )}
              <h1 className="page-hero text-[28px] leading-tight break-words pr-10" style={{ color: pastel.ink }}>
                {project.title}
              </h1>
              {(waiting || (stage === 'build' && isBuildUpNext(project)) || (stage === 'active' && lastWorked)) && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {stage === 'build' && isBuildUpNext(project) && (
                    <span
                      className="inline-flex items-center px-3 py-1 rounded-full text-[12px] font-bold"
                      style={{ background: '#11152a', color: '#f7f3ea', border: '1.5px solid #11152a' }}
                    >
                      Up next
                    </span>
                  )}
                  {waiting && (
                    <span
                      className="inline-flex items-center px-3 py-1 rounded-full text-[12px] font-bold"
                      style={{ background: '#11152a', color: '#f7f3ea', border: '1.5px solid #11152a' }}
                    >
                      Waiting on {waiting}
                    </span>
                  )}
                  {stage === 'active' && lastWorked && (
                    <span
                      className="inline-flex items-center px-3 py-1 rounded-full text-[12px] font-bold"
                      style={{ background: '#11152a', color: '#f7f3ea', border: '1.5px solid #11152a' }}
                    >
                      Last worked {lastWorked}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 1. Where it is: one pill, opens the choices in place */}
          <div className="h1-stage-row mt-3 space-y-2">
            {buried ? (
              <span className="quiet-pill">In the graveyard</span>
            ) : (
              <button
                type="button"
                className="quiet-pill"
                aria-expanded={stageOpen}
                onClick={() => setStageOpen(o => !o)}
              >
                {(() => {
                  // isBuildUpNext, not isUpNext: a project pinned by position
                  // read "Later" here while the picker said Up next.
                  const where = stage === 'build' ? (isBuildUpNext(project) ? 'Up next' : 'Later') : stage === 'active' ? 'Making now' : stageLabel
                  return <span key={where} className="stage-pop inline-block">{where}</span>
                })()}
                {project.status !== 'completed' && ` · ${shapeLabel}`} {stageOpen ? '▴' : '▾'}
              </button>
            )}
            {stageOpen && !buried && (
              <div className="flex flex-wrap items-center gap-2">
                <StagePicker project={project} />
                {project.status !== 'completed' && (
                  <button
                    type="button"
                    onClick={() => setShowEditDialog(true)}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-full text-[12px] font-medium"
                    style={{ background: 'transparent', color: 'var(--brand-text-muted)', border: '1px solid var(--edge-bold)' }}
                  >
                    <span>{shapeLabel} · {paceLabel} ·</span>
                    <span style={{ color: 'var(--txt)', fontWeight: 600 }}>Edit</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-5 sm:px-6 space-y-6">
        {updateOpen && project && (
          <UpdateSheet project={project} onClose={() => setUpdateOpen(false)} onAddMade={() => setAddingMade(true)} />
        )}

        {/* 2. Where it stands */}
        <section aria-label="Where it stands" className="space-y-4">
          {buried ? (
            <div
              className="p-5 rounded-[16px]"
              style={{
                background: 'var(--raised)',
                border: '1.5px solid var(--edge-bold)',
                boxShadow: 'var(--shadow-offset)',
              }}
            >
              <p className="text-[15px] mb-4" style={{ color: 'var(--brand-text-secondary)' }}>
                This one is in the graveyard, so it stays off Home. Bring it back if you want to work on it again.
              </p>
              <button onClick={() => { void handleStatusChange('dormant') }} className="neon-button w-full py-3 rounded-xl font-semibold text-[15px]">
                Bring it back
              </button>
            </div>
          ) : (
            <>
              {/* Update first: the one thing you come here to do (owner, 12 Dec 2026). */}
              {isActive && (
                <ProjectBrief
                  project={project}
                  updates={updates}
                  oneOff={oneOff}
                  hideMove={hideMove}
                  onUpdate={() => setUpdateOpen(true)}
                  onAddMade={() => setAddingMade(true)}
                />
              )}

              {isActive ? (
                shape === 'quick' ? (
                  project.description?.trim() ? (
                    <p className="text-[15px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
                      {project.description}
                    </p>
                  ) : null
                ) : (
                  <WhatItIs project={project} />
                )
              ) : isIdea && hasIdeaSummary ? (
                <WhatItIs project={project} />
              ) : project.description?.trim() ? (
                <p className="text-[15px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
                  {project.description}
                </p>
              ) : null}

              {isActive && shape === 'big' && (
                <div className="h1-parts-wrap">
                  <ProjectParts project={project} />
                </div>
              )}

            </>
          )}
        </section>

        {/* 3. Your space */}
        {space}

        {/* 4. Details & history (collapsible / quiet) */}
        {hasDetailsAndHistory && (
          <section
            aria-label={detailsLabel}
            className="pt-2 border-t"
            style={{ borderColor: 'var(--edge)' }}
          >
            <button
              type="button"
              onClick={() => setDetailsOpen(!isDetailsOpen)}
              aria-expanded={isDetailsOpen}
              className="w-full flex items-center justify-between py-2.5 text-left transition-colors"
              style={{ color: 'var(--brand-text-muted)' }}
            >
              <span className="eyebrow">{detailsLabel}</span>
              <ChevronDown
                className="h-4 w-4 transition-transform duration-200"
                style={{ transform: isDetailsOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}
                aria-hidden="true"
              />
            </button>

            {isDetailsOpen && (
              <div className="pt-3 space-y-5">
                {showThemes && (
                  <div className="h1-threads-wrap">
                    <ProjectThemes project={project} quiet inFold />
                  </div>
                )}

                {/* No list of notes here: they're all in "Your notes, photos
                    and links" above (8 Dec 2026, owner: it showed twice). */}

                {sparkedByMemories.length > 0 && (
                  <div className="pt-1 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <Sprout className="h-3 w-3" style={{ color: 'var(--brand-text-muted)' }} />
                      <span className="eyebrow">Sparked by</span>
                    </div>
                    {sparkedByMemories.slice(0, 2).map(m => (
                      <p
                        key={m.id}
                        className="text-[13px] italic leading-relaxed line-clamp-2 pl-4"
                        style={{ color: 'var(--brand-text-primary)', fontFamily: 'var(--brand-font-serif)' }}
                      >
                        "{m.body || m.title}"
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {isActive && <FinishedItButton project={project} />}

        <div className="pb-32" />
      </div>

      {confirmDialog}

      {project && (
        <EditProjectDialog project={project} isOpen={showEditDialog} onOpenChange={setShowEditDialog} />
      )}
    </div>
  )
}

// Default export for lazy loading
export default ProjectDetailPage
