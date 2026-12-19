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
import { updateWords, useUpdateSave } from './useUpdateSave'
import { useProjectStore } from '../../stores/useProjectStore'
import { readStoredMove, useMoveStore } from '../../stores/useMoveStore'
import { InFieldMic } from '../VoiceInput'
import { useKeyboardInset } from '../../hooks/useKeyboardInset'
import { splitDoneWhen } from '../../lib/moveText'
import { projectShape } from '../../lib/projectShape'
import { StuckHelp } from './StuckHelp'
import type { Project } from '../../types'

interface Result {
  move?: { text: string; kind: 'move' | 'fork' }
}

export function UpdateSheet({ project, onClose, onAddMade, promptLine, onSaved }: {
  project: Project
  onClose: () => void
  /** On the project page: offer to add a photo or link of what was made. */
  onAddMade?: () => void
  /** Optional takeaway / prompt being tried (e.g. from a podcast episode). */
  promptLine?: string
  /** Fired right after the update is handed off or saved. */
  onSaved?: () => void
}) {
  const stored = readStoredMove(project.metadata, project.last_closeout_text)
  const fork = stored?.kind === 'fork' ? stored.text : null
  const { heading, hint: updateHint, example } = updateWords(projectShape(project))

  // An unsent update survives closing the sheet, so a spoken thought is never lost.
  const { text, setText, handOff: saveInBackground, saving } = useUpdateSave(project, onAddMade)
  // "Hit a problem": saved as an Update in their words, and the sheet stays
  // open for one checked fix and one small step (StuckHelp).
  const [stuck, setStuck] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const online = typeof navigator === 'undefined' || navigator.onLine
  // The keyboard overlays the page (resizes-visual), so lift the sheet above it.
  const keyboardInset = useKeyboardInset()
  const hasDraft = !result && !problem && !!text.trim()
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
        setText('')
        onSaved?.()
        useProjectStore.getState().fetchProjects(true).catch(() => {})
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
    if (!saveInBackground()) return
    onSaved?.()
    if (stuck) { setProblem(said); setStuck(false) } else onClose()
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
            <p className="page-hero-sm text-2xl mt-1">{result || problem ? 'Saved' : fork ? fork : stuck ? 'What went wrong?' : heading}</p>
            {!result && !fork && !stuck && !problem && (
              <p className="text-[13px] mt-1 leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
                {updateHint}
              </p>
            )}
          </div>
          <button onClick={onClose} aria-label="Close" className="min-h-[44px] min-w-[44px] -mt-2 -mr-2 flex items-center justify-center" style={{ color: 'var(--brand-text-muted)' }}><X size={18} /></button>
        </div>

        {problem ? (
          <div className="space-y-4">
            <StuckHelp projectId={project.id} problem={problem} waiting={saving} onClose={onClose} />
            <button onClick={onClose} className="neon-button w-full py-3.5 rounded-2xl font-bold text-[16px]">Done</button>
          </div>
        ) : result ? (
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
            {promptLine && !fork && !stuck && (
              <div
                className="rounded-[12px] px-3 py-2.5 text-[13px] leading-snug"
                style={{
                  background: 'var(--raised-2)',
                  border: '1.5px solid var(--edge-bold)',
                  color: 'var(--txt)',
                }}
              >
                <span className="font-mono text-[11px] uppercase tracking-[0.1em] mr-1.5" style={{ color: 'var(--mut)' }}>
                  Trying:
                </span>
                <span>{promptLine}</span>
              </div>
            )}
            <div className="relative">
              <textarea
                value={text}
                onChange={e => setText(e.target.value)}
                disabled={busy}
                rows={5}
                placeholder={fork ? 'Your answer' : stuck ? 'Say what happened. You get back one fix and one small step.' : example}
                className="field w-full px-3 py-2.5 pr-12 text-[15px]"
              />
              <InFieldMic onTranscript={t => setText(c => (c ? `${c} ${t}` : t))} maxDuration={120} />
            </div>
            {error && <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>{error}</p>}
            <button
              onClick={() => { void save() }}
              disabled={busy || !text.trim()}
              className="neon-button w-full py-3.5 rounded-2xl font-bold text-[16px] flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {busy ? <><Loader2 size={15} className="animate-spin" /> Reading it…</> : fork ? 'Save answer' : stuck ? 'Get a fix' : 'Save update'}
            </button>
            {!fork && (
              <button
                type="button"
                onClick={() => setStuck(v => !v)}
                aria-pressed={stuck}
                className="w-full min-h-[44px] text-[13px] font-medium underline underline-offset-2"
                style={{ color: 'var(--brand-text-secondary)' }}
              >
                {stuck ? 'Just an update' : 'Stuck? Get help'}
              </button>
            )}
          </div>
        )}
      </motion.div>
    </div>,
    document.body,
  )
}
