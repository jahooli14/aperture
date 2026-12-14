/**
 * ThoughtOfTheDay — Resurfaced memory as a tilted dog-eared pull-quote slip
 * (.riso-slip) with Literata quote text.
 *
 * Rotates daily by seeding into the candidate list with the current day-of-year,
 * so the same user sees a different thought each day.
 */

import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import type { Memory } from '../../types'
import { api } from '../../lib/apiClient'
import { useMemoryStore } from '../../stores/useMemoryStore'

function dayOfYear(d: Date = new Date()): number {
  const start = new Date(d.getFullYear(), 0, 0)
  const diff = d.getTime() - start.getTime()
  return Math.floor(diff / (1000 * 60 * 60 * 24))
}

export function ThoughtOfTheDay() {
  const navigate = useNavigate()
  const [card, setCard] = useState<Memory | null>(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const memoryCount = useMemoryStore(s => s.memories.length)

  const handleSave = async () => {
    if (!card || saving) return
    const trimmed = draft.trim()
    if (!trimmed) return
    setSaving(true)
    setSaveError(null)
    try {
      const updated = await useMemoryStore.getState().updateMemory(card.id, {
        title: card.title,
        body: trimmed,
        tags: card.tags?.length ? card.tags : undefined,
        memory_type: card.memory_type || undefined,
        image_urls: card.image_urls?.length ? card.image_urls : undefined,
      })
      const nextCard: Memory = { ...card, ...(updated ?? {}), body: trimmed }
      setCard(nextCard)
      const localDay = new Date().toLocaleDateString('en-CA')
      try {
        sessionStorage.setItem(`thought-of-the-day:${localDay}`, JSON.stringify(nextCard))
      } catch { /* quota/full — fine */ }
      setEditing(false)
    } catch {
      setSaveError("Couldn't save that. Try again.")
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    const localDay = new Date().toLocaleDateString('en-CA')
    const cacheKey = `thought-of-the-day:${localDay}`
    try {
      const cached = sessionStorage.getItem(cacheKey)
      if (cached) {
        setCard(JSON.parse(cached) as Memory)
        return
      }
    } catch { /* ignore parse/storage errors and just fetch */ }

    api.get('memories?resurfacing=true&limit=20')
      .then(data => {
        if (cancelled) return
        const list: Memory[] = data?.memories || []
        if (list.length === 0) return
        const idx = dayOfYear() % list.length
        const chosen = list[idx]
        setCard(chosen)
        try { sessionStorage.setItem(cacheKey, JSON.stringify(chosen)) } catch { /* quota/full — fine */ }
      })
      .catch(() => {})

    return () => { cancelled = true }
  }, [])

  if (!card) {
    if (memoryCount > 2) return null
    return (
      <section className="pb-6">
        <h2 className="section-header">thought of the <span>day</span></h2>
        <div className="riso-slip p-5 pr-7">
          <p
            className="leading-[1.55] text-[16px]"
            style={{
              fontFamily: 'var(--brand-font-reading)',
              fontStyle: 'italic',
              color: 'var(--brand-text-secondary)',
            }}
          >
            Thoughts you capture on a walk resurface here later — one quiet line at a time.
          </p>
        </div>
      </section>
    )
  }

  return (
    <section className="pb-6">
      <h2 className="section-header">thought of the <span>day</span></h2>
      <motion.blockquote
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="riso-slip p-5 pr-7"
      >
        {editing ? (
          <div className="mb-3 space-y-2.5">
            <textarea
              value={draft}
              onChange={e => setDraft(e.target.value)}
              rows={3}
              disabled={saving}
              aria-label="Edit thought of the day"
              className="w-full rounded-xl p-3 text-[16px] leading-[1.5] resize-y border-[1.5px] border-[#11152a]/25 bg-white/70 focus:outline-none focus:border-[#11152a] disabled:opacity-60"
              style={{
                fontFamily: 'var(--brand-font-reading)',
                color: 'var(--txt)',
              }}
            />
            {saveError && (
              <p className="text-[12px]" style={{ color: 'rgb(var(--color-error-rgb))' }}>
                {saveError}
              </p>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => { void handleSave() }}
                disabled={saving || !draft.trim()}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl text-[13px] font-semibold bg-[#11152a] text-[#fdfaf3] border-[1.5px] border-[#11152a] disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => { setEditing(false); setSaveError(null) }}
                disabled={saving}
                className="min-h-[40px] px-3 py-1.5 rounded-xl text-[13px] font-medium border border-[#11152a]/20 bg-white/45 text-[#343a63] hover:text-[#11152a] disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <p
            role="button"
            tabIndex={0}
            aria-label="Open this thought"
            onClick={() => navigate(`/memories?id=${card.id}`)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                navigate(`/memories?id=${card.id}`)
              }
            }}
            className="mb-3 leading-[1.55] text-[19px] cursor-pointer hover:opacity-85 transition-opacity"
            style={{
              fontFamily: 'var(--brand-font-reading)',
              fontStyle: 'italic',
              fontWeight: 500,
              color: 'var(--txt)',
            }}
          >
            “{card.body}”
          </p>
        )}
        <footer className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.12em]" style={{ color: 'var(--mut)' }}>
          <span>
            {new Date(card.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
          </span>
          {!editing && (
            <button
              type="button"
              onClick={() => { setDraft(card.body); setSaveError(null); setEditing(true) }}
              className="min-h-[40px] px-2 -mr-2 font-mono text-[11px] uppercase tracking-[0.12em] opacity-75 hover:opacity-100 transition-opacity"
              style={{ color: 'var(--mut)' }}
            >
              Edit
            </button>
          )}
        </footer>
      </motion.blockquote>
    </section>
  )
}
