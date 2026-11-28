/**
 * ThoughtOfTheDay — Resurfaced memory as an editorial pull-quote.
 *
 * Rotates daily by seeding into the candidate list with the current day-of-year,
 * so the same user sees a different thought each day.
 */

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import type { Memory } from '../../types'

function dayOfYear(d: Date = new Date()): number {
  const start = new Date(d.getFullYear(), 0, 0)
  const diff = d.getTime() - start.getTime()
  return Math.floor(diff / (1000 * 60 * 60 * 24))
}

export function ThoughtOfTheDay() {
  const [card, setCard] = useState<Memory | null>(null)

  useEffect(() => {
    // The quote only changes once a day, so there's no reason to refetch a
    // batch every time the user lands back on home. Cache the chosen card
    // for the day in sessionStorage; the network call happens once.
    const cacheKey = `thought-of-the-day:${new Date().toISOString().slice(0, 10)}`
    try {
      const cached = sessionStorage.getItem(cacheKey)
      if (cached) {
        setCard(JSON.parse(cached) as Memory)
        return
      }
    } catch { /* ignore parse/storage errors and just fetch */ }

    fetch('/api/memories?resurfacing=true&limit=20')
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        const list: Memory[] = data?.memories || []
        if (list.length === 0) return
        // Rotate deterministically by day-of-year so it changes daily.
        const idx = dayOfYear() % list.length
        const chosen = list[idx]
        setCard(chosen)
        try { sessionStorage.setItem(cacheKey, JSON.stringify(chosen)) } catch { /* quota/full — fine */ }
      })
      .catch(() => {})
  }, [])

  if (!card) return null

  return (
    <section className="pb-6">
      <h2 className="section-header">thought of the <span>day</span></h2>
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: 'easeOut' }}
        className="pastel-panel on-pastel"
        style={{ background: 'var(--rose)', padding: 20, marginBottom: 0 }}
      >
        <p
          className="mb-4 leading-[1.4] text-[20px] font-display"
          style={{ color: 'var(--brand-text-primary)', fontWeight: 600 }}
        >
          {card.body}
        </p>
        <span className="eyebrow">
          {new Date(card.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
        </span>
      </motion.div>
    </section>
  )
}
