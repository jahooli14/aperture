/**
 * Project Notes — the project's freeform "Content" space.
 *
 * A thin wrapper around the shared RichTextEditor: it owns the "Notes" header,
 * the Saving/Saved indicator, and the debounced autosave to projects.notes_doc.
 * The editing experience itself lives in RichTextEditor so every writing
 * surface in the app behaves the same way.
 */

import { lazy, Suspense, useEffect, useRef, useState, useCallback } from 'react'
import { Loader2, Check } from 'lucide-react'
import { useToast } from '../ui/toast'

const RichTextEditor = lazy(() =>
  import('../ui/RichTextEditor').then(m => ({ default: m.RichTextEditor })),
)
import { useProjectStore } from '../../stores/useProjectStore'

interface ProjectNotesProps {
  projectId: string
  notesDoc?: string | null
  /** Inside the project space: no header of its own, just the writing area and a quiet save mark. */
  embedded?: boolean
}

type SaveState = 'idle' | 'saving' | 'saved'

export function ProjectNotes({ projectId, notesDoc, embedded }: ProjectNotesProps) {
  const { addToast } = useToast()
  const updateProject = useProjectStore(state => state.updateProject)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastSaved = useRef<string>(notesDoc ?? '')
  const savedFlash = useRef<ReturnType<typeof setTimeout> | null>(null)

  const persist = useCallback(async (md: string) => {
    const next = md.trim()
    if (next === lastSaved.current.trim()) return
    lastSaved.current = next
    setSaveState('saving')
    try {
      await updateProject(projectId, { notes_doc: next || null })
      setSaveState('saved')
      if (savedFlash.current) clearTimeout(savedFlash.current)
      savedFlash.current = setTimeout(() => setSaveState('idle'), 1800)
    } catch {
      setSaveState('idle')
      addToast({ title: 'Failed to save notes', description: 'Changes are still here — try again.', variant: 'destructive' })
    }
  }, [projectId, updateProject, addToast])

  // Keep lastSaved in sync with external changes and reset timers/status on project switch.
  useEffect(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    if (savedFlash.current) clearTimeout(savedFlash.current)
    setSaveState('idle')
    lastSaved.current = notesDoc ?? ''
  }, [projectId, notesDoc])

  const onChange = useCallback((md: string) => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => persist(md), 900)
  }, [persist])

  const onBlurSave = useCallback((md: string) => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    persist(md)
  }, [persist])

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    if (savedFlash.current) clearTimeout(savedFlash.current)
  }, [])

  // Empty, it's one line, not a big blank box (8 Dec 2026); it grows as you write.
  const boxHeight = embedded ? (notesDoc?.trim() ? '6rem' : '2.75rem') : '8rem'

  return (
    <div>
      {/* Header */}
      <div className={`flex items-center gap-2 ${embedded ? 'mb-1 justify-end h-4' : 'mb-4'}`}>
        {!embedded && <span className="eyebrow">Notes</span>}
        {!embedded && <div className="h-px flex-grow" style={{ background: 'var(--edge)' }} />}
        <span className="flex items-center gap-1.5 text-[11px] tracking-wide" style={{ color: 'var(--brand-text-secondary)', opacity: saveState === 'idle' ? 0 : 0.55, transition: 'opacity 0.25s' }}>
          {saveState === 'saving' ? <><Loader2 className="h-3 w-3 animate-spin" /> Saving</> : saveState === 'saved' ? <><Check className="h-3 w-3" /> Saved</> : null}
        </span>
      </div>

      <Suspense fallback={<div style={{ minHeight: boxHeight }} />}>
        <RichTextEditor
          value={notesDoc ?? ''}
          onChange={onChange}
          onBlurSave={onBlurSave}
          placeholder={embedded ? "Write about it in your own words…" : "Drop text, links, or images for this project…"}
          enableImages
          showImageRow={!embedded}
          variant={embedded ? 'bare' : 'bordered'}
          minHeight={boxHeight}
        />
      </Suspense>
    </div>
  )
}
