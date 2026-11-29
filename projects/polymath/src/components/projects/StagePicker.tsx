/**
 * Where a project sits: Idea / Later / Up next / Making now / Done. One tap moves it
 * (projects?resource=stage writes metadata.stage and the status and state
 * that go with it; Up next uses the same up-next pin mechanism as ProjectsPage).
 * See src/lib/projectStage.ts.
 */

import { useState } from 'react'
import type { Project } from '../../types'
import { api } from '../../lib/apiClient'
import { useProjectStore } from '../../stores/useProjectStore'
import { useToast } from '../ui/toast'
import { isUpNext, projectStage, stageWrite, type Stage } from '../../lib/projectStage'

type PickerOption = 'idea' | 'later' | 'up-next' | 'active' | 'done'

const PICKER_OPTIONS: { id: PickerOption; label: string }[] = [
  { id: 'idea', label: 'Idea' },
  { id: 'later', label: 'Later' },
  { id: 'up-next', label: 'Up next' },
  { id: 'active', label: 'Making now' },
  { id: 'done', label: 'Done' },
]

export function isBuildUpNext(p: Pick<Project, 'metadata' | 'up_next_position'>): boolean {
  return isUpNext(p) || p.up_next_position != null
}

/** The same move, applied locally so the page answers the tap at once. */
export function applyStageLocally(projects: Project[], id: string, stage: Stage): Project[] {
  const write = stageWrite(stage)
  return projects.map(p => {
    if (p.id === id) {
      const metadata: Record<string, unknown> = { ...(p.metadata ?? {}), stage }
      if (stage !== 'build') delete metadata.up_next
      return {
        ...p,
        ...write,
        is_priority: stage === 'active',
        ...(stage !== 'build' ? { up_next_position: null } : {}),
        metadata: metadata as Project['metadata'],
      }
    }
    if (stage === 'active' && (p.state === 'live' || p.is_priority)) {
      const meta = (p.metadata ?? {}) as Record<string, unknown>
      const nextMeta = meta.stage === 'active' ? { ...meta, stage: 'build' } : meta
      return { ...p, state: 'on-deck', is_priority: false, metadata: nextMeta as Project['metadata'] }
    }
    return p
  })
}

export function StagePicker({ project }: { project: Project }) {
  const current = projectStage(project)
  const currentOption: PickerOption = current === 'build'
    ? (isBuildUpNext(project) ? 'up-next' : 'later')
    : current
  const [pendingOption, setPendingOption] = useState<PickerOption | null>(null)
  const { addToast } = useToast()
  const busy = pendingOption !== null
  const activeOption = pendingOption ?? currentOption

  const move = async (option: PickerOption) => {
    if (option === currentOption || busy) return
    const targetStage: Stage = option === 'later' || option === 'up-next' ? 'build' : option
    const before = useProjectStore.getState()
    const prevAll = before.allProjects
    const prevProjects = before.projects

    setPendingOption(option)
    if (targetStage !== current) {
      useProjectStore.setState({
        allProjects: applyStageLocally(prevAll, project.id, targetStage),
        projects: applyStageLocally(prevProjects, project.id, targetStage),
      })
    }

    try {
      if (targetStage !== current) {
        await api.post('projects?resource=stage', { project_id: project.id, stage: targetStage })
      }
      if (option === 'up-next' && project.up_next_position == null) {
        await useProjectStore.getState().setUpNext(project.id)
      } else if (option === 'later') {
        if (project.up_next_position != null) {
          await useProjectStore.getState().setUpNext(project.id)
        }
        if (isUpNext(project)) {
          await useProjectStore.getState().updateProject(project.id, {
            metadata: { ...(project.metadata ?? {}), up_next: false },
          })
        }
      }
      void useProjectStore.getState().fetchProjects()
    } catch (err: any) {
      useProjectStore.setState({ allProjects: prevAll, projects: prevProjects })
      const isCapReached = err?.code === 'up_next_cap_reached'
        || (typeof err?.message === 'string' && err.message.toLowerCase().includes('up next'))
      addToast({
        title: isCapReached ? 'Up next is full (max 3)' : "Couldn't move that",
        description: isCapReached ? 'Move one to Later first.' : 'Try again in a moment.',
        variant: 'destructive',
      })
    } finally {
      setPendingOption(null)
    }
  }

  return (
    <div role="group" aria-label="Where this project sits" className="flex flex-wrap items-center gap-1.5">
      {PICKER_OPTIONS.map(s => (
        <button
          key={s.id}
          type="button"
          onClick={() => { void move(s.id) }}
          className="quiet-pill min-h-[36px] transition-colors"
          aria-pressed={s.id === activeOption}
          data-on={s.id === activeOption ? 'true' : 'false'}
          disabled={busy}
        >
          {s.label}
        </button>
      ))}
    </div>
  )
}
