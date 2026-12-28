/** Quiet links under a note: turn it into an idea, or add it to a project. */
import { useMemo, useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check } from 'lucide-react'
import type { Memory, Project } from '../../types'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { useProjectStore } from '../../stores/useProjectStore'
import { newIdeaInput, projectStage } from '../../lib/projectStage'
import { noteProjectId } from '../../lib/notesList'
import { useToast } from '../ui/toast'
import { haptic } from '../../utils/haptics'
import { api } from '../../lib/apiClient'

const rank = (p: Project): number => {
  const stage = projectStage(p)
  return stage === 'active' ? 0 : stage === 'build' ? 1 : stage === 'idea' ? 2 : 3
}

export function NoteFiling({
  memory,
  onClose,
  onTurnIntoIdea,
  turningIntoIdea,
  hideTurnIntoIdea = false,
}: {
  memory: Memory
  onClose: () => void
  onTurnIntoIdea?: () => Promise<void> | void
  turningIntoIdea?: boolean
  hideTurnIntoIdea?: boolean
}) {
  const navigate = useNavigate()
  const { addToast } = useToast()
  const allProjects = useProjectStore((s) => s.allProjects) ?? []
  const [localTurning, setLocalTurning] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [showAllProjects, setShowAllProjects] = useState(false)
  const [adding, setAdding] = useState<string | null>(null)
  const turning = turningIntoIdea ?? localTurning

  useEffect(() => { setPickerOpen(false); setShowAllProjects(false); setAdding(null) }, [memory.id])

  const filedProjectId = noteProjectId(memory)
  const filedProject = useMemo(
    () => (filedProjectId ? allProjects.find(p => p.id === filedProjectId) ?? null : null),
    [allProjects, filedProjectId],
  )

  const allTargets = useMemo(() => allProjects
    .filter(p => p.status !== 'completed' && p.status !== 'graveyard' && p.status !== 'archived' && p.status !== 'abandoned')
    .sort((a, b) => rank(a) - rank(b)), [allProjects])
  const targets = showAllProjects ? allTargets : allTargets.slice(0, 6)

  const fail = (title: string, error: unknown) => {
    haptic.error()
    addToast({ title, description: error instanceof Error ? error.message : 'Try again in a moment.', variant: 'destructive' })
  }

  const turnIntoIdea = async () => {
    if (onTurnIntoIdea) {
      await onTurnIntoIdea()
      return
    }
    if (localTurning) return
    setLocalTurning(true)
    try {
      const title = (memory.title || memory.body.slice(0, 48)).trim() || 'Untitled idea'
      const created = await useProjectStore.getState().createProject(newIdeaInput(title, memory.body))
      haptic.success()
      addToast({ title: 'Turned into an idea', description: `"${created.title}" is ready in Projects.`, variant: 'success' })
      onClose()
      navigate(`/projects/${created.id}`)
    } catch (error) { fail("Couldn't create idea", error) } finally { setLocalTurning(false) }
  }

  const togglePicker = () => {
    haptic.light()
    const next = !pickerOpen
    setPickerOpen(next)
    if (next && allProjects.length === 0) void useProjectStore.getState().fetchProjects()
  }

  const addToProject = async (project: Project) => {
    if (adding) return
    if (project.id === filedProjectId) {
      setPickerOpen(false)
      return
    }
    setAdding(project.id)
    try {
      const { memory: updated } = await api.patch(`memories?id=${memory.id}`, {
        source_reference: { type: 'project', id: project.id },
      }) as { memory?: Memory }
      if (updated) {
        useMemoryStore.setState((state) => ({
          memories: Array.isArray(state.memories) ? state.memories.map((m) => (m.id === memory.id ? updated : m)) : state.memories,
        }))
      }
      window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: project.id } }))
      if (filedProjectId) {
        window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: filedProjectId } }))
      }
      haptic.success()
      setPickerOpen(false)
      addToast({ title: `Added to ${project.title}`, variant: 'success' })
    } catch (error) { fail("Couldn't add to project", error) } finally { setAdding(null) }
  }

  const link = 'min-h-[44px] text-[13px] font-medium'
  return (
    <div className="pt-2 border-t" style={{ borderColor: 'var(--edge)' }}>
      <div className="flex flex-wrap items-center gap-x-6">
        {filedProject && (
          <button
            type="button"
            onClick={() => {
              onClose()
              navigate(`/projects/${filedProject.id}`)
            }}
            className={`${link} underline underline-offset-2`}
            style={{ color: 'var(--brand-text-primary)' }}
          >
            On {filedProject.title} ↗
          </button>
        )}
        {!hideTurnIntoIdea && (
          <button type="button" disabled={turning} onClick={() => { void turnIntoIdea() }} className={`${link} disabled:opacity-60`} style={{ color: 'var(--brand-text-secondary)' }}>
            {turning ? 'Creating idea…' : 'Turn into an idea'}
          </button>
        )}
        <button
          type="button"
          aria-expanded={pickerOpen}
          onClick={togglePicker}
          className={`${link} font-semibold underline underline-offset-4`}
          style={{ color: 'var(--txt)' }}
        >
          {filedProject ? 'Move project' : '+ Add to project'}
        </button>
      </div>
      {pickerOpen && (
        <div className="pb-2">
          {allTargets.length === 0 ? (
            <p className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>No active projects or ideas yet. Try “Turn into an idea” instead.</p>
          ) : (
            <>
              <ul>
                {targets.map((project) => {
                  const isCurrent = project.id === filedProjectId
                  return (
                    <li key={project.id} className="border-b" style={{ borderColor: 'var(--edge)' }}>
                      <button
                        type="button"
                        disabled={adding !== null}
                        onClick={() => { void addToProject(project) }}
                        className="w-full text-left min-h-[44px] py-2 text-[15px] font-medium flex items-center justify-between gap-2 disabled:opacity-50"
                        style={{ color: 'var(--brand-text-primary)' }}
                      >
                        <span className="truncate">{adding === project.id ? 'Adding…' : project.title}</span>
                        {isCurrent && <Check className="h-4 w-4 shrink-0" style={{ color: 'var(--brand-text-muted)' }} aria-label="Current project" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
              {allTargets.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllProjects(v => !v)}
                  className="min-h-[40px] mt-1 text-[13px] font-medium underline underline-offset-2 hover:opacity-80"
                  style={{ color: 'var(--brand-text-secondary)' }}
                >
                  {showAllProjects ? 'Show fewer' : `Show all (${allTargets.length})`}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
