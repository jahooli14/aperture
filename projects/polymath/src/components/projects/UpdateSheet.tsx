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
 * The same sheet answers a fork ("the pole, or the wires?") on a project that
 * is waiting for its first move.
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { Check, Loader2, X } from 'lucide-react'
import { api } from '../../lib/apiClient'
import { useProjectStore } from '../../stores/useProjectStore'
import { readStoredMove, useMoveStore } from '../../stores/useMoveStore'
import { InFieldMic } from '../VoiceInput'
import { useKeyboardInset } from '../../hooks/useKeyboardInset'
import { ThemeList } from './ProjectThemes'
import { splitDoneWhen } from '../../lib/moveText'
import { readThemes, type ProjectTheme } from '../../lib/projectThemes'
import { projectShape } from '../../lib/projectShape'
import type { Project } from '../../types'

interface Result {
  themes: ProjectTheme[]
  changed: boolean
  previous?: string[]
  move?: { text: string; kind: 'move' | 'fork' }
  logged?: string
  projectDone?: boolean
  ticked?: string[]
}

export function UpdateSheet({ project, onClose, onAddMade }: {
  project: Project
  onClose: () => void
  /** On the project page: offer to add a photo or link of what was made. */
  onAddMade?: () => void
}) {
  const stored = readStoredMove(project.metadata)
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
  const [undone, setUndone] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [finishError, setFinishError] = useState<string | null>(null)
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
        setResult({ themes: [], changed: false, move: { text: s.move.text, kind: s.move.kind } })
        useProjectStore.getState().fetchProjects().catch(() => {})
      } else {
        const r = await api.post('utilities?resource=project-update', { project_id: project.id, text: text.trim() }, { timeout: 60_000 }) as {
          themes?: ProjectTheme[]; changed?: boolean; previous?: string[]
          move?: { text: string; kind: 'move' | 'fork' }; logged?: string; project_done?: boolean; ticked?: string[]
        }
        setResult({
          themes: Array.isArray(r.themes) ? r.themes : readThemes(project.metadata),
          changed: !!r.changed, previous: r.previous, move: r.move, logged: r.logged, projectDone: !!r.project_done,
          ticked: Array.isArray(r.ticked) ? r.ticked : [],
        })
        // Saved by now: a failed refresh must not read as "couldn't save".
        useProjectStore.getState().fetchProjects().catch(() => {})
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

  const undo = async () => {
    if (!result?.previous) return
    setBusy(true)
    try {
      await api.post('utilities?resource=themes', { project_id: project.id, action: 'set', themes: result.previous })
      await useProjectStore.getState().fetchProjects()
      setUndone(true)
    } catch { /* leave it as it is */ } finally { setBusy(false) }
  }

  const finish = async () => {
    if (finishing) return
    setFinishing(true)
    setFinishError(null)
    try {
      if (repeating) {
        // startNextCycle reports failure by returning false, not throwing.
        if (!(await useMoveStore.getState().startNextCycle(project.id))) throw new Error('next cycle failed')
      } else await useProjectStore.getState().updateProject(project.id, { status: 'completed' })
      onClose()
    } catch {
      // Don't close as if it worked: say so and leave the button to try again.
      setFinishError("Couldn't do that just now. Try again.")
    } finally { setFinishing(false) }
  }

  const nextMove = result?.move?.kind === 'move' ? splitDoneWhen(result.move.text) : null
  const showLines = !!result && result.changed && !undone
  const dailySlot = (project.metadata as {
    daily_slot?: { enabled?: boolean; hour?: number; minute?: number }
  } | null | undefined)?.daily_slot
  const dailySlotTime = dailySlot?.enabled && typeof dailySlot.hour === 'number' && typeof dailySlot.minute === 'number'
    ? `${String(dailySlot.hour).padStart(2, '0')}:${String(dailySlot.minute).padStart(2, '0')}`
    : null
  const dailySlotBreadcrumb = nextMove?.move || text.trim()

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
            {((result.ticked?.length ?? 0) > 0 || result.logged) && (
              <div className="on-pastel rounded-2xl p-4 space-y-1" style={{ background: 'var(--mint)' }}>
                {(result.ticked?.length ?? 0) > 0 && (
                  <p className="flex items-start gap-1.5 text-[15px] font-semibold">
                    <Check size={16} className="mt-0.5 flex-shrink-0" />
                    Ticked off: {result.ticked!.join(', ')}
                  </p>
                )}
                {result.logged && (
                  <p className="flex items-start gap-1.5 text-[15px] font-semibold">
                    <Check size={16} className="mt-0.5 flex-shrink-0" />
                    Logged as done: {splitDoneWhen(result.logged).move}
                  </p>
                )}
              </div>
            )}
            {nextMove && (
              <div className="space-y-1">
                <p className="eyebrow">{result.logged ? 'Next move' : 'Your move now'}</p>
                <p className="type-lead">{nextMove.move}</p>
                {nextMove.doneWhen && <p className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>{nextMove.doneWhen}</p>}
              </div>
            )}
            {showLines && (
              <div className="space-y-2">
                <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>Your threads now read:</p>
                <ThemeList themes={result.themes} />
                <button onClick={() => { void undo() }} disabled={busy} className="text-[13px] underline disabled:opacity-40" style={{ color: 'var(--brand-text-secondary)' }}>
                  {busy ? 'Undoing…' : 'Undo that'}
                </button>
              </div>
            )}
            {!nextMove && !showLines && !result.logged && (
              <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>
                {undone ? 'Put your old threads back.' : readThemes(project.metadata).length > 0 ? 'Your threads still hold.' : 'Kept on the project.'}
              </p>
            )}
            {dailySlotTime && dailySlotBreadcrumb && (
              <div
                className="on-pastel rounded-2xl p-3.5 border-[1.5px] border-[#11152a]"
                style={{ background: 'var(--lilac, var(--butter))' }}
              >
                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[#343a63] mb-1">
                  Tomorrow&apos;s {dailySlotTime} push will start with:
                </p>
                <p className="text-[14px] font-medium leading-snug text-[#11152a]">
                  {dailySlotBreadcrumb}
                </p>
              </div>
            )}
            {result.projectDone && (
              <div className="on-pastel rounded-2xl p-4 space-y-3" style={{ background: 'var(--butter)' }}>
                <p className="text-[15px] font-semibold">
                  {repeating ? 'Sounds like that one is done.' : `Sounds like the whole thing is finished. Mark ${project.title} as done?`}
                </p>
                <button onClick={() => { void finish() }} disabled={finishing} className="neon-button px-4 py-2.5 rounded-xl text-[15px] font-bold disabled:opacity-50">
                  {finishing ? 'One moment…' : repeating ? 'Line up the next one' : 'Mark it done'}
                </button>
                {finishError && <p className="text-[13px]">{finishError}</p>}
              </div>
            )}
            {onAddMade && (
              <button onClick={() => { onClose(); onAddMade() }} className="text-[13px] min-h-[40px]" style={{ color: 'var(--peach-ink)' }}>
                Made something? Add a photo or link of it
              </button>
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
