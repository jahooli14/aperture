import { NoteThread } from './NoteThread'
import { findWillCome } from '../../lib/noteFinds'
import React, { useState, useEffect, useCallback, useMemo, Suspense, lazy } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Calendar, Edit, Trash2, Copy, Share2, Link2, CheckSquare, Square, MoreVertical, Lightbulb, FolderPlus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

const MarkdownRenderer = lazy(() =>
  import('../ui/MarkdownRenderer').then(m => ({ default: m.MarkdownRenderer }))
)
import { format } from 'date-fns'
import type { Memory, BridgeWithMemories, Project } from '../../types'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { useProjectStore } from '../../stores/useProjectStore'
import { newIdeaInput, projectStage } from '../../lib/projectStage'
import { useToast } from '../ui/toast'
import { useConfirmDialog } from '../ui/confirm-dialog'
import { haptic } from '../../utils/haptics'
import { EditMemoryDialog } from './EditMemoryDialog'
import { TagEditor } from './TagEditor'
import { GlassCard } from '../ui/GlassCard'
import { CACHE_TTL } from '../../lib/cacheConfig'
import { api } from '../../lib/apiClient'
import { NoteAudioButton } from './NoteAudioButton'


interface MemoryDetailModalProps {
  memory: Memory | null
  isOpen: boolean
  onClose: () => void
  /** Start pulling the thread at once (the "Pull the thread" toast after saving). */
  pull?: boolean
}

// Module-level cache to prevent refetching bridges
const bridgesCache = new Map<string, { bridges: BridgeWithMemories[]; timestamp: number }>()

export const MemoryDetailModal: React.FC<MemoryDetailModalProps> = ({ memory, isOpen, onClose, pull = false }) => {
  const navigate = useNavigate()
  const { addToast } = useToast()
  const { confirm, dialog: confirmDialog } = useConfirmDialog()
  const deleteMemory = useMemoryStore((state) => state.deleteMemory)
  const updateChecklistItems = useMemoryStore((state) => state.updateChecklistItems)
  const fetchBridgesForMemory = useMemoryStore((state) => state.fetchBridgesForMemory)

  const [bridges, setBridges] = useState<BridgeWithMemories[]>([])
  const [bridgesFetched, setBridgesFetched] = useState(false)
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [turningIntoIdea, setTurningIntoIdea] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [addingToProjectId, setAddingToProjectId] = useState<string | null>(null)
  const allProjects = useProjectStore((s) => s.allProjects) ?? []

  useEffect(() => {
    setPickerOpen(false)
    setAddingToProjectId(null)
  }, [memory?.id, isOpen])

  useEffect(() => {
    if (!isOpen || editDialogOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, editDialogOpen, onClose])

  const targetProjects = useMemo(() => {
    const rank = (p: Project): number => {
      const stage = projectStage(p)
      if (stage === 'active') return 0
      if (stage === 'build') return 1
      if (stage === 'idea') return 2
      return 3
    }
    return allProjects
      .filter(p => p.status !== 'completed' && p.status !== 'graveyard' && p.status !== 'archived' && p.status !== 'abandoned')
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, 6)
  }, [allProjects])
  // (insight fetch + banner removed — see render comment below)

  // Uses module-level bridgesCache above

  useEffect(() => {
    if (!memory || !isOpen) return

    const loadBridges = async () => {
      if (memory.id.startsWith('temp_')) {
        setBridges([])
        setBridgesFetched(true)
        return
      }

      const cached = bridgesCache.get(memory.id)
      const now = Date.now()

      if (cached && (now - cached.timestamp) < CACHE_TTL) {
        setBridges(cached.bridges)
        setBridgesFetched(true)
        return
      }

      const fetchedBridges = await fetchBridgesForMemory(memory.id)
      bridgesCache.set(memory.id, { bridges: fetchedBridges, timestamp: now })
      setBridges(fetchedBridges)
      setBridgesFetched(true)
    }

    loadBridges()
  }, [memory, isOpen, fetchBridgesForMemory, bridgesCache])

  const loadMemoryBridges = useCallback(async () => {
    if (!memory) return;
    bridgesCache.delete(memory.id); // Invalidate cache
    const fetchedBridges = await fetchBridgesForMemory(memory.id);
    bridgesCache.set(memory.id, { bridges: fetchedBridges, timestamp: Date.now() });
    setBridges(fetchedBridges);
    setBridgesFetched(true);
  }, [memory, fetchBridgesForMemory, bridgesCache]);

  const handleMemoryClick = useCallback((memoryId: string) => {
    onClose()
    navigate(`/memories?id=${memoryId}`)
  }, [onClose, navigate])

  const handleDelete = async () => {
    if (!memory) return;

    const confirmed = await confirm({
      title: `Delete "${memory.title}"?`,
      description: 'This action cannot be undone. The thought will be permanently removed.',
      confirmText: 'Delete',
      cancelText: 'Cancel',
      variant: 'destructive',
    });

    if (confirmed) {
      try {
        await deleteMemory(memory.id);
        addToast({
          title: 'Thought deleted',
          description: `"${memory.title}" has been removed.`,
          variant: 'success',
        });
        onClose(); // Close modal after deletion
      } catch (error) {
        addToast({
          title: 'Failed to delete thought',
          description: error instanceof Error ? error.message : 'Try again in a moment.',
          variant: 'destructive',
        });
      }
    }
  };

  const handleCopyText = useCallback(() => {
    if (!memory) return;
    const textToCopy = `${memory.title}\n\n${memory.body}`;
    navigator.clipboard.writeText(textToCopy).then(() => {
      haptic.success();
      addToast({
        title: 'Copied!',
        description: 'Thought text copied to clipboard',
        variant: 'success',
      });
    });
  }, [memory, addToast]);

  const handleShare = useCallback(async () => {
    if (!memory) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: memory.title,
          text: memory.body,
        });
        haptic.success();
      } catch (error) {
        console.warn('Share cancelled or failed:', error);
      }
    } else {
      handleCopyText();
    }
  }, [memory, handleCopyText]);


  const handleTurnIntoIdea = async () => {
    if (!memory || turningIntoIdea) return
    setTurningIntoIdea(true)
    try {
      const title = (memory.title || memory.body.slice(0, 48)).trim() || 'Untitled idea'
      const created = await useProjectStore.getState().createProject(newIdeaInput(title, memory.body))
      haptic.success()
      addToast({
        title: 'Turned into an idea',
        description: `"${created.title}" is ready in Projects.`,
        variant: 'success',
      })
      onClose()
      navigate(`/projects/${created.id}`)
    } catch (error) {
      haptic.error()
      addToast({
        title: "Couldn't create idea",
        description: error instanceof Error ? error.message : 'Try again in a moment.',
        variant: 'destructive',
      })
    } finally {
      setTurningIntoIdea(false)
    }
  }

  const handleToggleProjectPicker = () => {
    haptic.light()
    const next = !pickerOpen
    setPickerOpen(next)
    if (next && allProjects.length === 0) {
      void useProjectStore.getState().fetchProjects()
    }
  }

  const handleAddToProject = async (project: Project) => {
    if (!memory || addingToProjectId) return
    setAddingToProjectId(project.id)
    try {
      const { memory: updated } = await api.patch(`memories?id=${memory.id}`, {
        source_reference: { type: 'project', id: project.id },
      }) as { memory?: Memory }
      if (updated) {
        useMemoryStore.setState((state) => ({
          memories: Array.isArray(state.memories)
            ? state.memories.map((m) => (m.id === memory.id ? updated : m))
            : state.memories,
        }))
      }
      window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: project.id } }))
      haptic.success()
      setPickerOpen(false)
      addToast({
        title: `Added to ${project.title}`,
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
      setAddingToProjectId(null)
    }
  }

  if (!isOpen) return null;
  if (!memory) {
    // We shouldn't effect state (onClose) during render, so removing it or wrapping in useEffect if really needed. 
    // But since this is a safeguard, just returning null is safer.
    return null;
  }

  return (
    <>
      {createPortal(
        <AnimatePresence>
          {isOpen && (
            <motion.div
              key="modal-content"
              role="dialog"
              aria-modal="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[10000] flex items-center justify-center p-3 sm:p-4 modal-backdrop"
              onClick={onClose}
            >
              <motion.div
                initial={{ y: 20, opacity: 0, scale: 0.95 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: 20, opacity: 0, scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                className="dialog-surface relative w-full max-w-2xl max-h-[calc(100vh-4rem)] sm:max-h-[calc(100vh-8rem)] p-5 sm:p-6 overflow-y-auto overscroll-contain"
                onClick={(e) => e.stopPropagation()} // Prevent modal from closing when clicking inside
              >
                <div className="flex items-start justify-between gap-3 mb-4">
                  <h2 className="text-xl sm:text-2xl font-bold text-[var(--brand-text-primary)] leading-tight flex-1 min-w-0 break-words pt-1">
                    {memory.title}
                  </h2>

                  <div className="flex items-center gap-1.5 flex-shrink-0 z-20">
                    <button
                      type="button"
                      onClick={() => setEditDialogOpen(true)}
                      className="h-11 px-3.5 flex items-center gap-1.5 rounded-full text-sm font-semibold transition-colors bg-[var(--raised-2)] hover:opacity-90 active:scale-95"
                      style={{ color: 'var(--brand-text-primary)', border: '1px solid var(--edge)' }}
                      aria-label="Edit note"
                    >
                      <Edit className="h-4 w-4 flex-shrink-0" />
                      <span>Edit</span>
                    </button>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setMenuOpen(v => !v)}
                        className="h-11 w-11 flex items-center justify-center rounded-full hover:bg-[var(--raised-2)] transition-colors text-[var(--brand-text-secondary)]"
                        aria-label="More options"
                        aria-expanded={menuOpen}
                      >
                        <MoreVertical className="h-5 w-5" />
                      </button>

                      {menuOpen && (
                        <>
                          <div className="fixed inset-0 z-[60]" onClick={() => setMenuOpen(false)} />
                          <div
                            className="dialog-surface absolute right-0 top-full mt-2 w-56 max-w-[calc(100vw-3rem)] p-1.5 z-[70]"
                          >
                            {[
                              { label: 'Copy text', icon: Copy, run: handleCopyText },
                              { label: 'Share', icon: Share2, run: handleShare },
                            ].map(({ label, icon: Icon, run }) => (
                              <button
                                key={label}
                                onClick={() => { setMenuOpen(false); run() }}
                                className="w-full px-3.5 py-3 text-left text-[14px] font-medium transition-colors hover:bg-white/[0.05] rounded-xl flex items-center gap-2.5 min-h-[44px]"
                                style={{ color: 'var(--brand-text-primary)', opacity: 0.9 }}
                              >
                                <Icon className="h-4 w-4 flex-shrink-0" /> {label}
                              </button>
                            ))}
                            <button
                              onClick={() => { setMenuOpen(false); handleDelete() }}
                              className="w-full px-3.5 py-3 text-left text-[14px] font-medium transition-colors hover:bg-red-500/10 rounded-xl flex items-center gap-2.5 min-h-[44px] text-red-400"
                            >
                              <Trash2 className="h-4 w-4 flex-shrink-0" /> Delete
                            </button>
                          </div>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={onClose}
                      className="h-11 w-11 flex items-center justify-center rounded-full hover:bg-[var(--raised-2)] bg-[var(--raised-2)] transition-colors"
                      style={{ color: 'var(--brand-text-primary)' }}
                      aria-label="Close"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                </div>

                {(memory.source_reference?.type === 'spark' || memory.source_reference?.type === 'episode') && memory.source_reference.title && (
                  <p
                    className="mb-4 text-sm italic leading-relaxed pr-2"
                    style={{ color: 'var(--brand-text-secondary)' }}
                  >
                    In answer to: "{memory.source_reference.title}"
                  </p>
                )}

                {memory.triage?.bridge_insight && (
                  <p
                    className="mb-5 text-sm italic leading-relaxed pr-2"
                    style={{
                      color: 'var(--brand-text-secondary)',
                      fontFamily: 'var(--brand-font-body)',
                    }}
                  >
                    {memory.triage.bridge_insight}
                  </p>
                )}

              {/* AI Insight banner removed — the placeholder copy
                  ("No connections yet — this thought is still finding
                  its place") added clutter on most thoughts and the
                  signal value was low. Connections still run in the
                  background mesh and feed downstream surfaces. */}

              <div className="mb-6">
                {memory.checklist_items && memory.checklist_items.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    {memory.checklist_items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (!memory.checklist_items) return
                          const updated = memory.checklist_items.map((i) =>
                            i.id === item.id ? { ...i, checked: !i.checked } : i
                          )
                          updateChecklistItems(memory.id, updated)
                        }}
                        className="flex items-start gap-3 text-left w-full group py-0.5"
                      >
                        {item.checked
                          ? <CheckSquare className="h-5 w-5 flex-shrink-0 mt-0.5" style={{ color: 'var(--peach)' }} />
                          : <Square className="h-5 w-5 flex-shrink-0 mt-0.5" style={{ color: 'var(--mut)' }} />
                        }
                        <span
                          className="text-base"
                          style={{
                            color: item.checked ? 'var(--mut)' : 'var(--txt)',
                            textDecoration: item.checked ? 'line-through' : 'none',
                          }}
                        >
                          {item.text}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <Suspense fallback={null}>
                    <MarkdownRenderer
                      content={memory.body}
                      className="text-base"
                      style={{ color: 'var(--txt)' }}
                    />
                  </Suspense>
                )}
                {memory.audio_path && (
                  <div className="mt-3"><NoteAudioButton memoryId={memory.id} hasAudio /></div>
                )}
                {memory.image_urls && memory.image_urls.length > 0 && (
                  <div className={`mt-4 grid gap-4 ${memory.image_urls.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    {memory.image_urls.map((url, i) => (
                      <div key={i} className="aspect-[4/3] rounded-xl overflow-hidden bg-[var(--raised)]" style={{ border: '1px solid var(--edge)' }}>
                        <img src={url} alt={`Attachment ${i + 1}`} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Themes are extracted automatically and read by
                  project-genesis clustering — they were never a second list
                  for you to curate. Two editable chip rows on one card was
                  just the same job asked twice; tags are the one you own. */}
              {memory.source_reference?.type !== 'spark' && memory.source_reference?.type !== 'episode' && !memory.id.startsWith('temp_') && findWillCome(memory.orig_transcript || memory.body, !!memory.checklist_items?.length) && (
                <NoteThread key={memory.id} memoryId={memory.id} autoStart={pull} createdAt={memory.created_at} />
              )}

              <TagEditor memoryId={memory.id} initialTags={memory.tags ?? []} />

              {/* Connected Thoughts (Bridges) */}
              {bridges.length > 0 && (
                <div className="mb-6">
                  <div className="flex items-center gap-2 mb-3">
                    <Link2 className="h-3.5 w-3.5" style={{ color: 'var(--brand-primary)' }} />
                    <span className="text-xs font-medium" style={{ color: 'var(--brand-text-secondary)' }}>
                      Connected Thoughts
                    </span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded-full" style={{ background: 'var(--raised-2)', color: 'var(--brand-text-muted)' }}>
                      {bridges.length}
                    </span>
                  </div>
                  <div className="flex flex-col gap-2">
                    {bridges.map((bridge) => {
                      const connectedMemory = bridge.memory_a.id === memory.id ? bridge.memory_b : bridge.memory_a
                      const bridgeTypeLabels: Record<string, string> = {
                        entity_match: 'Entity',
                        semantic_similarity: 'Semantic',
                        temporal_proximity: 'Temporal',
                      }
                      return (
                        <button
                          key={bridge.id}
                          onClick={() => handleMemoryClick(connectedMemory.id)}
                          className="flex items-start gap-3 w-full text-left px-3 py-2.5 rounded-xl transition-all hover:bg-[var(--raised-2)] active:scale-[0.98]"
                          style={{
                            background: 'var(--raised-2)',
                            border: '1px solid var(--edge)',
                          }}
                        >
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate" style={{ color: 'var(--brand-text-primary)' }}>
                              {connectedMemory.title}
                            </p>
                            <p className="text-xs line-clamp-1 mt-0.5" style={{ color: 'var(--brand-text-muted)' }}>
                              {connectedMemory.body}
                            </p>
                          </div>
                          <span
                            className="flex-shrink-0 px-1.5 py-0.5 rounded-md text-[11px] font-medium mt-0.5"
                            style={{
                              background: 'var(--raised-2)',
                              border: '1px solid var(--edge)',
                              color: 'var(--mut)',
                            }}
                          >
                            {bridgeTypeLabels[bridge.bridge_type] || bridge.bridge_type}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Compact action bar: turn into an idea or add to an existing project */}
              <div className="pt-5 mt-5 border-t border-[var(--glass-surface-hover)] space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={turningIntoIdea}
                    onClick={() => { void handleTurnIntoIdea() }}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 transition-transform active:scale-[0.98] disabled:opacity-60"
                    style={{
                      background: 'var(--butter)',
                      color: '#11152a',
                      border: '1.5px solid #11152a',
                    }}
                  >
                    <Lightbulb className="h-3.5 w-3.5 flex-shrink-0" />
                    <span>{turningIntoIdea ? 'Creating idea…' : 'Turn into an idea'}</span>
                  </button>
                  <button
                    type="button"
                    aria-expanded={pickerOpen}
                    onClick={handleToggleProjectPicker}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors bg-[var(--raised-2)] hover:opacity-90"
                    style={{
                      color: 'var(--brand-text-primary)',
                      border: '1px solid var(--edge)',
                    }}
                  >
                    <FolderPlus className="h-3.5 w-3.5 flex-shrink-0" />
                    <span>Add to project</span>
                  </button>
                </div>

                {pickerOpen && (
                  <div
                    className="p-3 rounded-xl space-y-2"
                    style={{ background: 'var(--raised-2)', border: '1px solid var(--edge)' }}
                  >
                    <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em]" style={{ color: 'var(--mut)' }}>
                      Link to a project or idea
                    </p>
                    {targetProjects.length === 0 ? (
                      <p className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>
                        No active projects or ideas yet. Try “Turn into an idea” instead.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {targetProjects.map((project) => {
                          const isSaving = addingToProjectId === project.id
                          return (
                            <button
                              key={project.id}
                              type="button"
                              disabled={addingToProjectId !== null}
                              onClick={() => { void handleAddToProject(project) }}
                              className="min-h-[34px] px-3 py-1 rounded-full text-[12px] font-semibold transition-colors disabled:opacity-50"
                              style={{
                                background: 'var(--raised)',
                                color: 'var(--brand-text-primary)',
                                border: '1px solid var(--edge-bold)',
                              }}
                            >
                              {isSaving ? 'Adding…' : project.title}
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Timestamp */}
              <div className="flex items-center gap-2 text-xs pt-4 mt-4 border-t border-[var(--glass-surface-hover)]" style={{ color: "var(--brand-text-muted)" }}>
                <Calendar className="h-3 w-3" />
                <span>{format(new Date(memory.created_at), 'PPPp')}</span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
        document.body
      )}

      {/* Confirm dialog rendered outside AnimatePresence so it survives modal close */}
      {confirmDialog}

      <EditMemoryDialog
        memory={memory}
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}
        onMemoryUpdated={() => loadMemoryBridges()} // Reload bridges if memory content changes
      />
    </>
  );
};
