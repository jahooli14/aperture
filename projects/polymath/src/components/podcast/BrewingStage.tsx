/**
 * BrewingStage — a handcrafted Risograph radio-studio animation while an
 * episode is being made. Three warm, tactile acts:
 *   1. Desk & Script (gathering / writing): index cards from your world fan
 *      out while a fountain nib sketches alternating script lines.
 *   2. In the Booth (recording): glowing ON AIR lamp, two vintage studio mics
 *      with alternating analog VU needles and live voice bars, and turning
 *      cassette tape spools winding from left to right.
 *   3. To Tape (uploading): MASTERED badge as the reels settle to 100%.
 *
 * Progress glides smoothly and monotonically inside each act so the wait
 * feels gradual and honest, never stuck or jumpy. Respects reduced motion.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Pause, Play, RefreshCw } from 'lucide-react'
import { formatDuration, type VennEpisode } from '../../lib/vennPodcast'
import { useProjectStore } from '../../stores/useProjectStore'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { usePodcastPlayerStore } from '../../stores/usePodcastPlayerStore'

type ActKey = 'desk' | 'booth' | 'tape'

const ACTS: { key: ActKey; label: string }[] = [
  { key: 'desk', label: 'Desk & script' },
  { key: 'booth', label: 'In the booth' },
  { key: 'tape', label: 'To tape' },
]

function actForStage(stage: string | null | undefined): ActKey {
  if (stage === 'recording' || stage === 'streaming') return 'booth'
  if (stage === 'uploading') return 'tape'
  return 'desk'
}

/** Smoothly eased monotonic progress target based on server stage + time in stage. */
function targetProgress(stage: string | null | undefined, stageElapsedS: number, isDeep: boolean): number {
  const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 2.2)
  if (stage === 'uploading') {
    return 93 + 6 * easeOut(stageElapsedS / 4)
  }
  if (stage === 'streaming') {
    const streamExpected = isDeep ? 42 : 24
    return 75 + 17 * easeOut(stageElapsedS / streamExpected)
  }
  if (stage === 'recording') {
    const recExpected = isDeep ? 60 : 36
    return 44 + 49 * easeOut(stageElapsedS / recExpected)
  }
  if (stage === 'writing') {
    const writeExpected = isDeep ? 26 : 18
    return 14 + 30 * easeOut(stageElapsedS / writeExpected)
  }
  // gathering (usually quick, ~2-5s)
  return 4 + 10 * easeOut(stageElapsedS / 6)
}

function DeskScriptScene({ cards, hasProjects, reduced }: { cards: string[]; hasProjects: boolean; reduced: boolean }) {
  const lines = [
    { who: 'A', w: 72, y: 26 },
    { who: 'B', w: 54, y: 40 },
    { who: 'A', w: 84, y: 54 },
    { who: 'B', w: 66, y: 68 },
    { who: 'A', w: 48, y: 82 },
  ]
  const [activeLine, setActiveLine] = useState(0)

  useEffect(() => {
    if (reduced) return
    const id = window.setInterval(() => {
      setActiveLine(prev => (prev + 1) % lines.length)
    }, 1150)
    return () => window.clearInterval(id)
  }, [reduced, lines.length])

  const penY = lines[activeLine].y

  return (
    <div className="relative h-[164px] w-full flex items-center justify-center gap-2.5 sm:gap-4 px-2.5 overflow-hidden">
      {/* Left: fanned studio index cards from the user's world */}
      <div className="relative flex-1 min-w-0 max-w-[132px] h-[120px]">
        {[
          { label: cards[0] ?? (hasProjects ? 'Your live projects' : 'Your notes & favourites'), bg: 'var(--peach)', rot: -6, y: 10 },
          { label: cards[1] ?? 'Recent notes', bg: 'var(--mint)', rot: 2.5, y: 34 },
          { label: cards[2] ?? '4–5★ taste', bg: 'var(--lilac)', rot: -2.5, y: 60 },
        ].map((c, idx) => (
          <motion.div
            key={idx}
            initial={reduced ? false : { opacity: 0, y: c.y + 10, rotate: c.rot - 4 }}
            animate={
              reduced
                ? { opacity: 1, y: c.y, rotate: c.rot }
                : {
                    opacity: 1,
                    y: [c.y, c.y - 2.5, c.y],
                    rotate: [c.rot, c.rot + (idx % 2 === 0 ? 1.2 : -1.2), c.rot],
                  }
            }
            transition={{
              opacity: { duration: 0.35, delay: idx * 0.1 },
              y: { duration: 3.4 + idx * 0.5, repeat: Infinity, ease: 'easeInOut' },
              rotate: { duration: 3.8 + idx * 0.5, repeat: Infinity, ease: 'easeInOut' },
            }}
            className="on-pastel absolute left-0 right-0 rounded-[9px] px-2 py-1.5"
            style={{
              background: c.bg,
              border: '1.5px solid var(--ink)',
              boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.22)',
            }}
          >
            <div
              className="font-mono text-[11px] uppercase tracking-[0.1em] opacity-70 leading-none"
              style={{ color: 'var(--ink)' }}
            >
              {idx === 0 ? (hasProjects ? 'Project' : 'Notes') : idx === 1 ? 'Note' : 'Taste'}
            </div>
            <div className="text-[11px] font-semibold truncate" style={{ color: 'var(--ink)' }}>
              {c.label}
            </div>
          </motion.div>
        ))}
      </div>

      {/* Right: script pad with alternating dialogue bars + gliding pen */}
      <div
        className="relative flex-[1.2] min-w-0 max-w-[166px] h-[118px] rounded-[11px] overflow-hidden"
        style={{
          background: 'var(--raised)',
          border: '1.5px solid var(--edge-bold)',
          boxShadow: 'var(--shadow-offset)',
        }}
      >
        <div
          className="px-2.5 py-1.5 flex items-center justify-between gap-1 border-b"
          style={{ borderColor: 'var(--edge)' }}
        >
          <span
            className="font-mono text-[11px] uppercase tracking-[0.1em] truncate"
            style={{ color: 'var(--mut)' }}
          >
            Script
          </span>
          <span className="flex gap-1 flex-shrink-0">
            <span
              className="w-2 h-2 rounded-full"
              style={{ background: 'var(--peach)', border: '1px solid var(--edge-bold)' }}
            />
            <span
              className="w-2 h-2 rounded-full"
              style={{ background: 'var(--mint)', border: '1px solid var(--edge-bold)' }}
            />
          </span>
        </div>

        <svg viewBox="0 0 166 96" className="w-full h-[92px]" fill="none">
          {/* Subtle notebook rules */}
          {[26, 40, 54, 68, 82].map(y => (
            <line
              key={y}
              x1="12"
              y1={y + 4}
              x2="154"
              y2={y + 4}
              stroke="currentColor"
              strokeOpacity="0.12"
              strokeWidth="1"
              style={{ color: 'var(--txt)' }}
            />
          ))}

          {lines.map((l, idx) => {
            const isPast = idx < activeLine
            const isCurrent = idx === activeLine
            const color = l.who === 'A' ? 'var(--peach)' : 'var(--mint)'
            return (
              <g key={idx}>
                <text
                  x="13"
                  y={l.y + 2}
                  fill="currentColor"
                  fillOpacity={isPast || isCurrent ? 0.85 : 0.35}
                  fontSize="7.5"
                  fontFamily="ui-monospace, monospace"
                  fontWeight="700"
                  style={{ color: 'var(--txt)' }}
                >
                  {l.who === 'A' ? 'V1' : 'V2'}
                </text>
                <motion.rect
                  x="36"
                  y={l.y - 4}
                  height="5.5"
                  rx="2.75"
                  fill={color}
                  fillOpacity={isPast || isCurrent ? 0.95 : 0.25}
                  initial={false}
                  animate={{
                    width: reduced ? l.w : isPast ? l.w : isCurrent ? l.w : 14,
                  }}
                  transition={{ duration: 0.75, ease: 'easeOut' }}
                />
              </g>
            )
          })}

          {/* Tilted studio fountain pen nib gliding along the active line */}
          {!reduced && (
            <motion.g
              animate={{
                x: 36 + lines[activeLine].w + 4,
                y: penY - 8,
              }}
              transition={{ duration: 0.65, ease: 'easeInOut' }}
            >
              <path
                d="M0 10 L10 -6 L14 -3 L4 12 Z"
                fill="currentColor"
                style={{ color: 'var(--txt)' }}
              />
              <path d="M0 10 L-2 13 L3 12 Z" fill="var(--peach)" />
            </motion.g>
          )}
        </svg>
      </div>
    </div>
  )
}

function BoothRecordingScene({
  progress,
  mastered,
  reduced,
}: {
  progress: number
  mastered: boolean
  reduced: boolean
}) {
  const [speaker, setSpeaker] = useState<'A' | 'B'>('A')

  useEffect(() => {
    if (reduced || mastered) return
    const id = window.setInterval(() => {
      setSpeaker(s => (s === 'A' ? 'B' : 'A'))
    }, 2400)
    return () => window.clearInterval(id)
  }, [reduced, mastered])

  // Tape winds from left reel to right reel with progress (0.4 -> 1.0)
  const ratio = Math.min(1, Math.max(0, (progress - 40) / 60))
  const leftTapeR = 13 - ratio * 4.5
  const rightTapeR = 8.5 + ratio * 4.5

  return (
    <div className="relative h-[164px] w-full flex flex-col items-center justify-between py-2 px-2.5">
      {/* Top strip: ON AIR / MASTERED lamp */}
      <div className="flex items-center justify-center">
        {mastered ? (
          <span
            className="on-pastel inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full font-mono text-[11px] font-bold uppercase tracking-[0.12em]"
            style={{ background: 'var(--mint)', color: 'var(--ink)', border: '1.5px solid var(--ink)' }}
          >
            ✓ Mastered to tape
          </span>
        ) : (
          <span
            className="inline-flex items-center gap-2 px-3 py-0.5 rounded-full font-mono text-[11px] font-bold uppercase tracking-[0.12em]"
            style={{ background: 'var(--txt)', color: 'var(--brand-bg)' }}
          >
            <motion.span
              className="w-2 h-2 rounded-full"
              style={{ background: 'rgb(var(--color-error-rgb))' }}
              animate={reduced ? undefined : { opacity: [1, 0.3, 1], scale: [1, 1.15, 1] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
            />
            On Air · Booth
          </span>
        )}
      </div>

      {/* Middle: Dual studio mics with alternating VU bars */}
      <div className="flex items-center justify-center gap-2.5 sm:gap-5 w-full max-w-[320px]">
        {(['A', 'B'] as const).map(who => {
          const active = !mastered && speaker === who
          const name = who === 'A' ? 'Voice 1' : 'Voice 2'
          const accent = who === 'A' ? 'var(--peach)' : 'var(--mint)'
          const barHeights = who === 'A' ? [10, 18, 13, 20, 11] : [12, 16, 20, 11, 15]
          return (
            <div
              key={who}
              className="flex-1 min-w-0 rounded-[11px] px-2.5 sm:px-3 py-2 flex items-center gap-2 transition-colors duration-300"
              style={{
                background: active ? 'var(--raised)' : 'var(--raised-2)',
                border: `1.5px solid ${active ? 'var(--edge-bold)' : 'var(--edge)'}`,
                boxShadow: active ? 'var(--shadow-offset)' : 'none',
              }}
            >
              {/* Classic condenser mic glyph */}
              <svg
                width="20"
                height="28"
                viewBox="0 0 20 28"
                fill="none"
                className="flex-shrink-0"
                style={{ color: 'var(--txt)' }}
              >
                <rect
                  x="5"
                  y="2"
                  width="10"
                  height="14"
                  rx="5"
                  fill={active ? accent : 'var(--raised-2)'}
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <line x1="7.5" y1="6.5" x2="12.5" y2="6.5" stroke="currentColor" strokeWidth="1" strokeOpacity="0.45" />
                <line x1="7.5" y1="9.5" x2="12.5" y2="9.5" stroke="currentColor" strokeWidth="1" strokeOpacity="0.45" />
                <path d="M3 12 C3 16.5, 17 16.5, 17 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <line x1="10" y1="16.5" x2="10" y2="23" stroke="currentColor" strokeWidth="1.5" />
                <line x1="6" y1="23" x2="14" y2="23" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>

              <div className="min-w-0 flex-1">
                <div
                  className="font-mono text-[11px] font-bold uppercase tracking-[0.08em]"
                  style={{ color: 'var(--txt)' }}
                >
                  {name}
                </div>
                <div className="flex items-end gap-[2.5px] h-[20px] mt-0.5">
                  {barHeights.map((h, i) => (
                    <motion.span
                      key={i}
                      className="w-[3.5px] rounded-full"
                      style={{ background: active ? 'var(--txt)' : 'var(--edge-bold)' }}
                      animate={
                        active && !reduced
                          ? { height: [5, h, 7, Math.max(6, h - 5), 5] }
                          : { height: mastered ? 6 : 4 }
                      }
                      transition={{
                        duration: 0.75 + i * 0.11,
                        repeat: active && !reduced ? Infinity : 0,
                        ease: 'easeInOut',
                      }}
                    />
                  ))}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Bottom: Miniature cassette tape reels winding smoothly */}
      <div
        className="w-full max-w-[210px] h-[38px] rounded-[9px] px-4 flex items-center justify-between"
        style={{
          background: 'var(--raised)',
          border: '1.5px solid var(--edge-bold)',
          boxShadow: 'var(--shadow-offset)',
        }}
      >
        <svg viewBox="0 0 176 32" className="w-full h-7" fill="none" style={{ color: 'var(--txt)' }}>
          {/* Tape ribbon connecting left and right spools */}
          <line x1="28" y1="16" x2="148" y2="16" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.25" />

          {/* Left spool */}
          <circle cx="28" cy="16" r={leftTapeR} fill="currentColor" fillOpacity="0.16" />
          <motion.g
            style={{ originX: '28px', originY: '16px' }}
            animate={reduced || mastered ? undefined : { rotate: 360 }}
            transition={{ duration: 4.5, repeat: Infinity, ease: 'linear' }}
          >
            <circle cx="28" cy="16" r="6.5" fill="var(--raised)" stroke="currentColor" strokeWidth="1.4" />
            <line x1="28" y1="10.5" x2="28" y2="21.5" stroke="currentColor" strokeWidth="1.2" />
            <line x1="22.5" y1="16" x2="33.5" y2="16" stroke="currentColor" strokeWidth="1.2" />
          </motion.g>

          {/* Center cassette window label */}
          <rect
            x="64"
            y="9"
            width="48"
            height="14"
            rx="3"
            fill="var(--raised-2)"
            stroke="currentColor"
            strokeWidth="1"
            strokeOpacity="0.35"
          />
          <text
            x="88"
            y="18.5"
            textAnchor="middle"
            fill="currentColor"
            fontSize="7.5"
            fontFamily="ui-monospace, monospace"
            fontWeight="700"
          >
            SIDE A
          </text>

          {/* Right spool */}
          <circle cx="148" cy="16" r={rightTapeR} fill="currentColor" fillOpacity="0.16" />
          <motion.g
            style={{ originX: '148px', originY: '16px' }}
            animate={reduced || mastered ? undefined : { rotate: 360 }}
            transition={{ duration: 4.5, repeat: Infinity, ease: 'linear' }}
          >
            <circle cx="148" cy="16" r="6.5" fill="var(--raised)" stroke="currentColor" strokeWidth="1.4" />
            <line x1="148" y1="10.5" x2="148" y2="21.5" stroke="currentColor" strokeWidth="1.2" />
            <line x1="142.5" y1="16" x2="153.5" y2="16" stroke="currentColor" strokeWidth="1.2" />
          </motion.g>
        </svg>
      </div>
    </div>
  )
}

export function BrewingStage({
  episode,
  onRefresh,
}: {
  episode: VennEpisode
  onRefresh?: () => void
}) {
  const reduced = Boolean(useReducedMotion())
  const projects = useProjectStore(s => s.allProjects)
  const memories = useMemoryStore(s => s.memories)

  const isDeep = episode.length === 'deep'
  const act = actForStage(episode.stage)
  const actIndex = ACTS.findIndex(a => a.key === act)
  const slowThresholdS = isDeep ? 160 : 90

  // Track elapsed time in the current server stage for smooth gradual easing
  const stageEnteredAtRef = useRef<number>(Date.now())
  const lastStageRef = useRef<string | null | undefined>(episode.stage)
  const startTimeMs = useRef<number>(
    (() => {
      const parsed = Date.parse(episode.created_at)
      if (Number.isFinite(parsed) && parsed <= Date.now() && Date.now() - parsed < 10 * 60_000) {
        return parsed
      }
      return Date.now()
    })(),
  )

  const [displayPct, setDisplayPct] = useState(6)
  const [elapsedS, setElapsedS] = useState(() =>
    Math.max(0, Math.floor((Date.now() - startTimeMs.current) / 1000)),
  )
  const [beatIdx, setBeatIdx] = useState(0)

  useEffect(() => {
    if (episode.stage !== lastStageRef.current) {
      lastStageRef.current = episode.stage
      stageEnteredAtRef.current = Date.now()
      setBeatIdx(0)
    }
  }, [episode.stage])

  // Stop the 250ms progress interval once displayPct >= 99.
  useEffect(() => {
    if (displayPct >= 99) return
    const id = window.setInterval(() => {
      const stageElapsedS = (Date.now() - stageEnteredAtRef.current) / 1000
      const target = targetProgress(episode.stage, stageElapsedS, isDeep)
      setDisplayPct(prev => {
        const next = Math.max(prev, Math.min(99, prev + (target - prev) * 0.25))
        if (next >= 99) {
          window.clearInterval(id)
          return 99
        }
        return next
      })
    }, 250)
    return () => window.clearInterval(id)
  }, [episode.stage, isDeep, displayPct >= 99])

  // 1-second elapsed timer
  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedS(Math.max(0, Math.floor((Date.now() - startTimeMs.current) / 1000)))
    }, 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    const id = window.setInterval(() => {
      setBeatIdx(i => i + 1)
    }, 4500)
    return () => window.clearInterval(id)
  }, [])

  const hasProjects = projects.length > 0

  const sampleCards = useMemo(() => {
    const pTitle =
      projects.length === 0
        ? 'Your notes & favourites'
        : projects.find(p => p.status === 'active')?.title ?? 'Your live projects'
    const mTitle = memories.find(m => m.title?.trim())?.title ?? 'Recent voice notes'
    return [pTitle, mTitle, '4–5★ taste & reading']
  }, [projects, memories])

  const beatsByAct: Record<ActKey, string[]> = useMemo(
    () => ({
      desk: [
        `Rifling through ${sampleCards[0]} and your older notes…`,
        hasProjects
          ? 'Looking for where your projects and taste quietly collide…'
          : 'Looking for where your notes and favourites quietly collide…',
        'Pushing back on the first angle…',
        'Pulling a fresh lens from outside your world…',
        'Sharpening the opening hook…',
      ],
      booth: [
        'Firing up the mics…',
        'Checking levels on both channels…',
        'Recording the opening hook…',
        'Debating the outside lens…',
        'Nailing the closing experiment…',
        'Stitching the takes together…',
      ],
      tape: [
        'Pressing the master to tape…',
        'Almost ready to play…',
      ],
    }),
    [sampleCards, hasProjects],
  )

  const caption = beatsByAct[act][beatIdx % beatsByAct[act].length]
  const roundedPct = Math.round(displayPct)
  const takingLong = elapsedS >= slowThresholdS

  return (
    <div
      className="rounded-[16px] p-4 sm:p-5 space-y-4 overflow-hidden"
      style={{
        background: 'var(--raised)',
        border: '1.5px solid var(--edge-bold)',
        boxShadow: 'var(--shadow-offset)',
      }}
    >
      {/* 3 balanced studio steps + elapsed timer & pct */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          {ACTS.map((a, idx) => {
            const done = idx < actIndex
            const current = idx === actIndex
            return (
              <span
                key={a.key}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-mono text-[11px] uppercase tracking-[0.08em]"
                style={{
                  background: current
                    ? 'var(--txt)'
                    : done
                      ? 'var(--raised-2)'
                      : 'transparent',
                  color: current ? 'var(--brand-bg)' : 'var(--mut)',
                  border: current
                    ? '1px solid var(--txt)'
                    : '1px solid var(--edge-bold)',
                }}
              >
                {done ? '✓' : idx + 1}. {a.label}
              </span>
            )
          })}
        </div>
        <div
          className="flex items-center gap-2 font-mono text-[11px] font-semibold tabular-nums flex-shrink-0 pt-0.5"
          style={{ color: 'var(--mut)' }}
        >
          <span>{formatDuration(elapsedS)}</span>
          <span>·</span>
          <span>{roundedPct}%</span>
        </div>
      </div>

      {/* Handcrafted studio scene */}
      <div
        className="rounded-[13px] overflow-hidden"
        style={{
          background: 'var(--raised-2)',
          border: '1px solid var(--edge)',
        }}
      >
        <AnimatePresence mode="wait">
          {act === 'desk' ? (
            <motion.div
              key="desk"
              initial={reduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.35 }}
            >
              <DeskScriptScene cards={sampleCards} hasProjects={hasProjects} reduced={reduced} />
            </motion.div>
          ) : (
            <motion.div
              key="booth"
              initial={reduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.35 }}
            >
              <BoothRecordingScene progress={displayPct} mastered={act === 'tape'} reduced={reduced} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Reveal episode title, summary, threads, outside lens & fast-start preview play as soon as ready */}
      {episode.title && (
        <motion.div
          initial={reduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-2 pt-0.5"
        >
          <h3 className="font-display text-[19px] font-bold leading-snug" style={{ color: 'var(--txt)' }}>
            {episode.title}
          </h3>
          {episode.summary && (
            <p className="text-[13.5px] leading-snug line-clamp-2" style={{ color: 'var(--brand-text-secondary)' }}>
              {episode.summary}
            </p>
          )}
          {episode.preview_url && (
            <PreviewPlayButton episode={episode} />
          )}
          {episode.threads.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {episode.threads.map((t, i) => (
                <span
                  key={`${t}-${i}`}
                  className="px-2 py-0.5 rounded-full text-[11px] font-medium"
                  style={{
                    background: 'var(--raised-2)',
                    border: '1px solid var(--edge)',
                    color: 'var(--txt)',
                  }}
                >
                  {t}
                </span>
              ))}
            </div>
          )}
          {episode.outside_lens && (
            <p className="text-[12.5px] leading-snug" style={{ color: 'var(--mut)' }}>
              <strong style={{ color: 'var(--txt)' }}>Outside lens:</strong> {episode.outside_lens}
            </p>
          )}
        </motion.div>
      )}

      {/* Gradual progress track + rotating cozy studio caption */}
      <div className="space-y-2">
        <div
          role="progressbar"
          aria-label="Episode generation progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={roundedPct}
          className="h-2 w-full rounded-full overflow-hidden"
          style={{ background: 'var(--edge)' }}
        >
          <div
            className="h-full rounded-full transition-[width] duration-300 ease-out"
            style={{ width: `${Math.max(4, Math.min(99, displayPct))}%`, background: 'var(--txt)' }}
          />
        </div>
        <div
          aria-live="polite"
          className="flex items-center justify-between gap-2 text-[13px]"
          style={{ color: 'var(--txt)' }}
        >
          <AnimatePresence mode="wait">
            <motion.span
              key={caption}
              initial={reduced ? false : { opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -3 }}
              transition={{ duration: 0.25 }}
              className="font-medium leading-snug"
            >
              {caption}
            </motion.span>
          </AnimatePresence>
        </div>
        <p className="text-[12px]" style={{ color: 'var(--mut)' }}>
          Usually ~{isDeep ? '2 minutes' : '1 minute'} ·{' '}
          <strong style={{ color: 'var(--txt)' }}>Safe to lock your phone or wander off</strong> — it’ll be waiting right here.
        </p>

        {takingLong && onRefresh && (
          <div className="pt-1">
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-full text-[12px] font-semibold transition-colors hover:bg-[var(--raised-2)]"
              style={{
                background: 'var(--raised-2)',
                border: '1.5px solid var(--edge-bold)',
                color: 'var(--txt)',
              }}
            >
              <RefreshCw size={13} aria-hidden />
              Taking longer than usual — Check status
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function PreviewPlayButton({ episode }: { episode: VennEpisode }) {
  const activeEpisode = usePodcastPlayerStore(s => s.episode)
  const isPlaying = usePodcastPlayerStore(s => s.isPlaying)
  const toggleEpisode = usePodcastPlayerStore(s => s.toggleEpisode)
  const playingPreview = activeEpisode?.id === episode.id && isPlaying

  return (
    <button
      type="button"
      onClick={() => {
        if (!episode.preview_url) return
        toggleEpisode({
          ...episode,
          url: episode.preview_url,
          seconds: episode.preview_seconds ?? 22,
        })
      }}
      className="on-pastel w-full min-h-[46px] px-4 rounded-full text-[14px] font-bold flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
      style={{
        background: 'var(--peach)',
        color: 'var(--ink)',
        border: '1.5px solid var(--ink)',
        boxShadow: 'var(--shadow-offset)',
      }}
    >
      {playingPreview ? (
        <>
          <Pause size={16} fill="currentColor" />
          <span>Playing opening · finishing tape…</span>
        </>
      ) : (
        <>
          <Play size={16} fill="currentColor" className="ml-0.5" />
          <span>Start listening now (finishing tape…)</span>
        </>
      )}
    </button>
  )
}
