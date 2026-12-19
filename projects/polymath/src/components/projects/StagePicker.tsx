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
  { id: 'active', label: 'Working on' },
  { id: 'done', label: 'Done' },
]

export function isBuildUpNext(p: Pick<Project, 'metadata' | 'up_next_position'>): boolean {
  return isUpNext(p) || p.up_next_position != null
}

/** The same move, applied locally so the page answers the tap at once.
 *  Same rule as the server (api/_lib/project-stage.ts): Making now never
 *  evicts anything, and only takes Today when nothing else is on it. */
export function applyStageLocally(projects: Project[], id: string, stage: Stage): Project[] {
  const liveElsewhere = projects.some(p => p.id !== id && (p.state === 'live' || p.is_priority))
  const onToday = stage === 'active' && !liveElsewhere
  const write = stageWrite(stage)
  return projects.map(p => {
    if (p.id !== id) return p
    const metadata: Record<string, unknown> = { ...(p.metadata ?? {}), stage }
    if (stage !== 'build') delete metadata.up_next
    return {
      ...p,
      ...write,
      ...(stage === 'active' && !onToday ? { state: 'mull' as const } : {}),
      is_priority: onToday,
      ...(stage !== 'build' ? { up_next_position: null } : {}),
      metadata: metadata as Project['metadata'],
    }
  })
}

/** Puts a project on Today (the big home card): the one on it now stays
 *  Making now, just not on Today. Applied locally first. */
export function putOnTodayLocally(projects: Project[], id: string): Project[] {
  return projects.map(p => {
    if (p.id === id) {
      return { ...p, status: 'active', state: 'live', is_priority: true, up_next_position: null,
        metadata: { ...(p.metadata ?? {}), stage: 'active' } as Project['metadata'] }
    }
    return p.state === 'live' || p.is_priority ? { ...p, state: 'on-deck', is_priority: false } : p
  })
}

/** Takes a project off Up next (metadata.up_next). Through the stage
 *  route: the field is server-owned, so a PATCH is silently ignored. */
export async function unpinUpNext(id: string): Promise<void> {
  const local = (list: Project[]) => list.map(p => {
    if (p.id !== id) return p
    const metadata: Record<string, unknown> = { ...(p.metadata ?? {}) }
    delete metadata.up_next
    return { ...p, metadata: metadata as Project['metadata'] }
  })
  const before = useProjectStore.getState()
  useProjectStore.setState({ allProjects: local(before.allProjects), projects: local(before.projects) })
  try {
    await api.post('projects?resource=stage', { project_id: id, stage: 'build', up_next: false })
  } catch (err) {
    useProjectStore.setState({ allProjects: before.allProjects, projects: before.projects })
    throw err
  }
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
        if (isUpNext(project)) await unpinUpNext(project.id)
      }
      void useProjectStore.getState().fetchProjects(true)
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
          key={`${s.id}-${s.id === activeOption}`}
          type="button"
          onClick={() => { void move(s.id) }}
          className={`quiet-pill min-h-[36px] transition-colors${s.id === activeOption ? ' stage-pop' : ''}`}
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
