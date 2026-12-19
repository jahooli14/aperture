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
  const memoryCount = useMemoryStore(s => s.memories.length)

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
      <>
        <div className="section-seam mb-6" aria-hidden />
        <section className="pb-6">
          <h2 className="section-header">from your <span>notes</span></h2>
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
      </>
    )
  }

  return (
    <>
      <div className="section-seam mb-6" aria-hidden />
      <section className="pb-6">
        <h2 className="section-header">from your <span>notes</span></h2>
        <motion.blockquote
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
          className="riso-slip p-5 pr-7"
        >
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
          <footer className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.12em]" style={{ color: 'var(--mut)' }}>
            <span>
              {new Date(card.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
            </span>
            <button
              type="button"
              onClick={() => navigate(`/memories?id=${card.id}&pull=1`)}
              className="min-h-[40px] px-2 -mr-2 font-mono text-[11px] uppercase tracking-[0.12em] opacity-75 hover:opacity-100 transition-opacity"
              style={{ color: 'var(--mut)' }}
            >
              Pull a thread
            </button>
          </footer>
        </motion.blockquote>
      </section>
    </>
  )
}
