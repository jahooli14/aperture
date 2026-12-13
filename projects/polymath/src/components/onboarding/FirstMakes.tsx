/**
 * Onboarding, for someone who said "not sure yet": two or three small things
 * they could make, each grown from one of the thoughts they just shared and
 * quoting it (api/_lib/first-make.ts). Picking one makes it their project,
 * with its first ten minutes kept as their next step. "None of these" goes on
 * without a project; the takes still work from their thoughts.
 */

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { api } from '../../lib/apiClient'

export interface FirstMake { title: string; first: string; quote: string }

export function FirstMakes({ thoughts, onPick, onNone }: {
  thoughts: string[]
  onPick: (m: FirstMake) => void
  onNone: () => void
}) {
  const [makes, setMakes] = useState<FirstMake[] | null>(null)

  useEffect(() => {
    let live = true
    api.post('utilities?resource=first-make', { thoughts }, { timeout: 25_000 })
      .then(r => { if (live) setMakes(((r as { makes?: FirstMake[] }).makes) ?? []) })
      .catch(() => { if (live) setMakes([]) })
    return () => { live = false }
  }, [thoughts])

  // Nothing came back: carry on as if they'd skipped. Never a dead end.
  useEffect(() => { if (makes && makes.length === 0) onNone() }, [makes, onNone])

  if (!makes) {
    return (
      <p className="flex items-center gap-2 text-[15px]" style={{ color: 'var(--brand-text-secondary)' }} aria-live="polite">
        <Loader2 className="h-4 w-4 animate-spin" /> Looking for something to make in what you said…
      </p>
    )
  }
  if (!makes.length) return null

  return (
    <div className="space-y-3">
      {makes.map(m => (
        <button
          key={m.title}
          type="button"
          onClick={() => onPick(m)}
          className="w-full text-left rounded-2xl p-4 transition-transform active:translate-x-[1px] active:translate-y-[1px]"
          style={{ background: 'var(--raised)', border: '1.5px solid var(--edge-bold)', color: 'var(--txt)' }}
        >
          <span className="type-lead block">{m.title}</span>
          <span className="block text-[13px] mt-1" style={{ color: 'var(--brand-text-secondary)' }}>From “{m.quote}”</span>
          <span className="block text-[15px] mt-2">First ten minutes: {m.first}</span>
        </button>
      ))}
      <button type="button" onClick={onNone} className="min-h-[44px] px-1 text-[15px]" style={{ color: 'var(--mut)' }}>
        None of these
      </button>
    </div>
  )
}
