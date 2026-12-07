/**
 * The wait while an episode is made, as something to play with.
 *
 * Three circles (projects, notes, taste) you can drag and fling; they spring
 * back and close in on each other as the episode moves through its stages.
 * Real titles fly from each circle into the middle. Tap a circle to throw one
 * in; tap the middle for a question to chew on. While recording, the two
 * hosts' voices bounce in turn. Ambient motion stops under reduced motion.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import type { VennEpisode } from '../../lib/vennPodcast'
import { useProjectStore } from '../../stores/useProjectStore'
import { useMemoryStore } from '../../stores/useMemoryStore'

type Ring = 'projects' | 'notes' | 'taste'

const STAGES = [
  { key: 'gathering', label: 'Reading' },
  { key: 'writing', label: 'Writing' },
  { key: 'recording', label: 'Recording' },
  { key: 'uploading', label: 'Packing' },
] as const

const STAGE_LINE: Record<string, string> = {
  gathering: 'Reading through your projects, notes and taste…',
  writing: 'Ana and Cal are arguing over the angle…',
  recording: 'Recording both voices…',
  uploading: 'Nearly there, packing it up…',
}

// How far each circle sits from the middle, by stage. They close in as it goes.
const SPREAD = [64, 48, 34, 24]

const RINGS: { key: Ring; label: string; color: string; angle: number }[] = [
  { key: 'projects', label: 'Projects', color: 'var(--peach)', angle: -90 },
  { key: 'notes', label: 'Notes', color: 'var(--mint)', angle: 30 },
  { key: 'taste', label: 'Taste', color: 'var(--lilac)', angle: 150 },
]

const QUESTIONS = [
  'What do you keep almost starting?',
  'What do you love that you would never make?',
  'Which project only exists when you talk about it?',
  'What would the ten-minute version be?',
  'What are you waiting for permission to do?',
  'What did you care about five years ago that you still do?',
  'Which hobby quietly turned into a chore?',
  'What would you make if nobody saw it?',
]

const FALLBACK: Record<Ring, string[]> = {
  projects: ['the one on Today', 'the build list', 'an old idea'],
  notes: ['a walk note', 'something said in passing', 'an old note'],
  taste: ['a favourite book', 'a film you rated', 'a record you love'],
}

const CIRCLE = 132
const STAGE_H = 250

interface Flight { id: number; ring: Ring; text: string }

function pick<T>(xs: T[]): T {
  return xs[Math.floor(Math.random() * xs.length)]
}

export function BrewingStage({ episode }: { episode: VennEpisode }) {
  const reduce = useReducedMotion()
  const projects = useProjectStore(s => s.allProjects)
  const memories = useMemoryStore(s => s.memories)

  const [elapsed, setElapsed] = useState(() =>
    Math.max(0, Math.floor((Date.now() - Date.parse(episode.created_at)) / 1000)),
  )
  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsed(Math.max(0, Math.floor((Date.now() - Date.parse(episode.created_at)) / 1000)))
    }, 1000)
    return () => window.clearInterval(id)
  }, [episode.created_at])

  const stageIdx = Math.max(0, STAGES.findIndex(s => s.key === (episode.stage ?? 'gathering')))
  const spread = SPREAD[stageIdx] ?? SPREAD[0]

  const pool = useMemo<Record<Ring, string[]>>(() => {
    const proj = (projects ?? [])
      .filter(p => !['abandoned', 'graveyard', 'archived'].includes(p.status))
      .map(p => p.title)
      .filter(Boolean)
      .slice(0, 12)
    const notes = (memories ?? [])
      .map(m => m.title)
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      .slice(0, 12)
    return {
      projects: proj.length ? proj : FALLBACK.projects,
      notes: notes.length ? notes : FALLBACK.notes,
      taste: episode.threads.length ? episode.threads : FALLBACK.taste,
    }
  }, [projects, memories, episode.threads])

  const [flights, setFlights] = useState<Flight[]>([])
  const nextId = useRef(0)
  const launch = useCallback((ring: Ring) => {
    const id = nextId.current++
    setFlights(prev => [...prev.slice(-5), { id, ring, text: pick(pool[ring]) }])
    window.setTimeout(() => setFlights(prev => prev.filter(f => f.id !== id)), 1900)
  }, [pool])

  // Ambient: something from one of the circles drifts into the middle.
  useEffect(() => {
    if (reduce) return
    const id = window.setInterval(() => launch(pick(RINGS).key), 2200)
    return () => window.clearInterval(id)
  }, [launch, reduce])

  const [bump, setBump] = useState<Ring | null>(null)
  const [question, setQuestion] = useState<string | null>(null)
  const [ripple, setRipple] = useState(0)
  const askedRef = useRef<string[]>([])
  const poke = () => {
    setRipple(r => r + 1)
    const fresh = QUESTIONS.filter(q => !askedRef.current.includes(q))
    const q = pick(fresh.length ? fresh : QUESTIONS)
    askedRef.current = [...askedRef.current.slice(-4), q]
    setQuestion(q)
  }

  const pos = (angle: number, r: number) => ({
    x: Math.cos((angle * Math.PI) / 180) * r,
    y: Math.sin((angle * Math.PI) / 180) * r,
  })

  const recording = episode.stage === 'recording' || episode.stage === 'uploading'
  const expected = episode.length === 'deep' ? 110 : 65
  const pct = Math.min(96, Math.max(6, Math.round((elapsed / expected) * 100)))

  return (
    <div
      className="rounded-[16px] p-4 sm:p-5 space-y-3 select-none"
      style={{ background: '#f7efd8', border: '1.5px solid var(--ink)', color: '#11152a' }}
    >
      <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.12em]" style={{ color: '#343a63' }}>
        <span>Making your episode</span>
        <span className="tabular-nums">{elapsed}s</span>
      </div>

      {/* The Venn you can play with */}
      <div className="relative w-full overflow-hidden rounded-[12px]" style={{ height: STAGE_H, background: '#fbf6e8' }}>
        {RINGS.map(r => {
          const p = pos(r.angle, spread)
          return (
            <motion.button
              key={r.key}
              type="button"
              aria-label={`Throw something from ${r.label} into the middle`}
              drag
              dragSnapToOrigin
              dragElastic={0.6}
              whileDrag={{ scale: 1.08 }}
              onTap={() => {
                launch(r.key)
                setBump(r.key)
                window.setTimeout(() => setBump(null), 250)
              }}
              initial={false}
              animate={{ x: p.x, y: p.y, scale: bump === r.key ? 1.1 : 1 }}
              transition={{ type: 'spring', stiffness: 120, damping: 14 }}
              className="absolute rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing touch-none"
              style={{
                width: CIRCLE,
                height: CIRCLE,
                left: `calc(50% - ${CIRCLE / 2}px)`,
                top: STAGE_H / 2 - CIRCLE / 2,
                background: r.color,
                border: '1.5px solid #11152a',
                mixBlendMode: 'multiply',
              }}
            >
              <span
                className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] pointer-events-none"
                style={{ transform: `translate(${pos(r.angle, 30).x}px, ${pos(r.angle, 30).y}px)` }}
              >
                {r.label}
              </span>
            </motion.button>
          )
        })}

        {/* Titles flying into the middle */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <AnimatePresence>
          {flights.map(f => {
            const ring = RINGS.find(r => r.key === f.ring)!
            const from = pos(ring.angle, spread + 44)
            return (
              <motion.span
                key={f.id}
                initial={{ x: from.x, y: from.y, opacity: 0, scale: 0.9 }}
                animate={{ x: 0, y: 0, opacity: [0, 1, 1, 0], scale: [0.9, 1, 1, 0.6] }}
                exit={{ opacity: 0 }}
                transition={{ duration: 1.8, ease: 'easeInOut' }}
                className="absolute pointer-events-none whitespace-nowrap max-w-[180px] truncate px-2 py-0.5 rounded-full text-[11px] font-semibold"
                style={{
                  background: ring.color,
                  border: '1px solid #11152a',
                }}
              >
                {f.text}
              </motion.span>
            )
          })}
        </AnimatePresence>
        </div>

        {/* The middle: tap for a question */}
        <button
          type="button"
          onClick={poke}
          aria-label="Ask me something while I wait"
          className="absolute rounded-full"
          style={{
            width: 34,
            height: 34,
            left: 'calc(50% - 17px)',
            top: STAGE_H / 2 - 17,
            background: '#11152a',
            border: '2px solid #fbf6e8',
          }}
        >
          <AnimatePresence>
            {!reduce && (
              <motion.span
                key={ripple}
                initial={{ scale: 1, opacity: 0.6 }}
                animate={{ scale: 3.2, opacity: 0 }}
                transition={{ duration: 0.9 }}
                className="absolute inset-0 rounded-full pointer-events-none"
                style={{ border: '2px solid #11152a' }}
              />
            )}
          </AnimatePresence>
        </button>

        <p className="absolute bottom-2 left-0 right-0 text-center text-[11px] font-medium pointer-events-none" style={{ color: '#343a63' }}>
          Drag the circles · tap one · tap the middle
        </p>
      </div>

      {/* A question to chew on, from the middle */}
      <AnimatePresence mode="wait">
        {question && (
          <motion.p
            key={question}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="text-[15px] font-bold leading-snug text-center"
          >
            {question}
          </motion.p>
        )}
      </AnimatePresence>

      {/* Title as soon as it's written */}
      {episode.title && (
        <div className="space-y-1.5">
          <h3 className="font-display text-[19px] font-bold leading-snug">{episode.title}</h3>
          {episode.threads.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {episode.threads.map((t, i) => (
                <span key={`${t}-${i}`} className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-white/70 border border-[#11152a]/20">
                  {t}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Two voices taking turns while recording */}
      {recording && (
        <div className="flex items-center justify-center gap-6">
          {(['Ana', 'Cal'] as const).map((name, i) => (
            <div key={name} className="flex items-center gap-2">
              <span className="text-[12px] font-bold">{name}</span>
              <div className="flex items-end gap-[3px] h-5">
                {[0, 1, 2, 3, 4].map(b => (
                  <motion.span
                    key={b}
                    className="w-[3px] rounded-full"
                    style={{ background: '#11152a', height: 6 }}
                    animate={reduce ? undefined : { height: [4, 18 - b * 2, 6, 14, 4] }}
                    transition={{ duration: 1.1, repeat: Infinity, delay: i * 1.1 + b * 0.08, repeatDelay: 1.1 }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Stage rail */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-4 gap-1.5">
          {STAGES.map((s, i) => (
            <div key={s.key} className="space-y-1">
              <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(17,21,42,0.12)' }}>
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: '#11152a' }}
                  initial={false}
                  animate={{ width: i < stageIdx ? '100%' : i === stageIdx ? `${Math.max(15, pct)}%` : '0%' }}
                  transition={{ duration: 0.6 }}
                />
              </div>
              <p className="text-[11px] font-semibold" style={{ color: i <= stageIdx ? '#11152a' : '#5b6085' }}>
                {s.label}
              </p>
            </div>
          ))}
        </div>
        <p className="text-[13px] leading-relaxed" style={{ color: '#343a63' }}>
          {STAGE_LINE[episode.stage ?? 'gathering'] ?? STAGE_LINE.gathering} Takes about {episode.length === 'deep' ? 'two minutes' : 'a minute'}. Safe to lock your phone; it'll be here when you're back.
        </p>
      </div>
    </div>
  )
}
