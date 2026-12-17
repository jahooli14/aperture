/** The ⋯ menu on a note: copy, share, delete. Edit sits beside the title. */
import { useCallback, useState } from 'react'
import { Trash2, Copy, Share2, MoreVertical } from 'lucide-react'
import type { Memory } from '../../types'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { useToast } from '../ui/toast'
import { useConfirmDialog } from '../ui/confirm-dialog'
import { haptic } from '../../utils/haptics'

export function NoteMenu({ memory, onDeleted }: { memory: Memory; onDeleted: () => void }) {
  const { addToast } = useToast()
  const { confirm, dialog } = useConfirmDialog()
  const deleteMemory = useMemoryStore((s) => s.deleteMemory)
  const [open, setOpen] = useState(false)

  const copy = useCallback(() => {
    void navigator.clipboard.writeText(`${memory.title}\n\n${memory.body}`).then(() => {
      haptic.success()
      addToast({ title: 'Copied!', description: 'Thought text copied to clipboard', variant: 'success' })
    })
  }, [memory, addToast])

  const share = useCallback(async () => {
    if (!navigator.share) { copy(); return }
    try {
      await navigator.share({ title: memory.title, text: memory.body })
      haptic.success()
    } catch (error) {
      console.warn('Share cancelled or failed:', error)
    }
  }, [memory, copy])

  const remove = async () => {
    const confirmed = await confirm({
      title: `Delete "${memory.title}"?`,
      description: 'This action cannot be undone. The thought will be permanently removed.',
      confirmText: 'Delete',
      cancelText: 'Cancel',
      variant: 'destructive',
    })
    if (!confirmed) return
    try {
      await deleteMemory(memory.id)
      addToast({ title: 'Thought deleted', description: `"${memory.title}" has been removed.`, variant: 'success' })
      onDeleted()
    } catch (error) {
      addToast({
        title: 'Failed to delete thought',
        description: error instanceof Error ? error.message : 'Try again in a moment.',
        variant: 'destructive',
      })
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="h-11 w-11 flex items-center justify-center rounded-full hover:bg-[var(--raised-2)] transition-colors text-[var(--brand-text-secondary)]"
        aria-label="More options"
        aria-expanded={open}
      >
        <MoreVertical className="h-5 w-5" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-[60]" onClick={() => setOpen(false)} />
          <div className="dialog-surface absolute right-0 top-full mt-2 w-56 max-w-[calc(100vw-3rem)] p-1.5 z-[70]">
            {[
              { label: 'Copy text', icon: Copy, run: copy },
              { label: 'Share', icon: Share2, run: () => void share() },
            ].map(({ label, icon: Icon, run }) => (
              <button
                key={label}
                onClick={() => { setOpen(false); run() }}
                className="w-full px-3.5 py-3 text-left text-[14px] font-medium transition-colors hover:bg-[var(--raised-2)] rounded-xl flex items-center gap-2.5 min-h-[44px]"
                style={{ color: 'var(--brand-text-primary)' }}
              >
                <Icon className="h-4 w-4 flex-shrink-0" /> {label}
              </button>
            ))}
            <button
              onClick={() => { setOpen(false); void remove() }}
              className="w-full px-3.5 py-3 text-left text-[14px] font-medium transition-colors hover:bg-red-500/10 rounded-xl flex items-center gap-2.5 min-h-[44px] text-red-400"
            >
              <Trash2 className="h-4 w-4 flex-shrink-0" /> Delete
            </button>
          </div>
        </>
      )}
      {dialog}
    </div>
  )
}
