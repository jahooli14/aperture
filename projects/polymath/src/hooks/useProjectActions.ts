import { useNavigate } from 'react-router-dom'
import { useProjectStore } from '../stores/useProjectStore'
import { api } from '../lib/apiClient'
import { useToast } from '../components/ui/toast'
import { GRAVEYARD_STATUS } from '../utils/projectStatus'
import type { Project } from '../types'

type Confirm = (o: { title: string; description: string; confirmText: string; cancelText: string; variant?: 'destructive' | 'default' }) => Promise<boolean>

/** The things you can do to a project from its page: delete, change status,
 *  send to the graveyard, and say a waited-for thing has arrived. */
export function useProjectActions(project: Project | undefined, confirm: Confirm) {
  const navigate = useNavigate()
  const { deleteProject, updateProject } = useProjectStore()
  const { addToast } = useToast()

  const fail = (title: string, error: unknown) => addToast({
    title,
    description: error instanceof Error ? error.message : 'Try again in a moment.',
    variant: 'destructive',
  })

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
      fail('Failed to delete project', error)
    }
  }

  const handleStatusChange = async (newStatus: Project['status']) => {
    if (!project) return
    try {
      await updateProject(project.id, { status: newStatus })
      const said: Record<string, string> = { dormant: 'Parked. It waits on your build list.', active: 'Back in play.', abandoned: 'Sent to the graveyard.' }
      addToast({ title: said[newStatus] ?? 'Saved', variant: 'success' })
    } catch (error) {
      fail('Failed to update status', error)
    }
  }

  const graveyardIt = async () => {
    if (!project) return
    const ok = await confirm({
      title: `Send "${project.title}" to the graveyard?`,
      description: 'It stops surfacing on Home but stays in the graveyard view — you can revive it later.',
      confirmText: 'Send to graveyard',
      cancelText: 'Cancel',
      variant: 'destructive',
    })
    if (ok) void handleStatusChange(GRAVEYARD_STATUS)
  }

  const waitIsOver = async () => {
    if (!project) return
    const m = { ...(project.metadata ?? {}) } as Record<string, unknown>
    const fromSeason = !m.waiting
    delete m.waiting
    try {
      if (fromSeason) await api.post('utilities?resource=season', { action: 'unblock', project_id: project.id })
      else await updateProject(project.id, { metadata: m as Project['metadata'] })
      await useProjectStore.getState().fetchProjects()
      addToast({ title: 'Good. It’s ready to start.', variant: 'success' })
    } catch {
      addToast({ title: "Couldn't save that", description: 'Try again in a moment.', variant: 'destructive' })
    }
  }

  return { handleDelete, handleStatusChange, graveyardIt, waitIsOver }
}
