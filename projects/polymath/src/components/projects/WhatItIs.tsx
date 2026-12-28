/**
 * "What it is now" -- the paragraph at the top of a project page
 * (api/_lib/project-summary.ts). Drafted from everything said about the
 * project, answers included; tap to put it in your own words, typed or said.
 * Yours is never redrafted. Falls back to the old one-line description
 * until a paragraph exists.
 */

import { useCallback, useEffect, useState } from 'react'
import { VoiceInput } from '../VoiceInput'
import { api } from '../../lib/apiClient'
import { haptic } from '../../utils/haptics'

interface EvolutionPlank {
  at: string
  shift: string
  from?: string
}

interface Summary {
  text: string
  by: 'notes' | 'you'
  planks?: EvolutionPlank[]
}

function cleanPlanks(raw: unknown): EvolutionPlank[] {
  if (!Array.isArray(raw)) return []
  const out: EvolutionPlank[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const p = item as Record<string, unknown>
    const at = typeof p.at === 'string' ? p.at.trim() : ''
    const shift = typeof p.shift === 'string' ? p.shift.trim() : ''
    if (!at || !shift) continue
    const from = typeof p.from === 'string' ? p.from.trim() : ''
    out.push(from ? { at, shift, from } : { at, shift })
    if (out.length >= 4) break
  }
  return out
}

function shortDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim())
  if (!m) return iso
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

function stored(metadata: unknown): Summary | null {
  const s = (metadata as { summary?: Partial<Summary> } | null)?.summary
  if (!s || typeof s.text !== 'string' || !s.text.trim()) return null
  const planks = Array.isArray(s.planks) ? cleanPlanks(s.planks) : undefined
  return {
    text: s.text,
    by: s.by === 'you' ? 'you' : 'notes',
    ...(planks !== undefined ? { planks } : {}),
  }
}

export function WhatItIs({ project, only, lines = 3 }: {
  project: { id: string; description?: string | null; metadata?: unknown }
  /** 'text': just the paragraph (under the title). 'timeline': just how it evolved (in More). */
  only?: 'text' | 'timeline'
  lines?: 2 | 3
}) {
  const [summary, setSummary] = useState<Summary | null>(() => stored(project.metadata))
  const [open, setOpen] = useState(false)
  const [showOriginal, setShowOriginal] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  // Quietly bring it up to date with the notes. The server leaves yours alone.
  const loadSummary = useCallback((isCancelled?: () => boolean) => {
    return api.get(`utilities?resource=project-summary&project_id=${encodeURIComponent(project.id)}`, { timeout: 30_000 })
      .then((d: unknown) => {
        const s = (d as { summary?: Summary | null }).summary
        if (!isCancelled?.() && s?.text) {
          const planks = Array.isArray(s.planks) ? cleanPlanks(s.planks) : undefined
          setSummary({
            text: s.text,
            by: s.by === 'you' ? 'you' : 'notes',
            ...(planks !== undefined ? { planks } : {}),
          })
        }
      })
      .catch(() => undefined)
  }, [project.id])

  useEffect(() => {
    let cancelled = false
    setShowOriginal(false)
    if (only !== 'timeline') void loadSummary(() => cancelled)
    return () => { cancelled = true }
  }, [loadSummary, only])

  useEffect(() => {
    if (only === 'timeline') return undefined
    let cancelled = false
    const onSpaceChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ projectId?: string }>).detail
      if (detail?.projectId === project.id) {
        void loadSummary(() => cancelled)
      }
    }
    window.addEventListener('project-space-changed', onSpaceChanged)
    return () => {
      cancelled = true
      window.removeEventListener('project-space-changed', onSpaceChanged)
    }
  }, [project.id, loadSummary, only])

  const original = project.description?.trim() || ''
  const planks = summary?.planks ?? []
  const evolved = Boolean(
    summary?.text &&
    original &&
    original.toLowerCase() !== summary.text.trim().toLowerCase() &&
    !summary.text.toLowerCase().includes(original.toLowerCase().slice(0, 40))
  )
  const hasTimeline = planks.length > 0 || evolved
  const text = summary?.text || original

  const save = async () => {
    setSaving(true)
    setNote(null)
    try {
      const d = await api.post('utilities?resource=project-summary', { project_id: project.id, text: draft }, { timeout: 30_000 }) as { summary?: Summary | null }
      if (d.summary) {
        const nextPlanks = Array.isArray(d.summary.planks) ? cleanPlanks(d.summary.planks) : summary?.planks
        setSummary({
          text: d.summary.text,
          by: d.summary.by === 'you' ? 'you' : 'notes',
          ...(nextPlanks !== undefined ? { planks: nextPlanks } : {}),
        })
      }
      haptic.success()
      setEditing(false)
    } catch {
      setNote("That didn't save. Try again.")
    } finally {
      setSaving(false)
    }
  }

  if (editing && only !== 'timeline') {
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

  if (only === 'timeline' && !hasTimeline) return null

  const needsExpand = text.length > (lines === 2 ? 85 : 140)

  return (
    <div className={only === 'timeline' ? '' : 'mb-2'}>
      {only !== 'timeline' && text ? (
        <button
          type="button"
          onClick={() => {
            if (needsExpand) {
              setOpen(v => !v)
            } else {
              setDraft(text)
              setEditing(true)
            }
          }}
          className="text-left w-full block"
          aria-expanded={needsExpand ? open : undefined}
        >
          <p
            className={`text-[15px] leading-relaxed ${open ? '' : lines === 2 ? 'line-clamp-2' : 'line-clamp-3'}`}
            style={{ color: 'var(--brand-text-secondary)', fontFamily: 'var(--brand-font-body)' }}
          >
            {text}
          </p>
          {!open && (
            <span className="inline-block mt-1 text-[12px] font-semibold" style={{ color: 'var(--brand-text-muted)' }}>
              {needsExpand ? 'Read all of it →' : 'Change it →'}
            </span>
          )}
        </button>
      ) : null}
      {only !== 'timeline' && text && open && (
        <button type="button" className="mt-1 min-h-[44px] text-[13px] font-semibold underline underline-offset-2" style={{ color: 'var(--brand-text-secondary)' }} onClick={() => { setDraft(text); setEditing(true) }}>
          Change it
        </button>
      )}
      {only !== 'text' && hasTimeline && (
        <div className="mt-2">
          <button
            type="button"
            aria-expanded={showOriginal}
            onClick={() => setShowOriginal(v => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-semibold transition-transform active:translate-x-[1px] active:translate-y-[1px]"
            style={{
              background: 'var(--raised)',
              color: 'var(--txt, #11152a)',
              border: '1.5px solid var(--edge-bold, #11152a)',
              boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.18)',
            }}
          >
            {showOriginal
              ? (planks.length > 0 ? 'Hide evolution ▴' : 'Hide original ▴')
              : (planks.length > 0
                ? `How it evolved (${planks.length} ${planks.length === 1 ? 'shift' : 'shifts'}) ▾`
                : 'How it started ▾')}
          </button>
          {showOriginal && (
            <ol className="border-l-[1.5px] border-[var(--edge-bold)] pl-4 ml-1.5 mt-2.5 space-y-3">
              {original && (
                <li className="relative text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>
                  <span
                    aria-hidden="true"
                    className="absolute -left-[22px] top-1 w-2.5 h-2.5 rounded-full bg-[var(--raised)] border-[1.5px] border-[var(--txt)]"
                  />
                  <p className="eyebrow mb-0.5">STARTED AS</p>
                  <p className="italic leading-relaxed">{original}</p>
                </li>
              )}
              {planks.map((plank, idx) => (
                <li key={`${plank.at}-${idx}`} className="relative text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>
                  <span
                    aria-hidden="true"
                    className="absolute -left-[22px] top-1 w-2.5 h-2.5 rounded-full bg-[#f7dc79] border-[1.5px] border-[var(--txt)]"
                  />
                  <p className="font-mono text-[11px] tracking-tight mb-0.5" style={{ color: 'var(--brand-text-muted)' }}>
                    {shortDate(plank.at)}
                    {plank.from ? <span> · {plank.from}</span> : null}
                  </p>
                  <p className="leading-relaxed">{plank.shift}</p>
                </li>
              ))}
              <li className="relative text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>
                <span
                  aria-hidden="true"
                  className="absolute -left-[22px] top-1 w-2.5 h-2.5 rounded-full bg-[var(--txt)]"
                />
                <p className="eyebrow mb-0.5">NOW</p>
                <p className="leading-relaxed">Shaped into what’s above.</p>
              </li>
            </ol>
          )}
        </div>
      )}
      {/* Only once it's open (or empty): a button under every paragraph
          was one more thing between the title and Update (8 Dec 2026). */}
      {only !== 'timeline' && !text && (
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
          Say what it is
        </button>
      </div>
      )}
    </div>
  )
}
