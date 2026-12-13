/**
 * "Do it" on an offered step (a take's act, a stuck step). Saved as their
 * next step only on their yes; and when they already have a next step in
 * their own words, it asks before replacing it. Gate, 13 Dec 2026: "Do it"
 * quietly swapped "redo the bass on track 3" for the app's idea.
 */

import { useState } from 'react'
import { useProjectStore } from '../../stores/useProjectStore'
import { readStoredMove, useMoveStore } from '../../stores/useMoveStore'
import { splitDoneWhen } from '../../lib/moveText'

const stripDoneWhen = (t: string) => splitDoneWhen(t).move

type Phase = 'ready' | 'confirm' | 'saving' | 'kept' | 'kept-mine'

export function KeepMove({ projectId, text, onNotNow, notNowLabel = 'Not today', className = '' }: {
  projectId: string
  text: string
  onNotNow: () => void
  notNowLabel?: string
  className?: string
}) {
  const [phase, setPhase] = useState<Phase>('ready')
  const [error, setError] = useState(false)
  const project = useProjectStore(s => s.allProjects.find(p => p.id === projectId))
  const current = project ? readStoredMove(project.metadata, project.last_closeout_text) : null
  const theirs = current?.kind === 'move' ? stripDoneWhen(current.text) : null

  const save = async () => {
    setPhase('saving')
    setError(false)
    await useMoveStore.getState().reworkMove(projectId, { action: 'set', text })
    if (useMoveStore.getState().error) { setError(true); setPhase('ready') } else setPhase('kept')
  }

  const quiet = 'min-h-[40px] px-2 text-[13px] font-medium'
  const muted = { color: 'var(--brand-text-secondary)' }

  if (phase === 'kept') return <p className="text-[13px]" style={muted}>Kept as your next step.</p>
  if (phase === 'kept-mine') return <p className="text-[13px]" style={muted}>Kept yours.</p>

  if (phase === 'confirm') {
    return (
      <div className={`space-y-2 ${className}`}>
        <p className="text-[13px]" style={muted}>You already have a next step: “{theirs}”. Replace it with this?</p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="neon-button min-h-[40px] px-4 rounded-xl text-[13px] font-bold" onClick={() => void save()}>Replace it</button>
          <button type="button" className={quiet} style={muted} onClick={() => setPhase('kept-mine')}>Keep mine</button>
        </div>
      </div>
    )
  }

  return (
    <div className={`space-y-1 ${className}`}>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="neon-button min-h-[40px] px-4 rounded-xl text-[13px] font-bold disabled:opacity-40"
          disabled={phase === 'saving'}
          onClick={() => {
            if (theirs && theirs.trim().toLowerCase() !== stripDoneWhen(text).trim().toLowerCase()) setPhase('confirm')
            else void save()
          }}
        >
          {phase === 'saving' ? 'Keeping…' : 'Do it'}
        </button>
        <button type="button" className={quiet} style={muted} onClick={onNotNow}>{notNowLabel}</button>
      </div>
      {error && <p className="text-[12px]" style={muted}>That didn't save. Try again.</p>}
    </div>
  )
}
