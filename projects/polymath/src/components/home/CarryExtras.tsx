/**
 * Two quiet things you can tell the app about the thing you carried, both
 * optional and never asked twice:
 *  - "That landed": it was a breakthrough. The strongest sign there is; the
 *    next ones lean the way it went (api/_lib/carry-signal.ts).
 *  - "Did it show up while you were out?": say what turned up. It is saved as
 *    a note, and counts the same way.
 * Replaces the old bedtime breakthrough button and morning follow-up.
 */

import { useEffect, useState } from 'react'
import { VoiceInput } from '../VoiceInput'
import { api } from '../../lib/apiClient'
import { haptic } from '../../utils/haptics'

const CARRY_KEY = 'theseus-carrying'

export function readCarrying(): string | null {
  try { return localStorage.getItem(CARRY_KEY) } catch { return null }
}
export function setCarrying(id: string | null): void {
  try { if (id) localStorage.setItem(CARRY_KEY, id); else localStorage.removeItem(CARRY_KEY) } catch { /* private window */ }
}

const quiet = { color: 'rgb(var(--brand-primary-rgb))' }

export function CarryExtras({ sparkId, carrying }: { sparkId: string; carrying: boolean }) {
  const [landed, setLanded] = useState(false)
  const [open, setOpen] = useState(carrying)
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setLanded(false)
    setOpen(carrying)
    setText('')
    setSaving(false)
    setDone(null)
    setFailed(false)
  }, [sparkId, carrying])

  const markLanded = async () => {
    haptic.light()
    setLanded(true)
    try { await api.post('utilities?resource=carry-signal', { spark_id: sparkId, signal: 'landed' }) } catch { setLanded(false) }
  }

  const saveShowedUp = async () => {
    const said = text.trim()
    if (!said || saving) return
    setSaving(true)
    setFailed(false)
    try {
      await api.post('utilities?resource=respond', { spark_id: sparkId, response_text: said })
      await api.post('utilities?resource=carry-signal', { spark_id: sparkId, signal: 'showed_up' })
      setCarrying(null)
      setDone('Kept as a note.')
      setOpen(false)
      setText('')
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          className="text-[13px] min-h-[40px] px-2 font-medium disabled:cursor-default"
          style={landed ? { color: 'var(--brand-text-muted)' } : quiet}
          disabled={landed}
          onClick={() => void markLanded()}
        >
          {landed ? 'Marked. Good.' : 'That landed'}
        </button>
        {!open && !done && (
          <button type="button" className="text-[13px] min-h-[40px] px-2" style={quiet} onClick={() => setOpen(true)}>
            {carrying ? 'Did it show up while you were out?' : 'It showed up'}
          </button>
        )}
        {done && <span className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>{done}</span>}
      </div>

      {open && (
        <div className="mt-2">
          <p className="text-[13px] mb-2" style={{ color: 'var(--brand-text-secondary)' }}>
            Did it show up while you were out? Say what turned up, or nothing at all.
          </p>
          <VoiceInput onTranscript={t => setText(c => (c ? `${c} ${t}` : t))} maxDuration={120} />
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Or type it..."
            rows={2}
            aria-label="What showed up"
            className="field w-full mt-2 px-3 py-2 text-sm resize-none"
          />
          {failed && <p role="alert" className="text-[13px] mt-1" style={{ color: 'rgb(var(--color-error-rgb))' }}>That did not save. Try again.</p>}
          <div className="flex items-center gap-3 mt-2">
            <button
              type="button"
              className="neon-button min-h-[40px] px-4 rounded-lg text-[14px] disabled:opacity-100"
              style={!text.trim() || saving ? { background: 'var(--raised-2)', color: 'var(--mut)', borderColor: 'var(--edge)' } : undefined}
              disabled={!text.trim() || saving}
              onClick={() => void saveShowedUp()}
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" className="text-[13px] min-h-[40px]" style={{ color: 'var(--brand-text-muted)' }} onClick={() => { setOpen(false); setCarrying(null) }}>
              Nothing showed up
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
