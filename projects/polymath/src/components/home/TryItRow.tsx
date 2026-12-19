/**
 * "Try it on <project>": under a take, one small act on the real work
 * (api/_lib/take-act.ts). The take is for thinking; this is the bridge to
 * making. It is an offer: nothing is kept until they tap "Do it" or write
 * their own version, and then it's saved as their next step (KeepMove, which
 * asks before replacing a step they wrote). "Not today" just closes it.
 *
 * With nothing being made yet, it reads "Make something from this": the act
 * is built from their recent thoughts and "Do it" starts their first thing.
 */

import { useEffect, useState } from 'react'
import { api } from '../../lib/apiClient'
import { haptic } from '../../utils/haptics'
import { useProjectStore } from '../../stores/useProjectStore'
import { useMoveStore } from '../../stores/useMoveStore'
import { KeepMove } from '../projects/KeepMove'
import { MakeFirstBitSheet } from '../made/MakeFirstBitSheet'

interface Props {
  takeId: string
  take: string
  /** Null when nothing is being made yet. */
  projectId: string | null
  projectTitle: string | null
  disabled?: boolean
  /** Told when an offer is on screen, so the card can quiet its own button. */
  onOpenChange?: (open: boolean) => void
}

type State =
  | { kind: 'idle' }
  | { kind: 'asking' }
  | { kind: 'offer'; act: string; minutes: number; title?: string }
  | { kind: 'editing'; text: string }
  | { kind: 'starting' }
  | { kind: 'started'; title: string }
  | { kind: 'made'; title: string }
  | { kind: 'none' }
  | { kind: 'closed' }

function deriveTitle(take: string): string {
  const cleaned = take
    .replace(/[“”"'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return 'First bit'
  const words = cleaned.split(' ').slice(0, 5).join(' ')
  return words.replace(/[,:;.\-–—?!]+$/, '') || 'First bit'
}

export function TryItRow({ takeId, take, projectId, projectTitle, disabled, onOpenChange }: Props) {
  const [state, setState] = useState<State>({ kind: 'idle' })
  const [failed, setFailed] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [forTake, setForTake] = useState(takeId)
  // A new take on the card starts the row afresh.
  if (forTake !== takeId) { setForTake(takeId); setState({ kind: 'idle' }); setFailed(false); setSheetOpen(false) }
  const open = state.kind === 'offer' || state.kind === 'editing' || state.kind === 'starting' || sheetOpen
  useEffect(() => { onOpenChange?.(open) }, [open, onOpenChange])

  const ask = async () => {
    haptic.light()
    setState({ kind: 'asking' })
    setFailed(false)
    try {
      const res = await api.post('utilities?resource=take-act', { project_id: projectId, take }, { timeout: 25_000 }) as { act?: string | null; minutes?: number; title?: string }
      if (res.act) setState({ kind: 'offer', act: res.act, minutes: res.minutes ?? 20, title: res.title })
      else setState({ kind: 'none' })
    } catch {
      setState({ kind: 'idle' })
      setFailed(true)
    }
  }

  /** Nothing being made yet: their yes starts it, with this as its first step. */
  const start = async (act: string, title: string) => {
    setState({ kind: 'starting' })
    try {
      const project = await useProjectStore.getState().createProject({
        title,
        description: act,
        status: 'active',
        metadata: { stage: 'active', is_shaped: false, from_suggestion: `take:${takeId}` } as Record<string, unknown>,
      })
      await useMoveStore.getState().reworkMove(project.id, { action: 'set', text: act })
      setState({ kind: 'started', title })
    } catch {
      setState({ kind: 'offer', act, minutes: 20, title })
      setFailed(true)
    }
  }

  const link = 'min-h-[40px] text-[13px] font-semibold underline underline-offset-2 text-[#11152a] hover:opacity-80 disabled:opacity-45'
  const quiet = 'min-h-[40px] px-2 text-[13px] font-medium text-[#343a63] hover:text-[#11152a]'
  const firstBitBtn = 'min-h-[40px] px-3.5 py-2 rounded-xl border-[1.5px] border-[#11152a] bg-[#f7f3ea] text-[#11152a] text-[13px] font-bold shadow-[var(--shadow-offset)] transition-transform active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-45'
  const close = () => setState({ kind: 'closed' })

  const activeOffer = state.kind === 'offer' ? state : null
  const sheet = (
    <MakeFirstBitSheet
      open={sheetOpen}
      onClose={() => setSheetOpen(false)}
      prompt={activeOffer?.act || take}
      suggestedTitle={projectTitle || activeOffer?.title || deriveTitle(take)}
      projectId={projectId}
      onCreated={({ projectTitle: savedTitle }) => setState({ kind: 'made', title: savedTitle })}
    />
  )

  if (state.kind === 'closed') return null

  if (state.kind === 'idle' || state.kind === 'asking') {
    return (
      <div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <button type="button" className={link} disabled={disabled || state.kind === 'asking'} onClick={() => void ask()}>
            {state.kind === 'asking'
              ? 'finding something small…'
              : projectTitle ? <>Try it on <span className="font-bold">{projectTitle}</span></> : 'Make something from this'}
          </button>
          {!projectId && (
            <button
              type="button"
              className={firstBitBtn}
              disabled={disabled || state.kind === 'asking'}
              onClick={() => {
                haptic.light()
                setSheetOpen(true)
              }}
            >
              Make the first bit now
            </button>
          )}
        </div>
        {failed && <p className="text-[12px] text-[#343a63]">That didn't come back. Try again.</p>}
        {sheet}
      </div>
    )
  }

  if (state.kind === 'none') {
    return <p className="text-[13px] text-[#343a63]">Nothing small to try from this one. It's one to think about.</p>
  }

  if (state.kind === 'started') {
    return <p className="text-[13px] text-[#1d2243]">Started “{state.title}”, with this as your first step.</p>
  }

  if (state.kind === 'made') {
    return <p className="text-[13px] font-medium text-[#11152a]">First bit saved on “{state.title}”.</p>
  }

  if (state.kind === 'editing') {
    return (
      <div className="space-y-2">
        <textarea
          className="w-full rounded-xl border-[1.5px] border-[#11152a]/35 bg-white/60 p-2.5 text-[15px] text-[#11152a]"
          rows={2}
          value={state.text}
          autoFocus
          aria-label="Your version of the step"
          onChange={e => setState({ kind: 'editing', text: e.target.value })}
        />
        {projectId && state.text.trim()
          ? <KeepMove projectId={projectId} text={state.text.trim()} onNotNow={close} />
          : <button type="button" className={quiet} onClick={close}>Not today</button>}
      </div>
    )
  }

  const offer = state.kind === 'offer' ? state : null
  return (
    <div className="space-y-2">
      <p className="eyebrow text-[#343a63]">
        {projectTitle ? `Try it on ${projectTitle}` : 'Something small to make'} · about {offer?.minutes ?? 20} min
      </p>
      <p className="text-[15px] leading-snug text-[#11152a]">{offer?.act}</p>
      {projectId && offer ? (
        <div className="flex flex-wrap items-center gap-2">
          <KeepMove projectId={projectId} text={offer.act} onNotNow={close} />
          <button type="button" className={quiet} onClick={() => setState({ kind: 'editing', text: offer.act })}>Change it</button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="neon-button min-h-[40px] px-4 rounded-xl text-[13px] font-bold disabled:opacity-40"
            disabled={state.kind === 'starting' || !offer?.title}
            onClick={() => offer?.title && void start(offer.act, offer.title)}
          >
            {state.kind === 'starting' ? 'Starting…' : 'Do it'}
          </button>
          <button
            type="button"
            className={firstBitBtn}
            disabled={disabled || state.kind === 'starting'}
            onClick={() => {
              haptic.light()
              setSheetOpen(true)
            }}
          >
            Make the first bit now
          </button>
          <button type="button" className={quiet} onClick={close}>Not today</button>
          {failed && <p className="text-[12px] text-[#343a63] w-full">That didn't save. Try again.</p>}
        </div>
      )}
      {sheet}
    </div>
  )
}
