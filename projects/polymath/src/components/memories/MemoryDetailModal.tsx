import React, { useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { format } from 'date-fns'
import type { Memory, BridgeWithMemories } from '../../types'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { useProjectStore } from '../../stores/useProjectStore'
import { findWillCome, seenFind } from '../../lib/noteFinds'
import { NEVER_SHOWN_AS_TAG } from '../../lib/internalTags'
import { CACHE_TTL } from '../../lib/cacheConfig'
import { api } from '../../lib/apiClient'
import { supabase } from '../../lib/supabase'
import { newIdeaInput } from '../../lib/projectStage'
import { useToast } from '../ui/toast'
import { haptic } from '../../utils/haptics'
import { EditMemoryDialog } from './EditMemoryDialog'
import { TagEditor } from './TagEditor'
import { NoteThread, type ThreadStep } from './NoteThread'
import { NoteMenu } from './NoteMenu'
import { NoteBody } from './NoteBody'
import { NoteConnected } from './NoteConnected'
import { NoteFiling } from './NoteFiling'

interface MemoryDetailModalProps {
  memory: Memory | null
  isOpen: boolean
  onClose: () => void
  /** Start pulling the thread at once (the "Pull the thread" toast after saving). */
  pull?: boolean
}

// Module-level cache to prevent refetching bridges
const bridgesCache = new Map<string, { bridges: BridgeWithMemories[]; timestamp: number }>()

/**
 * A note, opened. On a phone it is a tall sheet from the bottom that reads
 * like a page: title, then the words in the reading serif, then what the
 * app found, then quiet links. One Edit beside the title, the rest under ⋯.
 */
export const MemoryDetailModal: React.FC<MemoryDetailModalProps> = ({ memory, isOpen, onClose, pull = false }) => {
  const navigate = useNavigate()
  const { addToast } = useToast()
  const fetchBridgesForMemory = useMemoryStore((state) => state.fetchBridgesForMemory)
  const [bridges, setBridges] = useState<BridgeWithMemories[]>([])
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [threadSteps, setThreadSteps] = useState<ThreadStep[]>([])
  const [turningIntoIdea, setTurningIntoIdea] = useState(false)

  useEffect(() => {
    setThreadSteps([])
    setTurningIntoIdea(false)
  }, [memory?.id, isOpen])

  // Opening a note is seeing its find, whether or not the find card shows
  // here (the server and this sheet can disagree on which notes get one):
  // asking for its thread marks it seen, then the Notes dot goes.
  useEffect(() => {
    if (!isOpen || !memory?.id || memory.id.startsWith('temp_')) return
    const id = memory.id
    api.get(`utilities?resource=spark-further&memory_id=${encodeURIComponent(id)}`, { fresh: true })
      .then(() => seenFind(id)).catch(() => { /* the dot waits for next open */ })
  }, [memory?.id, isOpen])

  useEffect(() => {
    if (!isOpen || editDialogOpen) return
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, editDialogOpen, onClose])

  useEffect(() => {
    if (!memory || !isOpen) return
    if (memory.id.startsWith('temp_')) { setBridges([]); return }
    const cached = bridgesCache.get(memory.id)
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) { setBridges(cached.bridges); return }
    void fetchBridgesForMemory(memory.id).then((fetched) => {
      bridgesCache.set(memory.id, { bridges: fetched, timestamp: Date.now() })
      setBridges(fetched)
    })
  }, [memory, isOpen, fetchBridgesForMemory])

  const reloadBridges = useCallback(async () => {
    if (!memory) return
    bridgesCache.delete(memory.id)
    const fetched = await fetchBridgesForMemory(memory.id)
    bridgesCache.set(memory.id, { bridges: fetched, timestamp: Date.now() })
    setBridges(fetched)
  }, [memory, fetchBridgesForMemory])

  const openNote = useCallback((id: string) => { onClose(); navigate(`/memories?id=${id}`) }, [onClose, navigate])

  const handleTurnIntoIdea = useCallback(async () => {
    if (!memory || turningIntoIdea) return
    setTurningIntoIdea(true)
    try {
      const title = (memory.title || memory.body.slice(0, 48)).trim() || 'Untitled idea'
      const threadNotes = threadSteps.map(s => s.text.trim()).filter(Boolean)
      const fullBody = threadNotes.length > 0
        ? `${memory.body.trim()}\n\nPulled thread:\n${threadNotes.map((t, i) => `${i + 1}. ${t}`).join('\n')}`
        : memory.body
      const created = await useProjectStore.getState().createProject(newIdeaInput(title, fullBody))
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (user?.id && created?.id && !memory.id.startsWith('temp_')) {
          await supabase.from('connections').insert({
            user_id: user.id,
            source_type: 'memory',
            source_id: memory.id,
            target_type: 'project',
            target_id: created.id,
            connection_type: 'inspired_by',
            created_by: 'user',
          })
        }
      } catch (connErr) {
        console.warn('[MemoryDetailModal] could not insert inspired_by connection:', connErr)
      }
      haptic.success()
      addToast({ title: 'Turned into an idea', description: `"${created.title}" is ready in Projects.`, variant: 'success' })
      onClose()
      navigate(`/projects/${created.id}`)
    } catch (error) {
      haptic.error()
      addToast({ title: "Couldn't create idea", description: error instanceof Error ? error.message : 'Try again in a moment.', variant: 'destructive' })
    } finally {
      setTurningIntoIdea(false)
    }
  }, [memory, turningIntoIdea, threadSteps, addToast, onClose, navigate])

  if (!isOpen || !memory) return null

  const answer = memory.source_reference?.type === 'spark' || memory.source_reference?.type === 'episode'
  const wantsFind = !answer && !memory.id.startsWith('temp_') &&
    findWillCome(memory.orig_transcript || memory.body, !!memory.checklist_items?.length)

  return (
    <>
      {createPortal(
        <AnimatePresence>
          <motion.div
            key="modal-content"
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-[10000] flex items-end sm:items-center justify-center sm:p-4 modal-backdrop"
            onClick={onClose}
          >
            <motion.div
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 24, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
              className="dialog-surface relative w-full max-w-2xl h-[92dvh] sm:h-auto sm:max-h-[calc(100dvh-4rem)] !rounded-b-none sm:!rounded-b-[16px] px-5 pb-8 pt-3 sm:px-6 overflow-y-auto overscroll-contain"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto mb-2 h-1 w-10 rounded-full sm:hidden" style={{ background: 'var(--edge)' }} aria-hidden />
              <div className="flex items-start justify-between gap-3 mb-5">
                <h2 className="text-[24px] font-bold text-[var(--brand-text-primary)] leading-tight tracking-[-0.01em] flex-1 min-w-0 break-words pt-2">
                  {memory.title}
                </h2>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button type="button" onClick={() => setEditDialogOpen(true)} className="min-h-[44px] px-2 text-[13px] font-medium" style={{ color: 'var(--brand-text-secondary)' }}>
                    Edit
                  </button>
                  <NoteMenu memory={memory} onDeleted={onClose} />
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-11 w-11 flex items-center justify-center rounded-full hover:bg-[var(--raised-2)] transition-colors"
                    style={{ color: 'var(--brand-text-secondary)' }}
                    aria-label="Close"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {answer && memory.source_reference?.title && (
                <p className="mb-4 text-[13px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
                  In answer to: “{memory.source_reference.title}”
                </p>
              )}
              {memory.triage?.bridge_insight && (
                <p className="mb-5 text-[13px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
                  {memory.triage.bridge_insight}
                </p>
              )}

              <NoteBody memory={memory} />

              {wantsFind && (
                <NoteThread
                  key={memory.id}
                  memoryId={memory.id}
                  autoStart={pull}
                  createdAt={memory.created_at}
                  onStepsChange={setThreadSteps}
                  onFoldIntoIdea={() => { void handleTurnIntoIdea() }}
                />
              )}

              {/* Tags show once there are some; adding the first is in Edit. */}
              {(memory.tags ?? []).some(t => !NEVER_SHOWN_AS_TAG.includes(t)) && (
                <TagEditor memoryId={memory.id} initialTags={memory.tags ?? []} />
              )}

              <NoteConnected bridges={bridges} memoryId={memory.id} onOpen={openNote} />
              <NoteFiling
                memory={memory}
                onClose={onClose}
                onTurnIntoIdea={handleTurnIntoIdea}
                turningIntoIdea={turningIntoIdea}
                hideTurnIntoIdea={wantsFind && threadSteps.length > 0}
              />

              <p className="text-[13px] pt-3" style={{ color: 'var(--brand-text-muted)' }}>
                {format(new Date(memory.created_at), 'd MMM yyyy, HH:mm')}
              </p>
            </motion.div>
          </motion.div>
        </AnimatePresence>,
        document.body
      )}

      <EditMemoryDialog
        memory={memory}
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}
        onMemoryUpdated={() => { void reloadBridges() }}
      />
    </>
  )
}
