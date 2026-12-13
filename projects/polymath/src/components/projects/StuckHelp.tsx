/**
 * What comes back after "Hit a problem" (api/_lib/stuck-fix.ts): how people
 * usually get past it (only once a web check says it's true), and one small
 * step to do next. The step is an offer: "Do it" keeps it as their next step.
 */

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { api } from '../../lib/apiClient'
import { KeepMove } from './KeepMove'

interface Fix { fix: string | null; step: string | null; before?: string | null; source?: { title: string; url: string } }

export function StuckHelp({ projectId, problem, waiting, onClose }: {
  projectId: string
  problem: string
  /** The Update with their words is still saving: it rewrites the move when
   *  it lands, so "Do it" waits for it or the kept step would be wiped. */
  waiting?: boolean
  onClose: () => void
}) {
  const [fix, setFix] = useState<Fix | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    api.post('utilities?resource=stuck', { project_id: projectId, problem }, { timeout: 40_000 })
      .then(r => { if (live) setFix(r as Fix) })
      .catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [projectId, problem])

  const muted = { color: 'var(--brand-text-secondary)' }

  if (failed) return <p className="text-[13px]" style={muted}>Saved what went wrong. The fix didn't come back; try again in a bit.</p>
  if (!fix) {
    return (
      <p className="flex items-center gap-2 text-[13px]" style={muted} aria-live="polite">
        <Loader2 size={13} className="animate-spin" /> Saved. Looking up how people get past this, and checking it…
      </p>
    )
  }
  if (!fix.fix && !fix.step && !fix.before) {
    return <p className="text-[13px]" style={muted}>Saved. Nothing checked came back for this one, so nothing is guessed.</p>
  }

  return (
    <div className="glass-card p-3.5 space-y-3" aria-live="polite">
      <div className="space-y-1">
        <p className="eyebrow">What went wrong</p>
        <p className="text-[15px] leading-snug" style={muted}>“{problem}”</p>
      </div>
      {fix.before && (
        <div className="space-y-1">
          <p className="eyebrow">You've been here before</p>
          <p className="text-[15px] leading-snug">You said: “{fix.before}”</p>
        </div>
      )}
      {fix.fix && (
        <div className="space-y-1">
          <p className="eyebrow">How people get past it</p>
          <p className="text-[15px] leading-snug">{fix.fix}</p>
          {fix.source && (
            <a href={fix.source.url} target="_blank" rel="noopener noreferrer" className="text-[13px] underline underline-offset-2" style={muted}>
              checked: {fix.source.title} ↗
            </a>
          )}
        </div>
      )}
      {fix.step && (
        <div className="space-y-2">
          <p className="eyebrow">One small step</p>
          <p className="text-[15px] leading-snug">{fix.step}</p>
          {waiting
            ? <p className="text-[13px]" style={muted}>Saving your words first…</p>
            : <KeepMove projectId={projectId} text={fix.step} onNotNow={onClose} notNowLabel="Not now" />}
        </div>
      )}
    </div>
  )
}
