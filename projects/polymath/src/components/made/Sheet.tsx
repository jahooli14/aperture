/** The bottom sheet the "what you made" pieces open in. On the body, like UpdateSheet. */

import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { X } from 'lucide-react'
import { InFieldMic } from '../VoiceInput'
import { useKeyboardInset } from '../../hooks/useKeyboardInset'

export function Sheet({ eyebrow, title, onClose, busy, children }: { eyebrow?: string; title: string; onClose: () => void; busy?: boolean; children: ReactNode }) {
  const headingId = useId()
  const sheetRef = useRef<HTMLDivElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const keyboardInset = useKeyboardInset()
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const busyRef = useRef(busy)
  busyRef.current = busy

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null
    const focusTimer = window.requestAnimationFrame(() => {
      if (!sheetRef.current) return
      const firstInput = sheetRef.current.querySelector<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled]), select:not([disabled])',
      )
      if (firstInput) {
        firstInput.focus()
      } else {
        closeButtonRef.current?.focus()
      }
    })

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!busyRef.current) {
          e.stopPropagation()
          onCloseRef.current()
        }
        return
      }
      if (e.key === 'Tab' && sheetRef.current) {
        const focusable = Array.from(
          sheetRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null)
        if (focusable.length === 0) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.cancelAnimationFrame(focusTimer)
      window.removeEventListener('keydown', onKeyDown)
      previousFocus?.focus?.()
    }
  }, [])

  return createPortal(
    <div
      className="fixed inset-x-0 top-0 z-[60] flex items-end justify-center"
      style={{ bottom: keyboardInset }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
    >
      <motion.div className="absolute inset-0 modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }} onClick={busy ? undefined : onClose} aria-hidden="true" />
      <motion.div
        ref={sheetRef}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        transition={{ type: 'spring', damping: 38, stiffness: 560, mass: 0.4 }}
        className="relative w-full max-w-lg sheet-surface p-5 space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[88dvh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {eyebrow && <p className="eyebrow truncate">{eyebrow}</p>}
            <p id={headingId} className="page-hero-sm text-2xl mt-1">{title}</p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center -mr-2 -mt-1 rounded-full"
            style={{ color: 'var(--brand-text-muted)' }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
      </motion.div>
    </div>,
    document.body,
  )
}

/** Title, a few words (said or typed) and the day it was made. */
export function PieceFieldsForm({ title, setTitle, note, setNote, madeOn, setMadeOn, titlePlaceholder, disabled }: {
  title: string; setTitle: (s: string) => void
  note: string; setNote: (f: (s: string) => string) => void
  madeOn: string; setMadeOn: (s: string) => void
  titlePlaceholder: string; disabled?: boolean
}) {
  const today = new Date().toISOString().slice(0, 10)
  return (
    <div className="space-y-3">
      <input value={title} onChange={e => setTitle(e.target.value)} disabled={disabled} maxLength={120} placeholder={titlePlaceholder} className="field w-full px-3 py-2.5 text-[15px]" aria-label="Title" />
      <NoteField note={note} setNote={setNote} disabled={disabled} />
      <label className="flex items-center justify-between gap-3 text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>
        Made on
        <input type="date" value={madeOn} max={today} onChange={e => setMadeOn(e.target.value || today)} disabled={disabled} className="field px-3 py-2 text-[15px]" />
      </label>
    </div>
  )
}


function NoteField({ note, setNote, disabled }: { note: string; setNote: (f: (s: string) => string) => void; disabled?: boolean }) {
  return (
    <div className="relative">
      <textarea
        value={note}
        onChange={e => { const v = e.target.value; setNote(() => v) }}
        disabled={disabled}
        rows={3}
        maxLength={1200}
        placeholder="A few words about it, if you like. What it's of, who it's for, what you'd change."
        className="field w-full px-3 py-2.5 pr-12 text-[15px]"
        aria-label="A few words"
      />
      <InFieldMic onTranscript={t => setNote(c => (c ? `${c} ${t}` : t))} maxDuration={90} />
    </div>
  )
}
