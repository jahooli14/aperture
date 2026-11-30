import React, { useState, useEffect, memo, useCallback, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Edit, Trash2, Copy, Share2, Sprout, Film, Book, Music, MapPin, Gamepad2, Monitor, FileText, Box, CheckSquare, Square, HelpCircle } from 'lucide-react'
import type { Memory } from '../types'
import { useMemoryStore } from '../stores/useMemoryStore'
import { useToast } from './ui/toast'
import { haptic } from '../utils/haptics'
import { ContextMenu, type ContextMenuItem } from './ui/context-menu'
import { useConfirmDialog } from './ui/confirm-dialog'
import { motion } from 'framer-motion'
import { NEVER_SHOWN_AS_TAG } from '../lib/internalTags'
import { NoteAudioButton } from './memories/NoteAudioButton'

/**
 * Collapse markdown into a single readable prose string for card previews.
 * - Bullet/list items → joined inline with " · "
 * - Headers, bold, italic markers stripped
 * - Blank lines collapsed to a single space
 * This lets line-clamp work on actual content, not list chrome.
 */
function toPreviewText(md: string): string {
  const lines = md.split('\n')
  const segments: string[] = []
  const bulletBuffer: string[] = []

  const flushBullets = () => {
    if (bulletBuffer.length > 0) {
      segments.push(bulletBuffer.join(' · '))
      bulletBuffer.length = 0
    }
  }

  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue

    const bulletMatch = line.match(/^[-*•·]\s+(.+)/)
    if (bulletMatch) {
      bulletBuffer.push(bulletMatch[1].replace(/\*\*|__|\*|_/g, '').trim())
      continue
    }

    const numberedMatch = line.match(/^\d+\.\s+(.+)/)
    if (numberedMatch) {
      bulletBuffer.push(numberedMatch[1].replace(/\*\*|__|\*|_/g, '').trim())
      continue
    }

    flushBullets()

    const clean = line
      .replace(/^#{1,6}\s+/, '')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/__(.+?)__/g, '$1')
      .replace(/\*(.+?)\*/g, '$1')
      .replace(/_(.+?)_/g, '$1')
      .replace(/`(.+?)`/g, '$1')
      .trim()

    if (clean) segments.push(clean)
  }

  flushBullets()
  return segments.join(' ')
}

// List type → icon for provenance badge
const LIST_TYPE_ICON: Record<string, React.FC<{ className?: string }>> = {
  film: Film, book: Book, music: Music, place: MapPin, game: Gamepad2,
  tech: Monitor, software: Monitor, article: FileText,
}
const getListIcon = (type?: string) => type ? (LIST_TYPE_ICON[type] || Box) : Box

// Memory type badge config
const MEMORY_TYPE_CONFIG: Record<string, { label: string; bg: string; border: string; text: string }> = {
  insight: {
    label: 'Insight',
    bg: 'rgba(var(--brand-primary-rgb),0.12)',
    border: '1px solid rgba(var(--brand-primary-rgb),0.3)',
    text: 'rgba(var(--brand-primary-rgb),0.9)',
  },
  event: {
    label: 'Event',
    bg: 'rgba(16,185,129,0.12)',
    border: '1px solid rgba(16,185,129,0.3)',
    text: 'rgba(110,231,183,0.9)',
  },
  'quick-note': {
    label: 'Note',
    bg: 'rgba(148,163,184,0.08)',
    border: '1px solid rgba(148,163,184,0.2)',
    text: 'rgba(148,163,184,0.75)',
  },
}

import { OptimizedImage } from './ui/optimized-image'
import { CreateProjectDialog } from './projects/CreateProjectDialog'

const LONG_PRESS_MS = 450

interface MemoryCardProps {
  memory: Memory
  onEdit: (memory: Memory) => void
  onDelete?: (memory: Memory) => void
}

export const MemoryCard = memo(function MemoryCard({ memory, onEdit, onDelete }: MemoryCardProps) {
  const navigate = useNavigate()
  const [showContextMenu, setShowContextMenu] = useState(false)
  const [seedProjectOpen, setSeedProjectOpen] = useState(false)
  const [pressing, setPressing] = useState(false)

  // Long press refs — avoid stale closures and prevent state thrashing
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const didLongPress = useRef(false)
  const pointerMoved = useRef(false)
  const pressOrigin = useRef<{ x: number; y: number } | null>(null)

  const deleteMemory = useMemoryStore((state) => state.deleteMemory)
  const updateChecklistItems = useMemoryStore((state) => state.updateChecklistItems)
  const { addToast } = useToast()
  const { confirm, dialog: confirmDialog } = useConfirmDialog()

  const cancelLongPress = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
    setPressing(false)
  }, [])

  useEffect(() => () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
  }, [])

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    // Only primary button / touch
    if (e.pointerType === 'mouse' && e.button !== 0) return
    didLongPress.current = false
    pointerMoved.current = false
    pressOrigin.current = { x: e.clientX, y: e.clientY }
    setPressing(true)

    longPressTimer.current = setTimeout(() => {
      if (pointerMoved.current) return
      didLongPress.current = true
      setPressing(false)
      haptic.medium?.() ?? haptic.light()
      setShowContextMenu(true)
    }, LONG_PRESS_MS)
  }, [])

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!pressOrigin.current) return
    const dx = Math.abs(e.clientX - pressOrigin.current.x)
    const dy = Math.abs(e.clientY - pressOrigin.current.y)
    if (dx > 6 || dy > 6) {
      pointerMoved.current = true
      cancelLongPress()
      // Release pointer capture so native scroll can take over
      try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId) } catch { /* ignore */ }
    }
  }, [cancelLongPress])

  const handlePointerUp = useCallback(() => {
    cancelLongPress()
  }, [cancelLongPress])

  const handleClick = useCallback(() => {
    if (didLongPress.current) {
      didLongPress.current = false
      return
    }
    haptic.light()
    onEdit(memory)
  }, [memory, onEdit])

  const handleToggleChecklistItem = useCallback((itemId: string) => {
    if (!memory.checklist_items) return
    const updated = memory.checklist_items.map((item) =>
      item.id === itemId ? { ...item, checked: !item.checked } : item
    )
    updateChecklistItems(memory.id, updated)
  }, [memory.id, memory.checklist_items, updateChecklistItems])

  const handleCopyText = useCallback(() => {
    const textToCopy = `${memory.title}\n\n${memory.body}`
    navigator.clipboard.writeText(textToCopy).then(() => {
      haptic.success()
      addToast({ title: 'Copied!', description: 'Thought text copied to clipboard', variant: 'success' })
    })
  }, [memory.title, memory.body, addToast])

  const handleShare = useCallback(async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: memory.title, text: memory.body })
        haptic.success()
      } catch {
        // cancelled
      }
    } else {
      handleCopyText()
    }
  }, [memory.title, memory.body, handleCopyText])

  const handleDelete = useCallback(async () => {
    const confirmed = await confirm({
      title: `Delete "${memory.title}"?`,
      description: 'This action cannot be undone. The thought will be permanently removed.',
      confirmText: 'Delete',
      variant: 'destructive',
    })
    if (confirmed) {
      try {
        await deleteMemory(memory.id)
        addToast({ title: 'Thought deleted', description: `"${memory.title}" has been removed.`, variant: 'success' })
        onDelete?.(memory)
      } catch (error) {
        addToast({
          title: 'Failed to delete thought',
          description: error instanceof Error ? error.message : 'Try again in a moment.',
          variant: 'destructive',
        })
      }
    }
  }, [memory, deleteMemory, addToast, onDelete, confirm])

  const contextMenuItems: ContextMenuItem[] = useMemo(() => [
    {
      label: 'Open',
      icon: <Edit className="h-5 w-5" />,
      onClick: () => onEdit(memory),
    },
    {
      label: 'Grow into project',
      icon: <Sprout className="h-5 w-5" />,
      onClick: () => setSeedProjectOpen(true),
    },
    {
      label: 'Copy text',
      icon: <Copy className="h-5 w-5" />,
      onClick: handleCopyText,
    },
    {
      label: 'Share',
      icon: <Share2 className="h-5 w-5" />,
      onClick: handleShare,
    },
    {
      label: 'Delete',
      icon: <Trash2 className="h-5 w-5" />,
      onClick: handleDelete,
      variant: 'destructive' as const,
    },
  ], [memory, onEdit, handleCopyText, handleShare, handleDelete])

  const isOfflinePending = memory.id.startsWith('offline_') || memory.tags?.includes('offline-pending')
  const typeConfig = memory.memory_type ? MEMORY_TYPE_CONFIG[memory.memory_type] : null
  const displayDate = new Date(memory.audiopen_created_at || memory.created_at).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  })
  // Every tag the app writes for its own bookkeeping, not just
  // offline-pending -- a spark answer's own SPARK_RESPONSE_TAG/
  // SPARK_CORRECTION_TAG used to win this pick and show "spark-response" as
  // the card's tag pill, since they land first in the merged tags array.
  const firstTag = memory.tags?.find(t => !NEVER_SHOWN_AS_TAG.includes(t))

  return (
    <>
      <ContextMenu
        items={contextMenuItems}
        isOpen={showContextMenu}
        onClose={() => setShowContextMenu(false)}
        title={memory.title}
      />

      <motion.div
        // No `layout` here — the MasonryGrid wrapper around every card
        // already tracks layout for the grid reflow; a second FLIP-tracked
        // element nested inside it doubles the position measurement work
        // framer-motion does on every list change, which on a page with
        // dozens of cards on screen is exactly what was making the thoughts
        // page's scroll (triggered reflows from infinite-load) stutter.
        // This element only ever needs a plain scale/opacity press effect.
        animate={{ scale: pressing ? 0.97 : 1, opacity: pressing ? 0.85 : isOfflinePending ? 0.55 : 1 }}
        transition={{ duration: 0.12 }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            onEdit(memory)
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={handleClick}
        className="glass-card break-inside-avoid cursor-pointer select-none touch-pan-y"
        style={{
          // glass-card supplies base translucent fill + hairline border + blur.
          border: isOfflinePending ? '1px solid var(--edge)' : undefined,
        }}
      >
        {/* Title row — no buttons */}
        <div className="flex items-start gap-1.5 px-3.5 pt-3 pb-0">
          <p
            className="flex-1 min-w-0 font-semibold text-[13px] leading-snug line-clamp-2"
            style={{ color: 'var(--brand-text-primary)' }}
          >
            {memory.title}
          </p>
          {memory.audio_path && <NoteAudioButton memoryId={memory.id} hasAudio label={false} />}
        </div>

        {/* Source reference badge */}
        {memory.source_reference?.type === 'list_item' && memory.source_reference.title && (() => {
          const ListIcon = getListIcon(memory.source_reference?.list_type)
          return (
            <div className="px-3.5 pt-1.5">
              {/* Where it came from, said quietly. As a filled amber pill it
                  competed with the thought's own words for attention on a
                  card whose body is 12px. */}
              <span
                className="inline-flex items-center gap-1 text-[11px] font-medium"
                style={{ color: 'var(--brand-text-muted)' }}
              >
                <ListIcon className="w-2.5 h-2.5" />
                {memory.source_reference.title}
              </span>
            </div>
          )
        })()}

        {/* Which question this answers -- processing rewrites title and
            body to the AI's own summary, so without this a spark answer
            reads as an ordinary thought with no trace of what prompted it. */}
        {memory.source_reference?.type === 'spark' && memory.source_reference.title && (
          <div className="px-3.5 pt-1.5">
            <span
              className="inline-flex items-start gap-1 text-[11px] font-medium italic"
              style={{ color: 'var(--brand-text-muted)' }}
            >
              <HelpCircle className="w-2.5 h-2.5 flex-shrink-0 mt-0.5" />
              <span className="line-clamp-1">In answer to: "{memory.source_reference.title}"</span>
            </span>
          </div>
        )}

        {/* Checklist or body preview */}
        {memory.checklist_items && memory.checklist_items.length > 0 ? (
          <div className="px-3.5 pt-2 pb-0 flex flex-col gap-1">
            {memory.checklist_items.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  handleToggleChecklistItem(item.id)
                }}
                className="flex items-center gap-1.5 text-left w-full group"
              >
                {item.checked
                  ? <CheckSquare className="h-3.5 w-3.5 flex-shrink-0" style={{ color: 'rgb(var(--brand-primary-rgb))' }} />
                  : <Square className="h-3.5 w-3.5 flex-shrink-0" style={{ color: 'var(--mut)' }} />
                }
                <span
                  className="text-[12px] leading-relaxed truncate"
                  style={{
                    color: item.checked ? 'var(--brand-text-muted)' : 'var(--brand-text-secondary)',
                    opacity: item.checked ? 0.55 : 1,
                    textDecoration: item.checked ? 'line-through' : 'none',
                  }}
                >
                  {item.text}
                </span>
              </button>
            ))}
            {memory.checklist_items.length > 5 && (
              <p className="text-[11px] pl-[20px] font-medium" style={{ color: 'var(--brand-text-muted)' }}>
                +{memory.checklist_items.length - 5} more
              </p>
            )}
          </div>
        ) : (
          <p
            className="px-3.5 pt-2 pb-0 text-[12px] leading-relaxed line-clamp-4"
            style={{ color: 'var(--brand-text-secondary)' }}
          >
            {toPreviewText(memory.body)}
          </p>
        )}

        {/* Attached Images */}
        {memory.image_urls && memory.image_urls.length > 0 && (
          <div className="mx-3 mt-2 rounded-lg overflow-hidden">
            <div className={`grid gap-0.5 ${memory.image_urls.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
              {memory.image_urls.slice(0, 2).map((url, i) => (
                <div key={url} className="relative">
                  <img src={url} alt="Attachment" className="w-full h-auto block" loading="lazy" decoding="async" />
                  {i === 1 && memory.image_urls!.length > 2 && (
                    <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                      <span className="text-[#f7f3ea] font-semibold text-xs">+{memory.image_urls!.length - 2}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer: one quiet line. It was a ruled-off zone holding a date and
            a bordered pill — chrome for two words. The rule and the pill are
            gone; the words stayed. */}
        <div className="flex items-center gap-1.5 px-3.5 pt-2 pb-3 mt-1 text-[11px]" style={{ color: 'var(--brand-text-muted)' }}>
          <span className="font-medium tabular-nums">{displayDate}</span>
          {(typeConfig || firstTag) && (
            <>
              <span aria-hidden>·</span>
              <span className="truncate capitalize">{typeConfig ? typeConfig.label : firstTag}</span>
            </>
          )}
        </div>
      </motion.div>

      {/* The detail view is the page-level shared MemoryDetailModal, opened
          via onEdit — not a per-card instance. This page can have dozens of
          cards on screen; a portaled modal (plus its own bridge-fetching
          effects and store subscriptions) mounted on every single one, open
          or not, was pure overhead riding along on every scroll-triggered
          re-render. Same reasoning for CreateProjectDialog below: it's a
          genuinely heavy component (chat history, voice prefs, shaping
          state), so it's only mounted once the user actually asks for it. */}
      {seedProjectOpen && (
        <CreateProjectDialog
          isOpen={seedProjectOpen}
          onOpenChange={setSeedProjectOpen}
          hideTrigger
          initialTitle={memory.title}
          initialDescription={memory.body?.slice(0, 500)}
          onCreated={async (projectId) => {
            addToast({
              title: 'Project created',
              description: 'Your thought has been grown into a project.',
              variant: 'success',
              action: { label: 'View project →', onClick: () => navigate(`/projects/${projectId}`) },
            })
            try {
              await fetch('/api/connections', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  source_type: 'memory', source_id: memory.id,
                  target_type: 'project', target_id: projectId,
                  connection_type: 'inspired_by', created_by: 'user',
                  reasoning: 'Project seeded from this thought',
                }),
              })
            } catch {
              // silent fail
            }
          }}
        />
      )}

      {confirmDialog}
    </>
  )
})
