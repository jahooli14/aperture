/**
 * What comes back after "Hit a problem" (api/_lib/stuck-fix.ts): how people
 * usually get past it (only once a web check says it's true), and one small
 * step to do next. The step is an offer: "Do it" keeps it as their next step.
 */

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { api } from '../../lib/apiClient'
import { useMoveStore } from '../../stores/useMoveStore'

interface Fix { fix: string | null; step: string | null; source?: { title: string; url: string } }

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
  const [kept, setKept] = useState(false)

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
  if (!fix.fix && !fix.step) {
    return <p className="text-[13px]" style={muted}>Saved. Nothing checked came back for this one, so nothing is guessed.</p>
  }

  return (
    <div className="glass-card p-3.5 space-y-3" aria-live="polite">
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
          {kept ? (
            <p className="text-[13px]" style={muted}>Kept as your next step.</p>
          ) : (
            <div className="flex items-center gap-3">
              <button
                type="button"
                className="neon-button min-h-[40px] px-4 rounded-xl text-[13px] font-bold disabled:opacity-40"
                disabled={waiting}
                onClick={async () => {
                  await useMoveStore.getState().reworkMove(projectId, { action: 'set', text: fix.step! })
                  if (!useMoveStore.getState().error) setKept(true)
                }}
              >
                {waiting ? 'Saving your words…' : 'Do it'}
              </button>
              <button type="button" className="min-h-[40px] px-2 text-[13px] font-medium" style={muted} onClick={onClose}>Not now</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
