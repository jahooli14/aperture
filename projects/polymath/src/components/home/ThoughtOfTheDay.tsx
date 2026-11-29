/**
 * ThoughtOfTheDay — Resurfaced memory as a tilted dog-eared pull-quote slip
 * (.riso-slip) with Literata quote text.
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
        initial={{ opacity: 0, y: 12, rotate: -0.8 }}
        animate={{ opacity: 1, y: 0, rotate: -0.6 }}
        transition={{ duration: 0.55, ease: 'easeOut' }}
        className="riso-slip on-pastel relative rounded-[14px] p-5 border-[1.5px] border-[#11152a]"
        style={{
          background: 'var(--rose)',
          boxShadow: '3px 3px 0 #11152a',
        }}
      >
        {/* Dog-ear corner fold */}
        <span
          aria-hidden="true"
          className="absolute top-0 right-0 w-5 h-5 pointer-events-none"
          style={{
            background: 'linear-gradient(225deg, #11152a 48%, rgba(17,21,42,0.18) 50%, transparent 54%)',
            borderTopRightRadius: '12px',
          }}
        />
        <p
          className="mb-4 leading-[1.5] text-[19px] pr-4 text-[#11152a]"
          style={{
            fontFamily: 'var(--brand-font-reading)',
            fontStyle: 'italic',
            fontWeight: 500,
          }}
        >
          “{card.body}”
        </p>
        <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#343a63]">
          {new Date(card.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
        </span>
      </motion.div>
    </section>
  )
}
