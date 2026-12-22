/**
 * The ledger under a project's pieces (api/_lib/ledger.ts): what the pieces
 * show they can do, each tied to the pieces that prove it; what they said
 * they're still working on, in their words; and something bigger they could
 * make, offered once, and only when nothing big is half made.
 *
 * Owner, 13 Dec 2026: "pride, not hubris… cool, calm, this is what I've
 * done, but it's not showing off." So it's plain text in the quiet voice:
 * no badges, no colour, no counts, nothing to share. What's still rough sits
 * beside what's done, because both are true.
 */

import { useState } from 'react'
import { api } from '../../lib/apiClient'
import { useProjectStore } from '../../stores/useProjectStore'
import { newIdeaInput } from '../../lib/projectStage'

export interface LedgerData {
  can: { text: string; pieces: number[] }[]
  still: string | null
  size_up: string | null
  size_up_title?: string | null
  size_up_answer?: 'yes' | 'no'
  arc?: { started: string; shifted: string; emerging: string } | null
}

const pieceList = (ns: number[]) => ns.map(n => `No ${n}`).join(', ')

export function Ledger({ projectId, ledger, offerBigger = true }: {
  projectId: string
  ledger: LedgerData
  /** False while a big project is still half made: a bigger thing then just
   *  feeds over-promising (gate, 13 Dec 2026). Finish first. */
  offerBigger?: boolean
}) {
  const [answer, setAnswer] = useState(ledger.size_up_answer ?? null)
  const [busy, setBusy] = useState(false)
  const createProject = useProjectStore(s => s.createProject)
  const muted = { color: 'var(--brand-text-secondary)' }

  const answerSizeUp = async (a: 'yes' | 'no') => {
    setBusy(true)
    try {
      if (a === 'yes' && ledger.size_up) {
        const idea = newIdeaInput(ledger.size_up_title || ledger.size_up.split(/[:.]/)[0].slice(0, 60), ledger.size_up)
        // The app wrote these words, so the corpus never quotes them as theirs.
        await createProject({ ...idea, metadata: { ...idea.metadata, from_suggestion: `ledger:${projectId}` } })
      }
      await api.post('utilities?resource=ledger', { project_id: projectId, size_up: a })
      setAnswer(a)
    } catch {
      // Leave the offer up; nothing was lost.
    } finally {
      setBusy(false)
    }
  }

  const bigger = offerBigger && ledger.size_up && !answer
  if (!ledger.can.length && !ledger.still && !bigger) return null

  return (
    <div className="space-y-4">
      {ledger.can.length > 0 && (
        <div>
          <p className="text-[13px] font-semibold mb-1" style={muted}>What these show</p>
          <ul className="space-y-2">
            {ledger.can.map(c => (
              <li key={c.text} className="text-[15px] leading-snug">
                {c.text}<span className="text-[13px]" style={muted}> · {pieceList(c.pieces)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {ledger.still && (
        <p className="text-[13px] leading-snug" style={muted}>Still working on: “{ledger.still}”</p>
      )}
      {bigger && (
        <div className="pt-1 space-y-1.5">
          <p className="text-[13px] font-semibold" style={muted}>Something bigger you could make</p>
          <p className="text-[15px] leading-snug">{ledger.size_up}</p>
          <div className="flex items-center gap-3">
            <button type="button" className="min-h-[44px] px-1 text-[13px] font-semibold underline underline-offset-4" disabled={busy} onClick={() => void answerSizeUp('yes')}>Save it for later</button>
            <button type="button" className="min-h-[40px] px-2 text-[13px] font-medium" style={muted} disabled={busy} onClick={() => void answerSizeUp('no')}>No thanks</button>
          </div>
        </div>
      )}
      {answer === 'yes' && <p className="text-[13px]" style={muted}>Saved with your ideas for later.</p>}
    </div>
  )
}
