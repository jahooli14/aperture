/**
 * Onboarding, after picking a first thing to make: one quiet offer of a
 * Saturday push about it (gate, 13 Dec 2026: "nothing calls me back; I'd
 * forget by Thursday"). Opt-in, once, never daily. Uses the Saturday pick-up
 * (api/_lib/weekend-nudge.ts), which names a new first thing with its move.
 */

import { useEffect, useState } from 'react'
import { getWeekendNudge, setWeekendNudge, NUDGE_DAYS } from '../../lib/push'
import { NudgeDayPicker } from '../settings/NudgeDayPicker'

export function SaturdayAsk({ title, dryRun = false }: { title: string; dryRun?: boolean }) {
  const [state, setState] = useState<'hidden' | 'ask' | 'busy' | 'on' | 'failed'>(dryRun ? 'ask' : 'hidden')
  const [day, setDay] = useState(6)

  useEffect(() => {
    if (dryRun) return
    let live = true
    getWeekendNudge()
      .then(s => { if (live && s.available && !s.enabled) setState('ask') })
      .catch(() => {})
    return () => { live = false }
  }, [dryRun])

  if (state === 'hidden') return null
  // One tap on a day switches it on (gate, Gwen: "I tap Sat, then I still have to tap Yes").
  const yes = async (d: number) => {
    setDay(d)
    if (dryRun) { setState('on'); return }
    setState('busy')
    try { await setWeekendNudge(true, d); setState('on') } catch { setState('failed') }
  }
  const muted = { color: 'var(--brand-text-secondary)' }

  return (
    <div className="rounded-2xl p-4 mb-4" style={{ background: 'var(--raised)', border: '1.5px solid var(--edge-bold)', color: 'var(--txt)' }}>
      {state === 'on' ? (
        <p className="text-[15px]">{NUDGE_DAYS[day]} morning, then. You can change it or turn it off in Settings.</p>
      ) : (
        <>
          <p className="text-[15px]">Want one quiet nudge a week about it? Tap the morning that suits you. Never daily.</p>
          <div className="mt-3"><NudgeDayPicker day={state === 'busy' ? day : -1} onPick={d => void yes(d)} disabled={state === 'busy'} /></div>
          {state === 'failed' && <p className="text-[13px] mt-1" style={muted}>That didn’t switch on. It’s in Settings if you want it.</p>}
          <div className="mt-3 flex gap-5">
            <button type="button" onClick={() => setState('hidden')} className="min-h-[44px] px-1 text-[15px]" style={muted}>No thanks</button>
          </div>
        </>
      )}
    </div>
  )
}
