import React, { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useAuthContext } from '../contexts/AuthContext'
import { SignInNudge } from '../components/SignInNudge'
import { useProjectStore } from '../stores/useProjectStore'
import { useShallow } from 'zustand/react/shallow'
import { StagedProjects } from '../components/projects/StagedProjects'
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

  // The tag-filter + search controls have moved off this page. All
  // active projects are shown directly; the global search icon in the
  // masthead handles look-ups.
  const projects = React.useMemo(() => Array.isArray(allProjects) ? allProjects : [], [allProjects])

  // Idea / build list / active / done (src/lib/projectStage.ts). The
  // graveyard stays under "What you've built".
  const staged = React.useMemo(() => projects.filter(p => !isGraveyard(p.status)), [projects])
  const graveyard = React.useMemo(() => projects.filter(p => isGraveyard(p.status)), [projects])

  const handleRevive = async (project: Project) => {
    try {
      await updateProject(project.id, { status: 'dormant' })
      addToast({ title: 'Revived', description: `"${project.title}" is back — find it on your build list.`, variant: 'success' })
    } catch {
      addToast({ title: "Couldn't revive that", description: 'Try again in a moment.', variant: 'destructive' })
    }
  }

  // No filter pills and no page-level +: every section is already on the
  // page (Ideas and Done fold into stacks), and the dock's + makes a project.
  return (
    <div className="min-h-screen">
      <div className="max-w-2xl mx-auto px-[18px] pt-2">
        <motion.div
          className="page-bottom relative z-10"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          <StagedProjects
            projects={staged} graveyard={graveyard} loading={loading}
            onOpen={(id) => navigate(`/projects/${id}`)} onRevive={handleRevive}
          />
        </motion.div>
      </div>
    </div>
  )
}
