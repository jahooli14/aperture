/**
 * Tap words on a page to change them where they are. Replaces the old
 * "Edit details" sheet (owner, 20 Dec 2026: "you should just be able to edit
 * everything in line"). Shows the words as text; tapping opens a box with
 * Save and Cancel; a failed save keeps what was typed.
 */

import { useEffect, useState, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'

export function InlineEdit({ value, onSave, display, label, placeholder, multiline, inputType = 'text', allowEmpty }: {
  value: string
  onSave: (next: string) => Promise<void>
  /** What shows when not editing. Defaults to the value. */
  display?: ReactNode
  label: string
  placeholder?: string
  multiline?: boolean
  inputType?: 'text' | 'date'
  allowEmpty?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (!editing) setDraft(value) }, [value, editing])

  const save = async () => {
    const next = draft.trim()
    if (saving || (!next && !allowEmpty)) return
    if (next === value.trim()) { setEditing(false); return }
    setSaving(true)
    setError(null)
    try {
      await onSave(next)
      setEditing(false)
    } catch {
      setError("Couldn't save that. Your words are still here.")
    } finally {
      setSaving(false)
    }
  }

  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} aria-label={`Edit ${label}`} className="block w-full text-left">
        {display ?? value}
      </button>
    )
  }
  return (
    <div className="space-y-2">
      {multiline ? (
        <textarea
          value={draft}
          onChange={e => setDraft(e.target.value)}
          rows={Math.min(8, Math.max(3, Math.ceil(draft.length / 40)))}
          aria-label={label}
          placeholder={placeholder}
          autoFocus
          className="field w-full px-3 py-2.5 text-[15px]"
        />
      ) : (
        <input
          type={inputType}
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void save() } }}
          aria-label={label}
          placeholder={placeholder}
          autoFocus
          className="field w-full px-3 min-h-[44px] text-[15px]"
        />
      )}
      {error && <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>{error}</p>}
      <div className="flex gap-2">
        <button onClick={() => { void save() }} disabled={saving || (!draft.trim() && !allowEmpty)} className="neon-button flex-1 py-2.5 rounded-xl text-[15px] font-semibold flex items-center justify-center gap-2">
          {saving ? <><Loader2 size={14} className="animate-spin" /> Saving…</> : 'Save'}
        </button>
        <button onClick={() => { setDraft(value); setEditing(false); setError(null) }} disabled={saving} className="quiet-pill px-4 min-h-[44px]">Cancel</button>
      </div>
    </div>
  )
}
