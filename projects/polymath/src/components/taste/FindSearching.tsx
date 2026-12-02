/**
 * The wait for a live "Find me something to read". Shows what it is reading
 * around, in the owner's own words, so the wait is about them, not a
 * spinner. A bar sweeps and the step line moves on; all still under
 * reduced motion.
 */

import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

const STEPS = ['Searching the web', 'Opening the best one', 'Checking it is real and on topic', 'Nearly there']
const STEP_MS = 4500
const TOPIC_MS = 2600

export function FindSearching({ topics }: { topics: string[] }) {
  const still = useReducedMotion()
  const [step, setStep] = useState(0)
  const [topic, setTopic] = useState(0)

  useEffect(() => {
    const id = setInterval(() => setStep(s => Math.min(s + 1, STEPS.length - 1)), STEP_MS)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (topics.length < 2 || still) return
    const id = setInterval(() => setTopic(t => (t + 1) % topics.length), TOPIC_MS)
    return () => clearInterval(id)
  }, [topics.length, still])

  const shown = topics[topic % Math.max(1, topics.length)]

  return (
    <div className="pastel-panel on-pastel overflow-hidden" style={{ background: 'var(--sky)' }} role="status" aria-live="polite">
      <p className="eyebrow mb-3">{topics.length > 0 ? 'Reading around' : 'Picking from your notes'}</p>

      <div className="min-h-[56px] mb-4">
        <AnimatePresence mode="wait" initial={false}>
          {shown ? (
            <motion.p
              key={shown}
              className="type-lead"
              style={{ fontSize: 18 }}
              initial={still ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={still ? undefined : { opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
            >
              {shown}
            </motion.p>
          ) : (
            <div className="space-y-2" aria-hidden>
              <div className="h-4 rounded" style={{ background: 'var(--ink)', opacity: 0.12, width: '85%' }} />
              <div className="h-4 rounded" style={{ background: 'var(--ink)', opacity: 0.12, width: '55%' }} />
            </div>
          )}
        </AnimatePresence>
      </div>

      <div className="h-[6px] rounded-full overflow-hidden mb-3" style={{ border: '1px solid var(--ink)' }} aria-hidden>
        {still ? (
          <div className="h-full" style={{ background: 'var(--ink)', width: `${((step + 1) / STEPS.length) * 100}%` }} />
        ) : (
          <motion.div
            className="h-full w-1/3"
            style={{ background: 'var(--ink)' }}
            animate={{ x: ['-100%', '300%'] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
          />
        )}
      </div>

      <p className="text-[13px] font-semibold">{STEPS[step]}…</p>
    </div>
  )
}
