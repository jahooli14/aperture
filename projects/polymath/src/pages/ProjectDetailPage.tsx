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
import { Loader2 } from 'lucide-react'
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
import { isActivelyWorked, readThemes } from '../lib/projectThemes'
import { projectShape, SHAPES } from '../lib/projectShape'
import { Button } from '../components/ui/button'
import { useToast } from '../components/ui/toast'
import { useConfirmDialog } from '../components/ui/confirm-dialog'
import { EditProjectDialog } from '../components/projects/EditProjectDialog'
import { blockedReason } from '../lib/season'
import { FinishedItButton } from '../components/projects/FinishedItButton'
import { StagePicker, isBuildUpNext } from '../components/projects/StagePicker'
import { projectStage, waitingLine, STAGES } from '../lib/projectStage'
import { useProjectPastel } from '../hooks/useProjectPastel'
import { useSparkedBy } from '../hooks/useSparkedBy'
import { useProjectActions } from '../hooks/useProjectActions'
import { useHeroPhoto } from '../hooks/useHeroPhoto'
import { useProjectCover } from '../hooks/useProjectCover'
import type { Project } from '../types'
import { isGraveyard } from '../utils/projectStatus'

import { SubtleBackground } from '../components/SubtleBackground'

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

  const { syncProject } = useProjectStore()
  const [updateOpen, setUpdateOpen] = useState(false)
  const [addingMade, setAddingMade] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState<boolean | null>(null)
  // Where it is (Making now, Up next…) is one pill; tap it to move it.
  // One tap away, not in a menu, but not five pills above the page.
  const [stageOpen, setStageOpen] = useState(false)

  const project = useProjectStore(state => state.allProjects.find(p => p.id === id))
  const updates = useProjectUpdates(project)

  const sparkedByMemories = useSparkedBy(id)

  // Local-first: only block on a loader when the project isn't in the store.
  const [loading, setLoading] = useState(!project)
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
    setDetailsOpen(null)
    void loadProjectDetails()
  }, [id, loadProjectDetails])

  const { handleDelete, handleStatusChange, graveyardIt, waitIsOver } = useProjectActions(project, confirm)

  const noteHeroPhoto = useHeroPhoto(project)
  const heroPhoto = useProjectCover(project, noteHeroPhoto)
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
  const lastTouched = project.last_active || project.updated_at || null
  // Its shape decides the page (projectShape.ts): quick job = move + "Finished it";
  // big project = what it is now + things to tick off; keep at = threads.
  const shape = projectShape(project)
  const shapeLabel = SHAPES.find(s => s.id === shape)?.label ?? 'One-off'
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
  const lastWorked = lastTouched && stage === 'active' ? lastWorkedOn(lastTouched) : null
  const statusLine = [
    // "Up next" isn't repeated here: the stage pill under the card says it.
    waiting ? `Waiting on ${waiting}` : null,
    stage === 'active' && lastWorked ? `Last worked ${lastWorked}` : null,
  ].filter(Boolean).join(' · ')
  const isIdea = stage === 'idea'
  const hideMove = steering || !!blockedReason(project) || isIdea
  const isActive = stage === 'active'
  const showThemes = (isActive || (stage === 'build' && readThemes(project.metadata).length > 0)) && !buried
  const hasDetailsAndHistory = showThemes || sparkedByMemories.length > 0
  const detailsLabel = showThemes ? 'Threads' : 'Sparked by'
  const isDetailsOpen = detailsOpen ?? steering
  // On a project being made the Update box above is where words go, and its
  // newest Update shows there: the space doesn't repeat either.
  const space = <ProjectSpace project={project} addingMade={addingMade} onAddingMadeChange={setAddingMade} lastUpdateAbove={isActive && isOwnWords(project.last_closeout_text)} />

  return (
    <div className="relative" style={{ backgroundColor: 'var(--brand-bg)' }}>
      <SubtleBackground />
      <div className="max-w-2xl mx-auto px-5 sm:px-6 pb-3 pt-3 relative">
        <div className="mb-3">
          <ProjectHero
            project={project}
            pastel={pastel}
            heroPhoto={heroPhoto}
            statusLine={statusLine}
            waiting={waiting}
            onWaitIsOver={() => { void waitIsOver() }}
            onEdit={() => setShowEditDialog(true)}
            onGraveyard={() => { void graveyardIt() }}
            onDelete={() => { void handleDelete() }}
            onCoverChanged={loadProjectDetails}
          />

          {/* Where it is: one pill, opens the choices in place */}
          <div className="mt-3 space-y-2">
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
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-5 sm:px-6 space-y-8">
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
                    <p className="text-[15px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>{project.description}</p>
                  ) : null
                ) : (
                  <WhatItIs project={project} />
                )
              ) : isIdea && hasIdeaSummary ? (
                <WhatItIs project={project} />
              ) : project.description?.trim() ? (
                <p className="text-[15px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>{project.description}</p>
              ) : null}

              {isActive && shape === 'big' && <ProjectParts project={project} />}
            </>
          )}
        </section>

        {space}

        {hasDetailsAndHistory && (
          <ProjectDetailsFold
            project={project}
            label={detailsLabel}
            showThemes={showThemes}
            sparkedBy={sparkedByMemories}
            open={isDetailsOpen}
            onToggle={() => setDetailsOpen(!isDetailsOpen)}
          />
        )}

        {isActive && <FinishedItButton project={project} />}
      </div>

      {confirmDialog}

      <EditProjectDialog hideDescription={isActive && shape !== 'quick'} project={project} isOpen={showEditDialog} onOpenChange={setShowEditDialog} />
    </div>
  )
}

// Default export for lazy loading
export default ProjectDetailPage
