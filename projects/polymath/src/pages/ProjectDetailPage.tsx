/**
 * Project Detail Page
 *
 * Two jobs, and nothing else competing with them:
 *   - a project you're working on: the one next move and a box to tell it
 *     what changed (ProjectBrief);
 *   - a project you've put down: enough to remember what it is and where you
 *     stopped, so you can pick it up in a minute.
 *
 * Below that: what it is, your space (notes, photos, what you made), and a
 * folded Threads section. The header and the fold live in their own files.
 */

import { useEffect, useState, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Headphones, Loader2 } from 'lucide-react'
import { useProjectStore } from '../stores/useProjectStore'
import { api } from '../lib/apiClient'
import { ProjectBrief } from '../components/projects/ProjectBrief'
import { WhatItIs } from '../components/projects/WhatItIs'
import { ProjectParts } from '../components/projects/ProjectParts'
import { ProjectSpace } from '../components/projects/ProjectSpace'
import { ProjectHero } from '../components/projects/ProjectHero'
import { ProjectDetailsFold } from '../components/projects/ProjectDetailsFold'
import { isOwnWords } from '../lib/projectBrief'
import { UpdateSheet } from '../components/projects/UpdateSheet'
import { useProjectUpdates } from '../components/projects/ProjectUpdates'
import { projectShape, shapeMetadata, SHAPES } from '../lib/projectShape'
import { Button } from '../components/ui/button'
import { useToast } from '../components/ui/toast'
import { useConfirmDialog } from '../components/ui/confirm-dialog'
import { FoldCard } from '../components/projects/FoldCard'
import { InlineEdit } from '../components/projects/InlineEdit'
import { ProjectEnd } from '../components/projects/ProjectEnd'
import { blockedReason } from '../lib/season'
import { FinishedItButton } from '../components/projects/FinishedItButton'
import { StagePicker, applyStageLocally, isBuildUpNext } from '../components/projects/StagePicker'
import { MakeEpisodeLink } from '../components/podcast/MakeEpisodeLink'
import { projectStage, waitingLine, STAGES } from '../lib/projectStage'
import { useProjectPastel, projectPhoto } from '../hooks/useProjectPastel'
import { useSparkedBy } from '../hooks/useSparkedBy'
import { useProjectActions } from '../hooks/useProjectActions'
import { useProjectCover } from '../hooks/useProjectCover'
import { StudioPanel, type StudioMode } from '../components/projects/StudioPanel'
import { AddMadeSheet } from '../components/made/AddMadeSheet'
import { unitOf } from '../components/made/MadeShelf'
import type { Project } from '../types'
import { isGraveyard } from '../utils/projectStatus'

import { SubtleBackground } from '../components/SubtleBackground'

function niceDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
}

export function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const { syncProject } = useProjectStore()
  const [updateOpen, setUpdateOpen] = useState(false)
  const [addingMade, setAddingMade] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState<boolean | null>(null)
  // Where it is (Making now, Up next…) is one pill; tap it to move it.
  // One tap away, not in a menu, but not five pills above the page.
  const [stageOpen, setStageOpen] = useState(false)

  const project = useProjectStore(state => state.allProjects.find(p => p.id === id))
  const storedStudioMode = (project?.metadata as { studio_mode?: StudioMode } | null | undefined)?.studio_mode
  const [studioMode, setStudioMode] = useState<StudioMode>(storedStudioMode === 'composting' ? 'composting' : 'studio')
  useEffect(() => {
    setStudioMode(storedStudioMode === 'composting' ? 'composting' : 'studio')
  }, [id, storedStudioMode])
  const updates = useProjectUpdates(project)

  const sparkedByMemories = useSparkedBy(id)

  // Local-first: only block on a loader when the project isn't in the store.
  const [loading, setLoading] = useState(!project)
  const [promotingStage, setPromotingStage] = useState<'active' | 'build' | null>(null)
  const [unblocking, setUnblocking] = useState(false)

  const { addToast } = useToast()
  const { confirm, dialog: confirmDialog } = useConfirmDialog()
  // The project currently in view. A fetch for a previous project (after
  // navigating A->B) must not write its details onto B's page.
  const activeIdRef = useRef(id)

  const loadProjectDetails = useCallback(async (force = false) => {
    if (!id) return
    const store = useProjectStore.getState()
    const cached = store.allProjects.find(p => p.id === id)
    if (!cached) {
      setLoading(true)
    } else if (!force && store.lastFetched && Date.now() - store.lastFetched < 60_000) {
      setLoading(false)
      return
    }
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
    setDetailsOpen(null)
    void loadProjectDetails(false)
  }, [id, loadProjectDetails])

  const { handleDelete, handleStatusChange, graveyardIt, waitIsOver } = useProjectActions(project, confirm)

  const handlePromoteStage = async (nextStage: 'active' | 'build') => {
    if (!project || promotingStage) return
    setPromotingStage(nextStage)
    const before = useProjectStore.getState()
    const prevAll = before.allProjects
    const prevProjects = before.projects
    useProjectStore.setState({
      allProjects: applyStageLocally(prevAll, project.id, nextStage),
      projects: applyStageLocally(prevProjects, project.id, nextStage),
    })
    try {
      await api.post('projects?resource=stage', { project_id: project.id, stage: nextStage })
      await useProjectStore.getState().fetchProjects()
      addToast({
        title: nextStage === 'active' ? 'Started making' : 'Moved to build list',
        description: nextStage === 'active'
          ? `"${project.title}" is now in Working on.`
          : `"${project.title}" is on your build list.`,
        variant: 'success',
      })
    } catch {
      useProjectStore.setState({ allProjects: prevAll, projects: prevProjects })
      addToast({ title: "Couldn't move that", description: 'Try again in a moment.', variant: 'destructive' })
    } finally {
      setPromotingStage(null)
    }
  }

  const handleUnblock = async () => {
    if (!project || unblocking) return
    setUnblocking(true)
    try {
      await api.post('utilities?resource=season', { action: 'unblock', project_id: project.id })
      await useProjectStore.getState().fetchProjects()
      addToast({ title: 'Ready to pick up', description: `Cleared what "${project.title}" was waiting on.`, variant: 'success' })
    } catch {
      addToast({ title: "Couldn't save that", description: 'Try again in a moment.', variant: 'destructive' })
    } finally {
      setUnblocking(false)
    }
  }

  // The same picture Home shows (a photo on the project, else its cover), at
  // the same 16:9 crop (CoverImg). The page used to also reach into the
  // project's notes for a photo, so the two could show different pictures.
  const heroPhoto = useProjectCover(project, project ? projectPhoto(project) : null)
  const pastel = useProjectPastel(project ?? { title: '' }, heroPhoto)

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
  // Its shape decides the page (projectShape.ts): quick job = move + "Finished it";
  // big project = what it is now + things to tick off; keep at = threads.
  const shape = projectShape(project)
  const shapeLabel = SHAPES.find(s => s.id === shape)?.label ?? 'One-off'
  const hasIdeaSummary = Boolean(
    (project.metadata as { summary?: { text?: unknown } } | null | undefined)?.summary?.text,
  )

  // A one-off leads with its next move; an ongoing one leads with its
  // threads. A blocked small finish gets thinking, never a move.
  const oneOff = shape === 'quick'
  // An idea is a building block: no next move, no "finished", no date
  // since it was last touched (src/lib/projectStage.ts).
  const stage = projectStage(project)
  const stageLabel = STAGES.find(s => s.id === stage)?.label ?? ''
  const waiting = stage === 'build' ? waitingLine(project) : null
  const statusLine = [
    // "Up next" isn't repeated here: the stage pill under the card says it.
    waiting ? `Waiting on ${waiting}` : null,
  ].filter(Boolean).join(' · ')
  const isIdea = stage === 'idea'
  const blocked = blockedReason(project)
  const hideMove = !!blocked || isIdea
  const isActive = stage === 'active'
  const isDetailsOpen = detailsOpen ?? false
  const hasDossierVision = Boolean(
    (project.metadata as { dossier?: { vision?: unknown } } | null | undefined)?.dossier?.vision,
  )
  // On a project being made the Update box above is where words go, and its
  // newest Update shows there: the space doesn't repeat either.
  const space = (
    <ProjectSpace
      project={project}
      addingMade={addingMade}
      onAddingMadeChange={setAddingMade}
      lastUpdateAbove={isActive && isOwnWords(project.last_closeout_text)}
      hideAddControls={isActive}
    />
  )
  // What it is, two lines, nested under the title. Once the project has a Living
  // Dossier ("How Theseus sees this"), that compass is the single source of truth
  // so the hero banner doesn't show a second competing summary right above it.
  const overview = hasDossierVision ? null : (isActive && shape !== 'quick') || (isIdea && hasIdeaSummary) ? (
    <WhatItIs project={project} only="text" lines={2} />
  ) : project.description?.trim() ? (
    <InlineEdit value={project.description ?? ''} label="the description" multiline display={<span className="block text-[15px] leading-snug line-clamp-2" style={{ color: 'var(--brand-text-secondary)' }}>{project.description}</span>} onSave={description => useProjectStore.getState().updateProject(project.id, { description })} />
  ) : null
  // Everything else about a project being made sits behind one "More".
  const more = isActive ? (
    <div className="space-y-5">
      <div>
        <p className="eyebrow mb-1">To tick off</p>
        <ProjectParts project={project} />
        <ProjectEnd project={project} />
      </div>
      {space && <div><p className="eyebrow mb-2">Notes, photos and links</p>{space}</div>}
      <WhatItIs project={project} only="timeline" />
      {sparkedByMemories.length > 0 && (
        <div className="space-y-2">
          <p className="eyebrow">Sparked by</p>
          {sparkedByMemories.slice(0, 2).map(m => (
            <p key={m.id} className="text-[13px] italic leading-relaxed line-clamp-2" style={{ color: 'var(--brand-text-primary)', fontFamily: 'var(--brand-font-serif)' }}>"{m.body || m.title}"</p>
          ))}
        </div>
      )}
      <div className="[&_button]:!text-[var(--brand-text-secondary)] [&_button]:hover:!text-[var(--brand-text-primary)]">
        <MakeEpisodeLink request={{ mode: 'project', project_id: project.id }} label="Talk it through on a walk" />
      </div>
    </div>
  ) : null

  return (
    <div className="relative" style={{ backgroundColor: 'var(--brand-bg)' }}>
      <SubtleBackground />
      <div className="max-w-2xl mx-auto px-5 sm:px-6 pb-3 pt-3 relative">
        <div className="mb-3">
          <ProjectHero
            project={project}
            pastel={pastel}
            heroPhoto={heroPhoto}
            overview={overview}
            statusLine={statusLine}
            waiting={waiting}
            onWaitIsOver={() => { void waitIsOver() }}
            onRename={title => useProjectStore.getState().updateProject(project.id, { title })}
            onGraveyard={() => { void graveyardIt() }}
            onDelete={() => { void handleDelete() }}
            onCoverChanged={loadProjectDetails}
          />

          {/* Single calm status + walk row; stage & studio mode open cleanly on tap */}
          <div className="mt-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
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
                    const where = studioMode === 'composting'
                      ? 'Composting'
                      : stage === 'build'
                        ? (isBuildUpNext(project) ? 'Up next' : 'Later')
                        : stage === 'active'
                          ? 'Working on'
                          : stageLabel
                    return <span key={where} className="stage-pop inline-block">{where}</span>
                  })()}
                  {project.status !== 'completed' && ` · ${shapeLabel}`} {stageOpen ? '▴' : '▾'}
                </button>
              )}

              {!buried && project.status !== 'completed' && (
                <div
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full"
                  style={{ background: 'var(--raised)', border: '1px solid var(--edge-bold)', color: 'var(--txt)' }}
                >
                  <Headphones size={13} aria-hidden="true" />
                  <MakeEpisodeLink
                    request={{ mode: 'project', project_id: project.id }}
                    label="5-min walk"
                    className="inline-flex items-center gap-1.5 text-[12px] font-semibold transition-opacity hover:opacity-80"
                  />
                </div>
              )}
            </div>

            {stageOpen && !buried && (
              <div className="space-y-2.5 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <StagePicker project={project} />
                </div>
                {project.status !== 'completed' && (
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Studio mode">
                    {(['studio', 'composting'] as const).map(m => (
                      <button
                        key={m}
                        type="button"
                        className="quiet-pill"
                        data-on={studioMode === m ? 'true' : undefined}
                        aria-pressed={studioMode === m}
                        onClick={() => {
                          setStudioMode(m)
                          void api.post('utilities?resource=studio-mode', { project_id: project.id, mode: m }).catch(() => {})
                        }}
                      >
                        {m === 'studio' ? 'In the Studio' : 'Composting'}
                      </button>
                    ))}
                  </div>
                )}
                {project.status !== 'completed' && (
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Shape">
                    {SHAPES.map(sh => (
                      <button
                        key={sh.id}
                        type="button"
                        className="quiet-pill"
                        data-on={shape === sh.id ? 'true' : undefined}
                        aria-pressed={shape === sh.id}
                        title={sh.hint}
                        onClick={() => { void useProjectStore.getState().updateProject(project.id, { metadata: { ...project.metadata, ...shapeMetadata(sh.id) } }) }}
                      >
                        {sh.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-5 sm:px-6 space-y-4 pt-2 pb-4">
        {updateOpen && (
          <UpdateSheet project={project} onClose={() => setUpdateOpen(false)} onAddMade={() => setAddingMade(true)} />
        )}

        <section aria-label="Where it stands" className="space-y-4">
          {buried ? (
            <div className="p-5 rounded-[16px]" style={{ background: 'var(--raised)', border: '1px solid var(--edge-bold)' }}>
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
              {isActive ? (
                <ProjectBrief
                  project={project}
                  updates={updates}
                  oneOff={oneOff}
                  hideMove={hideMove || studioMode === 'composting'}
                  tint={pastel.bg}
                  unit={unitOf(project)}
                  studioMode={studioMode}
                  onStudioModeChange={setStudioMode}
                  onUpdate={() => setUpdateOpen(true)}
                  onAddMade={() => setAddingMade(true)}
                />
              ) : null}

              {project.status !== 'completed' && (
                <StudioPanel
                  project={project}
                  mode={studioMode}
                  onModeChange={setStudioMode}
                  onDropPiece={() => setAddingMade(true)}
                  showControls={!isActive}
                />
              )}

              {addingMade && (
                <AddMadeSheet
                  projectId={project.id}
                  projectTitle={project.title}
                  unit={unitOf(project)}
                  onAdded={() => {
                    window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: project.id } }))
                  }}
                  onClose={() => setAddingMade(false)}
                />
              )}

              {isIdea && (
                <div
                  className="p-4 rounded-[16px] space-y-3"
                  style={{
                    background: 'var(--raised)',
                    border: '1.5px solid var(--edge-bold)',
                    boxShadow: 'var(--shadow-offset)',
                  }}
                >
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      disabled={promotingStage !== null}
                      onClick={() => { void handlePromoteStage('active') }}
                      className="neon-button flex-1 min-w-[140px] py-2.5 px-4 text-[14px] font-bold disabled:opacity-50"
                    >
                      {promotingStage === 'active' ? 'Starting…' : 'Start making'}
                    </button>
                    <button
                      type="button"
                      disabled={promotingStage !== null}
                      onClick={() => { void handlePromoteStage('build') }}
                      className="flex-1 min-w-[150px] py-2.5 px-4 rounded-xl text-[14px] font-semibold transition-colors hover:bg-[var(--raised-2)] disabled:opacity-50"
                      style={{
                        background: 'var(--brand-bg)',
                        color: 'var(--brand-text-primary)',
                        border: '1.5px solid var(--edge-bold)',
                        boxShadow: 'var(--shadow-offset-pressed)',
                      }}
                    >
                      {promotingStage === 'build' ? 'Moving…' : 'Move to build list'}
                    </button>
                  </div>
                  <div className="pt-1 [&_button]:!text-[var(--brand-text-secondary)] [&_button]:hover:!text-[var(--brand-text-primary)]">
                    <MakeEpisodeLink
                      request={{ mode: 'project', project_id: project.id }}
                      label="Talk it through on a walk"
                    />
                  </div>
                </div>
              )}

              {stage === 'build' && blocked && (
                <div
                  className="p-4 rounded-[16px] flex items-center justify-between gap-3"
                  style={{
                    background: 'var(--raised)',
                    border: '1.5px solid var(--edge-bold)',
                    boxShadow: 'var(--shadow-offset)',
                  }}
                >
                  <p className="text-[15px] leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
                    {blocked.waiting ? `Waiting for ${blocked.waiting}.` : `Can start from ${niceDay(blocked.from!)}.`}
                  </p>
                  <button
                    type="button"
                    onClick={() => { void handleUnblock() }}
                    disabled={unblocking}
                    className="px-3.5 py-2 rounded-xl text-[13px] font-semibold whitespace-nowrap flex-shrink-0 transition-colors hover:bg-[var(--raised-2)] disabled:opacity-50"
                    style={{
                      background: 'var(--brand-bg)',
                      color: 'var(--brand-text-primary)',
                      border: '1.5px solid var(--edge-bold)',
                      boxShadow: 'var(--shadow-offset-pressed)',
                    }}
                  >
                    {unblocking ? 'Saving…' : 'Got it'}
                  </button>
                </div>
              )}

              {stage === 'build' && !blocked && (
                <div
                  className="p-4 rounded-[16px] flex flex-wrap items-center justify-between gap-3"
                  style={{
                    background: 'var(--raised)',
                    border: '1.5px solid var(--edge-bold)',
                    boxShadow: 'var(--shadow-offset)',
                  }}
                >
                  <button
                    type="button"
                    disabled={promotingStage !== null}
                    onClick={() => { void handlePromoteStage('active') }}
                    className="neon-button py-2.5 px-5 text-[14px] font-bold disabled:opacity-50"
                  >
                    {promotingStage === 'active' ? 'Starting…' : 'Start making'}
                  </button>
                  <div className="[&_button]:!text-[var(--brand-text-secondary)] [&_button]:hover:!text-[var(--brand-text-primary)]">
                    <MakeEpisodeLink
                      request={{ mode: 'project', project_id: project.id }}
                      label="Talk it through on a walk"
                    />
                  </div>
                </div>
              )}

            </>
          )}
        </section>

        {isActive ? (
          <FoldCard title="More" hint="to tick off, notes, photos">{more}</FoldCard>
        ) : (
          <>
            {space && <FoldCard title="Notes, photos and links">{space}</FoldCard>}
            {sparkedByMemories.length > 0 && (
              <div className="rounded-2xl px-4 pb-1" style={{ background: 'var(--raised)', border: '1px solid var(--edge-bold)' }}>
                <ProjectDetailsFold
                  label="Sparked by"
                  sparkedBy={sparkedByMemories}
                  open={isDetailsOpen}
                  onToggle={() => setDetailsOpen(!isDetailsOpen)}
                />
              </div>
            )}
          </>
        )}

        {isActive && <FinishedItButton project={project} />}
      </div>

      {confirmDialog}
    </div>
  )
}

// Default export for lazy loading
export default ProjectDetailPage
