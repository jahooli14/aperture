/**
 * "Update" — the one button on a project. Say (or type) where you got to.
 *
 * It replaced Go, which was a timer around an empty screen: nobody presses
 * start and stop, and counting minutes felt like a timesheet. A sentence is
 * easy, and it feeds everything: the note is filed under THIS project (no
 * guessing which), the "Keep in mind" lines are re-read against it, a one-off
 * project's next move is logged as done and the next one written, the line on
 * the card becomes your own words, and the day counts on the monthly mirror.
 * api/_lib/project-update.ts.
 *
 * Saving closes the sheet at once: the reading (ticks, threads, the move)
 * runs behind it and a toast says what changed (lib/updateInBackground.ts).
 * Owner, 10 Dec 2026: "This screen takes too long and should be handed off
 * and done in the background."
 *
 * The same sheet answers a fork ("the pole, or the wires?") on a project that
 * is waiting for its first move.
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { Loader2, X } from 'lucide-react'
import { api } from '../../lib/apiClient'
import { saveUpdateInBackground, type UpdateReply } from '../../lib/updateInBackground'
import { useToast } from '../ui/toast'
import { useProjectStore } from '../../stores/useProjectStore'
import { readStoredMove, useMoveStore } from '../../stores/useMoveStore'
import { InFieldMic } from '../VoiceInput'
import { useKeyboardInset } from '../../hooks/useKeyboardInset'
import { splitDoneWhen } from '../../lib/moveText'
import { projectShape } from '../../lib/projectShape'
import type { Project } from '../../types'

interface Result {
  move?: { text: string; kind: 'move' | 'fork' }
}

export function UpdateSheet({ project, onClose, onAddMade }: {
  project: Project
  onClose: () => void
  /** On the project page: offer to add a photo or link of what was made. */
  onAddMade?: () => void
}) {
  const stored = readStoredMove(project.metadata, project.last_closeout_text)
  const fork = stored?.kind === 'fork' ? stored.text : null
  const repeating = !!(project.metadata as { cycle?: unknown } | undefined)?.cycle
  const shape = projectShape(project)
  // After a session people dump loose thoughts ("this bit works, the
  // landlord's good, maybe she leaves earlier"), not a report. The sheet
  // asks for that and does the sorting; only a quick job is read against
  // its move, so only it asks where they got to.
  const updateHint =
    shape === 'big'
      ? 'Say whatever’s on your mind from the session: what worked, what didn’t, any hunches. It sorts it out.'
      : shape === 'ongoing'
      ? 'What you practised, a piece you finished, or anything that struck you.'
      : 'One sentence on where you got to.'
  const heading = shape === 'quick' ? 'Where did you get to?' : 'How did it go?'
  const example = shape === 'big'
    ? 'This bit works. The landlord’s good. Maybe she leaves earlier.'
    : shape === 'ongoing'
    ? 'Tried the slow blend out of the second record. It works.'
    : 'Trimmed chapter two. Or an idea: open on the pay phone.'

  // An unsent update survives closing the sheet, so a spoken thought is never lost.
  const draftKey = `update-draft:${project.id}`
  const [text, setText] = useState(() => { try { return localStorage.getItem(draftKey) ?? '' } catch { return '' } })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const { addToast } = useToast()
  const online = typeof navigator === 'undefined' || navigator.onLine
  // The keyboard overlays the page (resizes-visual), so lift the sheet above it.
  const keyboardInset = useKeyboardInset()
  // Words typed or spoken are never thrown away by a stray tap or Escape.
  useEffect(() => {
    try { if (text.trim() && !result) localStorage.setItem(draftKey, text); else localStorage.removeItem(draftKey) } catch { /* private window */ }
  }, [text, result, draftKey])
  const hasDraft = !result && !!text.trim()
  const dismiss = () => { if (!busy && !hasDraft) onClose() }
  const dismissRef = useRef(dismiss)
  dismissRef.current = dismiss
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') dismissRef.current() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const save = async () => {
    if (!text.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      if (fork) {
        // Answering the fork writes the first move.
        await useMoveStore.getState().reworkMove(project.id, { action: 'answer', text: text.trim() })
        const s = useMoveStore.getState()
        if (s.error || !s.move) throw new Error(s.error ?? 'no move')
        setResult({ move: { text: s.move.text, kind: s.move.kind } })
        useProjectStore.getState().fetchProjects().catch(() => {})
      } else {
        handOff()
        return
      }
    } catch (e) {
      // Say what actually went wrong, so a repeat failure can be diagnosed from the screen.
      const why = e instanceof Error && e.message ? ` (${(e as { status?: number }).status ?? ''} ${e.message})`.replace('( ', '(') : ''
      setError(navigator.onLine
        ? `Couldn't save that. What you wrote is still here, so try again.${why}`
        : "You're offline. What you wrote is still here. Try again when you're back.")
    } finally {
      setBusy(false)
    }
  }

  // Close now; the server saves the note first, then reads it behind the sheet.
  const handOff = () => {
    const said = text.trim()
    const { id, title } = project
    void saveUpdateInBackground(said, title, repeating, {
      post: t => api.post('utilities?resource=project-update', { project_id: id, text: t }, { timeout: 60_000 }) as Promise<UpdateReply>,
      keepDraft: t => { try { localStorage.setItem(draftKey, t) } catch { /* private window */ } },
      clearDraft: () => { try { localStorage.removeItem(draftKey) } catch { /* private window */ } },
      refresh: () => { void Promise.resolve(useProjectStore.getState().fetchProjects()).catch(() => {}) },
      toast: t => addToast({
        title: t.title,
        description: t.description,
        variant: t.variant,
        action: t.offerDone
          ? { label: 'Mark it done', onClick: () => { void useProjectStore.getState().updateProject(id, { status: 'completed' }) } }
          : t.variant === 'success' && onAddMade ? { label: 'Add a photo', onClick: onAddMade } : undefined,
      }),
    })
    onClose()
  }

  const nextMove = result?.move?.kind === 'move' ? splitDoneWhen(result.move.text) : null

  // In a portal: opened from the home card, whose glass blurs and clips
  // anything fixed inside it, so the sheet has to live on the body.
  return createPortal(
    <div className="fixed inset-x-0 top-0 z-[60] flex items-end justify-center" style={{ bottom: keyboardInset }} role="dialog" aria-modal="true" aria-label="Update">
      <motion.div
        className="absolute inset-0 modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.15 }}
        onClick={dismiss}
      />
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        transition={{ type: 'spring', damping: 38, stiffness: 560, mass: 0.4 }}
        className="relative w-full max-w-lg sheet-surface p-5 space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] max-h-[88dvh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow truncate">{project.title}</p>
            <p className="page-hero-sm text-2xl mt-1">{result ? 'Saved' : fork ? fork : heading}</p>
            {!result && !fork && (
              <p className="text-[13px] mt-1 leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
                {updateHint}
              </p>
            )}
          </div>
          <button onClick={onClose} aria-label="Close" className="min-h-[44px] min-w-[44px] -mt-2 -mr-2 flex items-center justify-center" style={{ color: 'var(--brand-text-muted)' }}><X size={18} /></button>
        </div>

        {result ? (
          <div className="space-y-4">
            {nextMove && (
              <div className="space-y-1">
                <p className="eyebrow">Your move now</p>
                <p className="type-lead">{nextMove.move}</p>
                {nextMove.doneWhen && <p className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>{nextMove.doneWhen}</p>}
              </div>
            )}
            <button onClick={onClose} className="neon-button w-full py-3.5 rounded-2xl font-bold text-[16px]">Done</button>
          </div>
        ) : !online ? (
          <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>This needs a connection. Try again when you're back online.</p>
        ) : (
          <div className="space-y-3">
            <div className="relative">
              <textarea
                value={text}
                onChange={e => setText(e.target.value)}
                disabled={busy}
                rows={5}
                placeholder={fork ? 'Your answer' : example}
                className="field w-full px-3 py-2.5 pr-12 text-[15px]"
              />
              <InFieldMic autoStart onTranscript={t => setText(c => (c ? `${c} ${t}` : t))} maxDuration={120} />
            </div>
            {error && <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>{error}</p>}
            <button
              onClick={() => { void save() }}
              disabled={busy || !text.trim()}
              className="neon-button w-full py-3.5 rounded-2xl font-bold text-[16px] flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {busy ? <><Loader2 size={15} className="animate-spin" /> Reading it…</> : fork ? 'Save answer' : 'Save update'}
            </button>
          </div>
        )}
      </motion.div>
    </div>,
    document.body,
  )
}
