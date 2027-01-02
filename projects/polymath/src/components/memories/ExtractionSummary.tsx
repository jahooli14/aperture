import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Lightbulb, BookOpen, ListPlus, ArrowRight, Sparkles } from 'lucide-react'
import { useJourneyStore } from '../../stores/useJourneyStore'
import { useProjectStore } from '../../stores/useProjectStore'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { CreateProjectDialog } from '../projects/CreateProjectDialog'
import { api } from '../../lib/apiClient'
import { useToast } from '../ui/toast'
import { haptic } from '../../utils/haptics'
import type { Memory } from '../../types'

interface ExtractionDetail {
  memoryId: string
  title?: string | null
  body?: string | null
  triageCategory: string | null
  suggestedProjectId: string | null
}

/** How long the line stays up on its own. */
const AUTO_DISMISS_MS = 8000

/**
 * After a thought is saved: ONE line saying where it went, and only when it
 * went somewhere — "Added to <project>", "Added to a list", "Sounds like a
 * project". The topic/people/tone counts and the model's "bridge" remark are
 * gone: they described the machine, not what happened to the thought, and the
 * bridge was the app offering ideas straight after you'd spoken.
 */
export function ExtractionSummary() {
  const navigate = useNavigate()
  const { addToast } = useToast()
  const [extraction, setExtraction] = useState<ExtractionDetail | null>(null)
  const [visible, setVisible] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [linking, setLinking] = useState(false)
  const { incrementDataPoints, onboardingCompletedAt } = useJourneyStore()
  const allProjects = useProjectStore(s => s.allProjects)
  const memories = useMemoryStore(s => s.memories)

  useEffect(() => {
    const handleExtraction = (e: CustomEvent<ExtractionDetail>) => {
      setExtraction(e.detail)
      setVisible(true)
      if (onboardingCompletedAt) incrementDataPoints()
    }
    window.addEventListener('memory-extracted', handleExtraction as EventListener)
    return () => window.removeEventListener('memory-extracted', handleExtraction as EventListener)
  }, [onboardingCompletedAt])

  useEffect(() => {
    if (!visible) return
    const id = window.setTimeout(() => setVisible(false), AUTO_DISMISS_MS)
    return () => window.clearTimeout(id)
  }, [visible, extraction])

  const project = extraction?.suggestedProjectId
    ? allProjects.find(p => p.id === extraction.suggestedProjectId)
    : undefined
  const category = extraction?.triageCategory ?? null
  const capturedMemory = extraction?.memoryId
    ? memories.find(m => m.id === extraction.memoryId)
    : undefined
  const capturedTitle = extraction?.title || capturedMemory?.title || undefined
  const capturedBody = extraction?.body || capturedMemory?.body || undefined

  const handleAddToProject = async (target: { id: string; title: string }) => {
    if (!extraction?.memoryId || linking) return
    setLinking(true)
    try {
      const { memory: updated } = await api.patch(`memories?id=${extraction.memoryId}`, {
        source_reference: { type: 'project', id: target.id },
      }) as { memory?: Memory }
      if (updated) {
        useMemoryStore.setState((state) => ({
          memories: Array.isArray(state.memories)
            ? state.memories.map((m) => (m.id === extraction.memoryId ? updated : m))
            : state.memories,
        }))
      }
      window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: target.id } }))
      haptic.success()
      setVisible(false)
      addToast({
        title: `Added to ${target.title}`,
        variant: 'success',
      })
    } catch (error) {
      haptic.error()
      addToast({
        title: "Couldn't add to project",
        description: error instanceof Error ? error.message : 'Try again in a moment.',
        variant: 'destructive',
      })
    } finally {
      setLinking(false)
    }
  }

  const openThink = () => {
    haptic.light()
    setVisible(false)
    const target = project?.id ? `/think?project=${encodeURIComponent(project.id)}` : '/think'
    navigate(target, {
      state: {
        seedText: capturedBody || capturedTitle || undefined,
        projectId: project?.id,
        projectTitle: project?.title,
      },
    })
  }

  const hasSubstance = Boolean(capturedBody && capturedBody.trim().length >= 35)

  const line = (() => {
    if (!extraction) return null
    if (category === 'new_project_idea') {
      return (
        <>
          <Lightbulb className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--brand-primary)' }} />
          <span className="text-xs" style={{ color: 'var(--brand-text-secondary)' }}>Sounds like a project —</span>
          {project && (
            <button
              type="button"
              disabled={linking}
              onClick={() => { void handleAddToProject(project) }}
              className="text-xs font-bold underline disabled:opacity-50"
              style={{ color: 'var(--brand-primary)' }}
            >
              {linking ? 'adding…' : `add to ${project.title}`}
            </button>
          )}
          <button
            type="button"
            disabled={linking}
            onClick={() => { setVisible(false); setCreateOpen(true) }}
            className="text-xs font-bold underline disabled:opacity-50"
            style={{ color: 'var(--brand-primary)' }}
          >
            start something new
          </button>
        </>
      )
    }
    if (category === 'task_update' && project) {
      return (
        <>
          <ArrowRight className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--brand-primary)' }} />
          <span className="text-xs" style={{ color: 'var(--brand-text-secondary)' }}>Added to</span>
          <button onClick={() => { setVisible(false); navigate(`/projects/${project.id}`) }} className="text-xs font-bold underline" style={{ color: 'var(--brand-primary)' }}>
            {project.title}
          </button>
          {hasSubstance && (
            <>
              <span className="text-xs" style={{ color: 'var(--brand-text-muted)' }}>·</span>
              <button type="button" onClick={openThink} className="text-xs font-bold underline inline-flex items-center gap-1" style={{ color: 'var(--brand-primary)' }}>
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                Talk it out →
              </button>
            </>
          )}
        </>
      )
    }
    if (category === 'list_item') {
      return (
        <>
          <ListPlus className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--brand-primary)' }} />
          <span className="text-xs" style={{ color: 'var(--brand-text-secondary)' }}>Added to a list.</span>
          <button onClick={() => { setVisible(false); navigate('/lists') }} className="text-xs font-bold underline" style={{ color: 'var(--brand-primary)' }}>
            see lists
          </button>
        </>
      )
    }
    if (category === 'reading_lead') {
      return (
        <>
          <BookOpen className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--brand-primary)' }} />
          <span className="text-xs" style={{ color: 'var(--brand-text-secondary)' }}>Added to your reading queue.</span>
          <button onClick={() => { setVisible(false); navigate('/lists?tab=reading') }} className="text-xs font-bold underline" style={{ color: 'var(--brand-primary)' }}>
            open
          </button>
        </>
      )
    }
    if (hasSubstance) {
      return (
        <>
          <Sparkles className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--brand-primary)' }} />
          <span className="text-xs" style={{ color: 'var(--brand-text-secondary)' }}>
            {project ? `Connects to ${project.title} —` : 'Kept —'}
          </span>
          <button type="button" onClick={openThink} className="text-xs font-bold underline" style={{ color: 'var(--brand-primary)' }}>
            Talk it out →
          </button>
        </>
      )
    }
    return null
  })()

  return (
    <>
      <CreateProjectDialog
        isOpen={createOpen}
        onOpenChange={setCreateOpen}
        hideTrigger
        initialTitle={capturedTitle}
        initialDescription={capturedBody}
      />
      <AnimatePresence>
        {visible && line && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ type: 'spring', damping: 20, stiffness: 300 }}
            className="fixed bottom-24 left-4 right-4 z-50 md:left-1/2 md:-translate-x-1/2 md:w-auto md:max-w-sm"
          >
            <div className="dialog-surface px-4 py-3 flex items-center gap-2 flex-wrap">
              {line}
              <button
                onClick={() => setVisible(false)}
                className="ml-auto flex-shrink-0 p-1 rounded-md transition-colors hover:bg-[var(--raised-2)]"
                style={{ color: 'var(--brand-text-muted)' }}
                title="Dismiss"
                aria-label="Dismiss"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
