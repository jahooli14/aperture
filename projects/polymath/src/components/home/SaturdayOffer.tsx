/**
 * One quiet line under the finish card: "One push on Saturday morning
 * with something to finish?" The Saturday pick-up (weekend-nudge.ts) is the only way the finish
 * pick reaches someone who hasn't opened the app, and it is off by default
 * and buried in Settings, so it was never turned on. Offered here, where
 * the thing it would push is on screen, once: yes turns it on, no hides
 * the line for good. Never shown when it's already on or not available.
 */

import { useEffect, useState } from 'react'
import { getWeekendNudge, isPushSupported, setWeekendNudge } from '../../lib/push'

const DISMISS_KEY = 'polymath:saturday-offer-dismissed'

function dismissed(): boolean {
  try { return localStorage.getItem(DISMISS_KEY) === '1' } catch { return false }
}

export function SaturdayOffer() {
  const [show, setShow] = useState(false)
  const [state, setState] = useState<'ask' | 'busy' | 'on' | 'failed'>('ask')

  useEffect(() => {
    if (dismissed() || !isPushSupported()) return
    let live = true
    getWeekendNudge()
      .then(s => { if (live && s.available && !s.enabled) setShow(true) })
      .catch(() => {})
    return () => { live = false }
  }, [])

  if (!show) return null

  const hide = () => {
    try { localStorage.setItem(DISMISS_KEY, '1') } catch { /* shown again next time */ }
    setShow(false)
  }

  const yes = async () => {
    setState('busy')
    try {
      await setWeekendNudge(true)
      setState('on')
      try { localStorage.setItem(DISMISS_KEY, '1') } catch { /* fine */ }
    } catch {
      setState('failed')
    }
  }

  if (state === 'on') {
    return <p className="text-[13px] mt-2 px-1" style={{ color: 'var(--brand-text-muted)' }}>Done. One push on Saturday morning, nothing else.</p>
  }

  return (
    <div className="mt-2 px-1 flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>
        {state === 'failed' ? "Couldn't turn notifications on here." : 'One push on Saturday morning with something to finish?'}
      </p>
      {state !== 'failed' && (
        <button
          type="button"
          onClick={() => { void yes() }}
          disabled={state === 'busy'}
          className="min-h-[44px] text-[13px] font-semibold underline underline-offset-2 disabled:opacity-60"
          style={{ color: 'var(--brand-text-secondary)' }}
        >
          {state === 'busy' ? 'Turning on…' : 'Yes, Saturdays'}
        </button>
      )}
      <button
        type="button"
        onClick={hide}
        className="min-h-[44px] text-[13px] font-medium"
        style={{ color: 'var(--brand-text-muted)' }}
      >
        No thanks
      </button>
    </div>
  )
}
