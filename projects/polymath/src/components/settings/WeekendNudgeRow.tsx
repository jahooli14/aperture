/**
 * Settings toggle for the Saturday nudge (api/_lib/weekend-nudge.ts): one
 * push naming a project that's been waiting. Off by default; hidden until
 * the server table exists.
 */

import { useEffect, useState } from 'react'
import { getWeekendNudge, setWeekendNudge, NUDGE_DAYS } from '../../lib/push'
import { NudgeDayPicker } from './NudgeDayPicker'

export function WeekendNudgeRow() {
  const [available, setAvailable] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [day, setDay] = useState(6)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    getWeekendNudge()
      .then(s => { if (live) { setAvailable(s.available); setEnabled(s.enabled); setDay(s.day) } })
      .catch(() => {})
    return () => { live = false }
  }, [])

  if (!available) return null

  const toggle = async (next = !enabled, d = day) => {
    setBusy(true)
    setError(null)
    try {
      await setWeekendNudge(next, d)
      setEnabled(next)
      setDay(d)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't change that")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="glass-card-subtle">
      <div className="flex items-center justify-between px-4 py-3.5 gap-3">
        <div>
          <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>Weekly pick-up</p>
          <p className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>
            One push a week, on {NUDGE_DAYS[day]} morning: one thing you could finish, and what to do next on it
          </p>
        </div>
        <button
          onClick={() => { void toggle() }}
          disabled={busy}
          aria-label={enabled ? 'Turn off the weekly pick-up' : 'Turn on the weekly pick-up'}
          className="switch"
          data-on={enabled}
          role="switch"
          aria-checked={enabled}
        >
          <span />
        </button>
      </div>
      {enabled && (
        <div className="px-4 pb-3.5">
          <NudgeDayPicker day={day} disabled={busy} onPick={d => { void toggle(true, d) }} />
        </div>
      )}
      {error && (
        <div className="px-4 pb-3.5">
          <p className="text-[13px]" style={{ color: 'rgb(var(--color-error-rgb))' }}>{error}</p>
        </div>
      )}
    </div>
  )
}
