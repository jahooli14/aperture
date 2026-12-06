/**
 * "What it is now" -- the paragraph at the top of a project page
 * (api/_lib/project-summary.ts). Drafted from everything said about the
 * project, answers included; tap to put it in your own words, typed or said.
 * Yours is never redrafted. Falls back to the old one-line description
 * until a paragraph exists.
 */

import { useEffect, useState } from 'react'
import { VoiceInput } from '../VoiceInput'
import { api } from '../../lib/apiClient'
import { haptic } from '../../utils/haptics'

interface Summary { text: string; by: 'notes' | 'you' }

function stored(metadata: unknown): Summary | null {
  const s = (metadata as { summary?: Partial<Summary> } | null)?.summary
  return s && typeof s.text === 'string' && s.text.trim() ? { text: s.text, by: s.by === 'you' ? 'you' : 'notes' } : null
}

export function WhatItIs({ project }: { project: { id: string; description?: string | null; metadata?: unknown } }) {
  const [summary, setSummary] = useState<Summary | null>(() => stored(project.metadata))
  const [open, setOpen] = useState(false)
  const [showOriginal, setShowOriginal] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  // Quietly bring it up to date with the notes. The server leaves yours alone.
  useEffect(() => {
    let cancelled = false
    setShowOriginal(false)
    api.get(`utilities?resource=project-summary&project_id=${encodeURIComponent(project.id)}`, { timeout: 30_000 })
      .then((d: unknown) => {
        const s = (d as { summary?: Summary | null }).summary
        if (!cancelled && s?.text) setSummary({ text: s.text, by: s.by })
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [project.id])

  const original = project.description?.trim() || ''
  const evolved = Boolean(
    summary?.text &&
    original &&
    original.toLowerCase() !== summary.text.trim().toLowerCase() &&
    !summary.text.toLowerCase().includes(original.toLowerCase().slice(0, 40))
  )
  const text = summary?.text || original

  const save = async () => {
    setSaving(true)
    setNote(null)
    try {
      const d = await api.post('utilities?resource=project-summary', { project_id: project.id, text: draft }, { timeout: 30_000 }) as { summary?: Summary | null }
      if (d.summary) setSummary(d.summary)
      haptic.success()
      setEditing(false)
    } catch {
      setNote("That didn't save. Try again.")
    } finally {
      setSaving(false)
    }
  }

  if (editing) {
    return (
      <div
        className="mb-3 rounded-[14px] p-4 space-y-2.5"
        style={{
          background: 'var(--raised)',
          border: '1.5px solid var(--edge-bold)',
          boxShadow: 'var(--shadow-offset)',
        }}
      >
        <p className="eyebrow">what it is</p>
        <VoiceInput onTranscript={t => setDraft(c => (c ? `${c} ${t}` : t))} maxDuration={120} />
        <textarea
          value={draft}
          onChange={e => setDraft(e.target.value)}
          rows={4}
          className="field w-full px-3 py-2 text-[15px] resize-none"
          style={{
            background: 'var(--raised-2)',
            color: 'var(--txt)',
            border: '1.5px solid var(--edge)',
          }}
          placeholder="What is it now? Say it or type it."
        />
        <div className="flex items-center gap-2.5 pt-0.5">
          <button
            className="neon-button px-4 py-2 text-[13px] font-bold disabled:opacity-50"
            disabled={saving || !draft.trim()}
            onClick={() => { void save() }}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            className="quiet-pill text-[13px]"
            style={{ background: 'var(--raised-2)', color: 'var(--txt)', borderColor: 'var(--edge-bold)' }}
            onClick={() => setEditing(false)}
          >
            Cancel
          </button>
        </div>
        {note && <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>{note}</p>}
      </div>
    )
  }

  return (
    <div className="mb-2">
      {text ? (
        <button onClick={() => setOpen(v => !v)} className="text-left w-full block" aria-expanded={open}>
          <p
            className={`text-[15px] leading-relaxed ${open ? '' : 'line-clamp-3'}`}
            style={{ color: 'var(--brand-text-secondary)', fontFamily: 'var(--brand-font-body)' }}
          >
            {text}
          </p>
          {!open && text.length > 170 && (
            <span className="inline-block mt-1 text-[12px] font-semibold" style={{ color: 'var(--brand-text-muted)' }}>
              Read all of it →
            </span>
          )}
        </button>
      ) : null}
      {evolved && (
        <div className="mt-1.5">
          <button
            type="button"
            aria-expanded={showOriginal}
            onClick={() => setShowOriginal(v => !v)}
            className="text-[12px] font-medium transition-opacity hover:opacity-80"
            style={{ color: 'var(--brand-text-muted)' }}
          >
            {showOriginal ? 'Hide original ▴' : 'How it started ▾'}
          </button>
          {showOriginal && (
            <div
              className="border-l-2 border-[#11152a]/30 pl-3 mt-2 text-[13px] italic"
              style={{ color: 'var(--brand-text-secondary)' }}
            >
              <p className="eyebrow not-italic mb-0.5">STARTED AS</p>
              <p className="leading-relaxed">{original}</p>
            </div>
          )}
        </div>
      )}
      <div className={text ? 'mt-2' : ''}>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-semibold transition-transform active:translate-x-[1px] active:translate-y-[1px]"
          style={{
            background: 'var(--raised)',
            color: 'var(--txt)',
            border: '1.5px solid var(--edge-bold)',
            boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.22)',
          }}
          onClick={() => { setDraft(text); setEditing(true) }}
        >
          {summary?.by === 'you' ? 'Change what it is' : text ? 'Not quite? Say what it is' : 'Say what it is'}
        </button>
      </div>
    </div>
  )
}
