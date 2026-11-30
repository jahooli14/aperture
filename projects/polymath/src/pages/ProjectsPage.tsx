import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useAuthContext } from '../contexts/AuthContext'
import { SignInNudge } from '../components/SignInNudge'
import { useProjectStore } from '../stores/useProjectStore'
import { useShallow } from 'zustand/react/shallow'
import { StagedProjects, type ProjectStageFilter } from '../components/projects/StagedProjects'
import { groupByStage } from '../lib/projectStage'
import { CreateProjectDialog } from '../components/projects/CreateProjectDialog'
import { useConfirmDialog } from '../components/ui/confirm-dialog'
import { useToast } from '../components/ui/toast'
import { isGraveyard } from '../utils/projectStatus'
import type { Project } from '../types'

export function ProjectsPage() {
  // Auth gate stays in this thin wrapper; the inner component runs all
  // hooks unconditionally so rules-of-hooks holds.
  const { isAuthenticated, loading: authLoading } = useAuthContext()
  if (!authLoading && !isAuthenticated) {
    return (
      <div style={{ backgroundColor: 'var(--brand-bg)' }} className="min-h-screen pt-12">
        <SignInNudge variant="projects" />
      </div>
    )
  }
  return <ProjectsPageInner />
}

function ProjectsPageInner() {
  const navigate = useNavigate()
  const {
    projects: allProjects,
    loading,
    fetchProjects,
    updateProject,
  } = useProjectStore(
    useShallow(s => ({
      projects: s.projects,
      loading: s.loading,
      fetchProjects: s.fetchProjects,
      updateProject: s.updateProject,
    })),
  )
  const { addToast } = useToast()

  // Check for updates on mount if we have no data
  useEffect(() => {
    fetchProjects()
  }, [])

  const { dialog: confirmDialog } = useConfirmDialog()

  // The tag-filter + search controls have moved off this page. All
  // active projects are shown directly; the global search icon in the
  // masthead handles look-ups.
  const projects = React.useMemo(() => Array.isArray(allProjects) ? allProjects : [], [allProjects])

  // Idea / build list / active / done (src/lib/projectStage.ts). The
  // graveyard stays under "What you've built".
  const staged = React.useMemo(() => projects.filter(p => !isGraveyard(p.status)), [projects])
  const graveyard = React.useMemo(() => projects.filter(p => isGraveyard(p.status)), [projects])
  const counts = React.useMemo(() => groupByStage(staged), [staged])

  const handleRevive = async (project: Project) => {
    try {
      await updateProject(project.id, { status: 'dormant' })
      addToast({ title: 'Revived', description: `"${project.title}" is back — find it in the drawer.`, variant: 'success' })
    } catch {
      addToast({ title: "Couldn't revive that", description: 'Try again in a moment.', variant: 'destructive' })
    }
  }

  const [stageFilter, setStageFilter] = useState<ProjectStageFilter>('all')

  const pills: { id: ProjectStageFilter; label: string; show: boolean }[] = [
    { id: 'all', label: 'All', show: true },
    { id: 'active', label: 'Making now', show: counts.active.length > 0 },
    { id: 'build', label: 'Build list', show: counts.build.length > 0 },
    { id: 'idea', label: 'Ideas', show: counts.idea.length > 0 },
    { id: 'done', label: 'Done', show: counts.done.length > 0 || graveyard.length > 0 },
  ]

  useEffect(() => {
    if (stageFilter !== 'all' && !pills.some(p => p.id === stageFilter && p.show)) {
      setStageFilter('all')
    }
  }, [stageFilter, counts.active.length, counts.build.length, counts.idea.length, counts.done.length, graveyard.length])

  return (
    <div className="min-h-screen">
      <div className="max-w-2xl mx-auto px-[18px]">
        <div className="flex items-center gap-2 overflow-x-auto pb-3 pt-1 -mx-[18px] px-[18px]">
          <CreateProjectDialog />
          {pills.filter(x => x.show).map(x => (
            <button
              key={x.id}
              type="button"
              className="quiet-pill min-h-[40px] flex-shrink-0"
              data-on={stageFilter === x.id ? 'true' : undefined}
              onClick={() => setStageFilter(x.id)}
            >
              {x.label}
            </button>
          ))}
        </div>
        <motion.div
          className="page-bottom relative z-10"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          <StagedProjects
            projects={staged} graveyard={graveyard} loading={loading}
            stageFilter={stageFilter}
            onOpen={(id) => navigate(`/projects/${id}`)} onRevive={handleRevive}
          />
        </motion.div>
      </div>
      {confirmDialog}
    </div>
  )
}
