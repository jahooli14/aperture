/**
 * Where a project sits: Idea / Build list / Active / Done. One tap moves it
 * (projects?resource=stage writes metadata.stage and the status and state
 * that go with it; Active is the live project, the old one goes back to the
 * build list). See src/lib/projectStage.ts.
 */

import { useState } from 'react'
import type { Project } from '../../types'
import { api } from '../../lib/apiClient'
import { useProjectStore } from '../../stores/useProjectStore'
import { useToast } from '../ui/toast'
import { STAGES, projectStage, stageWrite, type Stage } from '../../lib/projectStage'

/** The same move, applied locally so the page answers the tap at once. */
function applyLocally(projects: Project[], id: string, stage: Stage): Project[] {
  const write = stageWrite(stage)
  return projects.map(p => {
    if (p.id === id) {
      const metadata: Record<string, unknown> = { ...(p.metadata ?? {}), stage }
      if (stage !== 'build') delete metadata.up_next
      return { ...p, ...write, is_priority: stage === 'active', metadata: metadata as Project['metadata'] }
    }
    if (stage === 'active' && (p.state === 'live' || p.is_priority)) {
      return { ...p, state: 'on-deck', is_priority: false }
    }
    return p
  })
}

export function StagePicker({ project }: { project: Project }) {
  const current = projectStage(project)
  const [busy, setBusy] = useState(false)
  const { addToast } = useToast()

  const move = async (stage: Stage) => {
    if (stage === current || busy) return
    const before = useProjectStore.getState()
    const prevAll = before.allProjects
    const prevProjects = before.projects
    useProjectStore.setState({
      allProjects: applyLocally(prevAll, project.id, stage),
      projects: applyLocally(prevProjects, project.id, stage),
    })
    setBusy(true)
    try {
      await api.post('projects?resource=stage', { project_id: project.id, stage })
      void useProjectStore.getState().fetchProjects()
    } catch {
      useProjectStore.setState({ allProjects: prevAll, projects: prevProjects })
      addToast({ title: "Couldn't move that", description: 'Try again in a moment.', variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div role="group" aria-label="Where this project sits" className="flex flex-wrap items-center gap-1.5">
      {STAGES.map(s => (
        <button
          key={s.id}
          type="button"
          onClick={() => { void move(s.id) }}
          className="quiet-pill min-h-[36px] transition-colors"
          aria-pressed={s.id === current}
          data-on={s.id === current ? 'true' : 'false'}
          disabled={busy}
        >
          {s.label}
        </button>
      ))}
    </div>
  )
}
