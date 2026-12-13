/**
 * "Try it on <project>": under a take, one small act on the real work
 * (api/_lib/take-act.ts). The take is for thinking; this is the bridge to
 * making. It is an offer: nothing is kept until they tap "Do it" or write
 * their own version, and then it's saved as their next step (`move set`).
 * "Not today" just closes it. No count, no streak, no reminder.
 */

import { useState } from 'react'
import { api } from '../../lib/apiClient'
import { haptic } from '../../utils/haptics'
import { useMoveStore } from '../../stores/useMoveStore'

interface Props {
  takeId: string
  take: string
  projectId: string
  projectTitle: string
  disabled?: boolean
}

type State =
  | { kind: 'idle' }
  | { kind: 'asking' }
  | { kind: 'offer'; act: string; minutes: number }
  | { kind: 'editing'; text: string }
  | { kind: 'saving' }
  | { kind: 'kept'; text: string }
  | { kind: 'none' }
  | { kind: 'closed' }

export function TryItRow({ takeId, take, projectId, projectTitle, disabled }: Props) {
  const [state, setState] = useState<State>({ kind: 'idle' })
  const [failed, setFailed] = useState(false)
  const [forTake, setForTake] = useState(takeId)
  // A new take on the card starts the row afresh.
  if (forTake !== takeId) { setForTake(takeId); setState({ kind: 'idle' }); setFailed(false) }

  const ask = async () => {
    haptic.light()
    setState({ kind: 'asking' })
    try {
      const res = await api.post('utilities?resource=take-act', { project_id: projectId, take }, { timeout: 25_000 }) as { act?: string | null; minutes?: number }
      if (res.act) setState({ kind: 'offer', act: res.act, minutes: res.minutes ?? 20 })
      else setState({ kind: 'none' })
    } catch {
      setState({ kind: 'idle' })
      setFailed(true)
    }
  }

  const keep = async (text: string) => {
    const t = text.trim()
    if (!t) return
    haptic.light()
    setState({ kind: 'saving' })
    await useMoveStore.getState().reworkMove(projectId, { action: 'set', text: t })
    if (useMoveStore.getState().error) setState({ kind: 'editing', text: t })
    else setState({ kind: 'kept', text: t })
  }

  const link = 'min-h-[40px] text-[13px] font-semibold underline underline-offset-2 text-[#11152a] hover:opacity-80 disabled:opacity-45'
  const quiet = 'min-h-[40px] px-2 text-[13px] font-medium text-[#343a63] hover:text-[#11152a]'

  if (state.kind === 'closed') return null

  if (state.kind === 'idle' || state.kind === 'asking') {
    return (
      <div className="pt-0.5">
        <button type="button" className={link} disabled={disabled || state.kind === 'asking'} onClick={() => void ask()}>
          {state.kind === 'asking' ? 'finding something small…' : <>Try it on <span className="font-bold">{projectTitle}</span></>}
        </button>
        {failed && <p className="text-[12px] text-[#343a63]">That didn't come back. Try again.</p>}
      </div>
    )
  }

  if (state.kind === 'none') {
    return <p className="text-[13px] text-[#343a63] pt-1">Nothing small to try from this one. It's one to think about.</p>
  }

  if (state.kind === 'kept') {
    return <p className="text-[13px] text-[#1d2243] pt-1">Kept as your next step on {projectTitle}.</p>
  }

  if (state.kind === 'editing' || state.kind === 'saving') {
    const text = state.kind === 'editing' ? state.text : ''
    return (
      <div className="pt-1 space-y-2">
        <textarea
          className="w-full rounded-xl border-[1.5px] border-[#11152a]/35 bg-white/60 p-2.5 text-[15px] text-[#11152a]"
          rows={2}
          value={text}
          autoFocus
          aria-label="Your version of the step"
          disabled={state.kind === 'saving'}
          onChange={e => setState({ kind: 'editing', text: e.target.value })}
        />
        <div className="flex items-center gap-3">
          <button type="button" className="neon-button min-h-[40px] px-4 rounded-xl text-[13px] font-bold" disabled={state.kind === 'saving' || !text.trim()} onClick={() => void keep(text)}>
            {state.kind === 'saving' ? 'Keeping…' : 'Keep it'}
          </button>
          <button type="button" className={quiet} onClick={() => setState({ kind: 'closed' })}>Not today</button>
        </div>
      </div>
    )
  }

  return (
    <div className="pt-1 space-y-2">
      <p className="eyebrow text-[#343a63]">Try it on {projectTitle} · about {state.minutes} min</p>
      <p className="text-[15px] leading-snug text-[#11152a]">{state.act}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="neon-button min-h-[40px] px-4 rounded-xl text-[13px] font-bold" onClick={() => void keep(state.act)}>Do it</button>
        <button type="button" className={quiet} onClick={() => setState({ kind: 'editing', text: state.act })}>Change it</button>
        <button type="button" className={quiet} onClick={() => setState({ kind: 'closed' })}>Not today</button>
      </div>
    </div>
  )
}
