/**
 * The wait while an episode is made, as something to play with.
 *
 * Three circles (projects, notes, taste) slowly orbit a centre "well". Real
 * titles arc out of each circle into the well, and the well fills as the
 * episode moves through its steps. Drag and fling a circle (it springs back),
 * tap one to throw a title in, tap the well for a question to chew on. While
 * recording, the well turns into the two hosts' voices taking turns. As soon
 * as the script exists its title and the idea from another field show up.
 * Ambient motion stops under reduced motion.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AnimatePresence,
  motion,
  useAnimationFrame,
  useMotionValue,
  useReducedMotion,
  useSpring,
  type MotionValue,
} from 'framer-motion'
import type { VennEpisode } from '../../lib/vennPodcast'
import { useProjectStore } from '../../stores/useProjectStore'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { haptic } from '../../utils/haptics'

type Ring = 'projects' | 'notes' | 'taste'

const STAGES = [
  { key: 'gathering', label: 'Reading' },
  { key: 'writing', label: 'Writing' },
  { key: 'recording', label: 'Recording' },
  { key: 'uploading', label: 'Packing' },
] as const

const STAGE_LINE: Record<string, string> = {
  gathering: 'Reading your projects, notes and taste.',
  writing: 'Ana and Cal are arguing over the angle.',
  recording: 'Recording both voices.',
  uploading: 'Packing it up.',
}

// How far each circle sits from the middle, by stage. They close in as it goes.
const SPREAD = [66, 54, 44, 38]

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

const CIRCLE = 118
const STAGE_H = 270
const ORBIT_DEG_PER_S = 7

interface Flight { id: number; ring: Ring; text: string; angle: number }

function pick<T>(xs: T[]): T {
  return xs[Math.floor(Math.random() * xs.length)]
}

const rad = (deg: number) => (deg * Math.PI) / 180

/** One orbiting circle: the orbit moves the wrapper, the button inside drags. */
function OrbitCircle({
  ring,
  spin,
  spread,
  bumped,
  onTap,
}: {
  ring: (typeof RINGS)[number]
  spin: MotionValue<number>
  spread: number
  bumped: boolean
  onTap: () => void
}) {
  const r = useSpring(spread, { stiffness: 60, damping: 14 })
  useEffect(() => { r.set(spread) }, [spread, r])
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  useAnimationFrame(() => {
    const a = rad(ring.angle + spin.get())
    x.set(Math.cos(a) * r.get())
    y.set(Math.sin(a) * r.get())
  })
  return (
    <motion.div
      className="absolute pointer-events-none"
      style={{ x, y, left: `calc(50% - ${CIRCLE / 2}px)`, top: STAGE_H / 2 - CIRCLE / 2, width: CIRCLE, height: CIRCLE }}
    >
      <motion.button
        type="button"
        aria-label={`Throw something from ${ring.label} into the middle`}
        drag
        dragSnapToOrigin
        dragElastic={0.7}
        dragTransition={{ bounceStiffness: 260, bounceDamping: 12 }}
        whileDrag={{ scale: 1.1 }}
        whileTap={{ scale: 0.94 }}
        onTap={onTap}
        animate={{ scale: bumped ? 1.12 : 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 12 }}
        className="pointer-events-auto w-full h-full rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing touch-none"
        style={{
          background: `color-mix(in srgb, ${ring.color} 72%, transparent)`,
          border: '1.5px solid #11152a',
        }}
      >
        <span
          className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] pointer-events-none"
          style={{ transform: `translate(${Math.cos(rad(ring.angle)) * 26}px, ${Math.sin(rad(ring.angle)) * 26}px)` }}
        >
          {ring.label}
        </span>
      </motion.button>
    </motion.div>
  )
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
  const recording = stageIdx >= 2
  const expected = episode.length === 'deep' ? 110 : 65
  const pct = Math.min(96, Math.max(6, Math.round((elapsed / expected) * 100)))

  // The slow orbit all three circles share.
  const spin = useMotionValue(0)
  useAnimationFrame((_, delta) => {
    if (!reduce) spin.set(spin.get() + (ORBIT_DEG_PER_S * delta) / 1000)
  })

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

  // The well: grows with progress, pulses when something lands.
  const [gulp, setGulp] = useState(0)
  const wellSize = 30 + Math.round((pct / 100) * 34)

  const [flights, setFlights] = useState<Flight[]>([])
  const nextId = useRef(0)
  const launch = useCallback((ring: Ring) => {
    const id = nextId.current++
    const base = RINGS.find(r => r.key === ring)!.angle
    setFlights(prev => [...prev.slice(-5), { id, ring, text: pick(pool[ring]), angle: base + spin.get() }])
    window.setTimeout(() => setGulp(g => g + 1), 1500)
    window.setTimeout(() => setFlights(prev => prev.filter(f => f.id !== id)), 1700)
  }, [pool, spin])

  // Ambient: something drifts into the middle every couple of seconds.
  useEffect(() => {
    if (reduce) return
    const id = window.setInterval(() => launch(pick(RINGS).key), 2100)
    return () => window.clearInterval(id)
  }, [launch, reduce])

  const [bump, setBump] = useState<Ring | null>(null)
  const tapRing = (ring: Ring) => {
    haptic.light()
    launch(ring)
    setBump(ring)
    window.setTimeout(() => setBump(null), 220)
  }

  const [question, setQuestion] = useState<string | null>(null)
  const askedRef = useRef<string[]>([])
  const poke = () => {
    haptic.light()
    setGulp(g => g + 1)
    const fresh = QUESTIONS.filter(q => !askedRef.current.includes(q))
    const q = pick(fresh.length ? fresh : QUESTIONS)
    askedRef.current = [...askedRef.current.slice(-4), q]
    setQuestion(q)
  }

  // Who's "speaking" in the well while recording.
  const [speaker, setSpeaker] = useState<0 | 1>(0)
  useEffect(() => {
    if (!recording || reduce) return
    const id = window.setInterval(() => setSpeaker(s => (s === 0 ? 1 : 0)), 1400)
    return () => window.clearInterval(id)
  }, [recording, reduce])

  return (
    <div
      className="rounded-[16px] p-4 sm:p-5 space-y-3 select-none"
      style={{ background: '#f7efd8', border: '1.5px solid var(--ink)', color: '#11152a' }}
    >
      <div className="flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.12em]" style={{ color: '#343a63' }}>
        <span>Making your episode</span>
        <span className="tabular-nums">{elapsed}s</span>
      </div>

      <div className="relative w-full overflow-hidden rounded-[12px]" style={{ height: STAGE_H, background: '#fbf6e8' }}>
        {RINGS.map(r => (
          <OrbitCircle
            key={r.key}
            ring={r}
            spin={spin}
            spread={spread}
            bumped={bump === r.key}
            onTap={() => tapRing(r.key)}
          />
        ))}

        {/* Titles arcing into the well */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <AnimatePresence>
            {flights.map(f => {
              const ring = RINGS.find(r => r.key === f.ring)!
              const out = spread + 70
              const a = rad(f.angle)
              const swing = rad(f.angle + 55)
              const from = { x: Math.cos(a) * out, y: Math.sin(a) * out }
              const mid = { x: Math.cos(swing) * out * 0.55, y: Math.sin(swing) * out * 0.55 }
              return (
                <motion.span
                  key={f.id}
                  initial={{ x: from.x, y: from.y, opacity: 0, scale: 0.8 }}
                  animate={{
                    x: [from.x, mid.x, 0],
                    y: [from.y, mid.y, 0],
                    opacity: [0, 1, 0],
                    scale: [0.8, 1.05, 0.3],
                  }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 1.6, ease: 'easeInOut', times: [0, 0.45, 1] }}
                  className="absolute whitespace-nowrap max-w-[190px] truncate px-2.5 py-1 rounded-full text-[12px] font-bold"
                  style={{ background: ring.color, border: '1.5px solid #11152a' }}
                >
                  {f.text}
                </motion.span>
              )
            })}
          </AnimatePresence>
        </div>

        {/* The well */}
        <motion.button
          type="button"
          onClick={poke}
          aria-label="Ask me something while I wait"
          className="absolute rounded-full flex items-center justify-center"
          initial={false}
          animate={{ width: wellSize, height: wellSize }}
          transition={{ type: 'spring', stiffness: 80, damping: 12 }}
          style={{
            left: '50%',
            top: STAGE_H / 2,
            x: '-50%',
            y: '-50%',
            background: '#11152a',
            border: '2px solid #fbf6e8',
          }}
        >
          <AnimatePresence>
            {!reduce && gulp > 0 && (
              <motion.span
                key={gulp}
                initial={{ scale: 1, opacity: 0.7 }}
                animate={{ scale: 2.6, opacity: 0 }}
                transition={{ duration: 0.8 }}
                className="absolute inset-0 rounded-full pointer-events-none"
                style={{ border: '2px solid #11152a' }}
              />
            )}
          </AnimatePresence>
          {recording && (
            <span className="flex items-end gap-[3px] h-4" aria-hidden>
              {[0, 1, 2, 3].map(b => (
                <motion.span
                  key={b}
                  className="w-[3px] rounded-full"
                  style={{ background: speaker === 0 ? 'var(--peach)' : 'var(--mint)', height: 5 }}
                  animate={reduce ? undefined : { height: [4, 14 - b * 2, 6, 12, 4] }}
                  transition={{ duration: 0.7, repeat: Infinity, delay: b * 0.09 }}
                />
              ))}
            </span>
          )}
        </motion.button>

        {recording && (
          <div className="absolute top-2 left-0 right-0 flex justify-center gap-4 text-[12px] font-bold pointer-events-none">
            <span style={{ color: speaker === 0 ? '#11152a' : '#5b6085' }} className="px-2 rounded-full">
              <span className="inline-block w-2 h-2 rounded-full mr-1" style={{ background: 'var(--peach)', border: '1px solid #11152a' }} />Ana
            </span>
            <span style={{ color: speaker === 1 ? '#11152a' : '#5b6085' }} className="px-2 rounded-full">
              <span className="inline-block w-2 h-2 rounded-full mr-1" style={{ background: 'var(--mint)', border: '1px solid #11152a' }} />Cal
            </span>
          </div>
        )}

        <p className="absolute bottom-2 left-0 right-0 text-center text-[11px] font-medium pointer-events-none" style={{ color: '#343a63' }}>
          Fling a circle · tap one · tap the middle
        </p>
      </div>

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

      <AnimatePresence>
        {episode.title && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-1.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em]" style={{ color: '#343a63' }}>Coming up</p>
            <h3 className="font-display text-[19px] font-bold leading-snug">{episode.title}</h3>
            {episode.outside_lens && (
              <p className="text-[13px] leading-relaxed" style={{ color: '#343a63' }}>
                <span className="font-bold" style={{ color: '#11152a' }}>From another field: </span>
                {episode.outside_lens}
              </p>
            )}
            {episode.threads.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {episode.threads.map((t, i) => (
                  <span key={`${t}-${i}`} className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-white/70 border border-[#11152a]/20">
                    {t}
                  </span>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="space-y-1.5">
        <div className="grid grid-cols-4 gap-1.5">
          {STAGES.map((s, i) => (
            <div key={s.key} className="space-y-1">
              <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(17,21,42,0.12)' }}>
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: '#11152a' }}
                  initial={false}
                  animate={{ width: i < stageIdx ? '100%' : i === stageIdx ? '55%' : '0%' }}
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
          {STAGE_LINE[episode.stage ?? 'gathering'] ?? STAGE_LINE.gathering} About {episode.length === 'deep' ? 'two minutes' : 'a minute'} in all. Safe to lock your phone; it'll be here when you're back.
        </p>
      </div>
    </div>
  )
}
