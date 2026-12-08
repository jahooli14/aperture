/**
 * BrewingStage — a handcrafted Risograph radio-studio animation while an
 * episode is being made. Three warm, tactile acts:
 *   1. Desk & Script (gathering / writing): index cards from your world fan
 *      out while a fountain nib sketches Ana & Cal's alternating lines.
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
import type { VennEpisode } from '../../lib/vennPodcast'
import { useProjectStore } from '../../stores/useProjectStore'
import { useMemoryStore } from '../../stores/useMemoryStore'

type ActKey = 'desk' | 'booth' | 'tape'

const ACTS: { key: ActKey; label: string }[] = [
  { key: 'desk', label: 'Desk & script' },
  { key: 'booth', label: 'In the booth' },
  { key: 'tape', label: 'To tape' },
]

function actForStage(stage: string | null | undefined): ActKey {
  if (stage === 'recording') return 'booth'
  if (stage === 'uploading') return 'tape'
  return 'desk'
}

/** Smoothly eased monotonic progress target based on server stage + time in stage. */
function targetProgress(stage: string | null | undefined, stageElapsedS: number, isDeep: boolean): number {
  const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 2.2)
  if (stage === 'uploading') {
    return 93 + 6 * easeOut(stageElapsedS / 4)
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

function DeskScriptScene({ cards, reduced }: { cards: string[]; reduced: boolean }) {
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
    <div className="relative h-[164px] w-full flex items-center justify-center gap-4 px-2 overflow-hidden">
      {/* Left: fanned studio index cards from the user's world */}
      <div className="relative w-[132px] h-[120px] flex-shrink-0">
        {[
          { label: cards[0] ?? 'Your projects', bg: 'var(--peach, #f8d8c4)', rot: -8, y: 10 },
          { label: cards[1] ?? 'Recent notes', bg: 'var(--mint, #cdebe0)', rot: 3, y: 34 },
          { label: cards[2] ?? '4–5★ taste', bg: 'var(--lilac, #e2d8f8)', rot: -3, y: 60 },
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
            className="absolute left-0 right-0 rounded-[9px] px-2.5 py-1.5 shadow-sm"
            style={{
              background: c.bg,
              border: '1.5px solid #11152a',
              boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.22)',
            }}
          >
            <div className="font-mono text-[8px] uppercase tracking-[0.12em] text-[#11152a]/60">
              {idx === 0 ? 'Project' : idx === 1 ? 'Note' : 'Taste'}
            </div>
            <div className="text-[11px] font-semibold text-[#11152a] truncate">
              {c.label}
            </div>
          </motion.div>
        ))}
      </div>

      {/* Right: script pad with alternating Ana & Cal dialogue bars + gliding pen */}
      <div
        className="relative w-[166px] h-[118px] rounded-[11px] flex-shrink-0 overflow-hidden"
        style={{
          background: '#fdfaf3',
          border: '1.5px solid #11152a',
          boxShadow: '2.5px 2.5px 0 rgba(17, 21, 42, 0.24)',
        }}
      >
        <div className="px-2.5 py-1.5 border-b border-[#11152a]/12 flex items-center justify-between">
          <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-[#343a63]">
            Script · Ana &amp; Cal
          </span>
          <span className="flex gap-1">
            <span className="w-2 h-2 rounded-full bg-[#e88a68] border border-[#11152a]/40" />
            <span className="w-2 h-2 rounded-full bg-[#4da88c] border border-[#11152a]/40" />
          </span>
        </div>

        <svg viewBox="0 0 166 96" className="w-full h-[92px]" fill="none">
          {/* Subtle notebook rules */}
          {[26, 40, 54, 68, 82].map(y => (
            <line key={y} x1="12" y1={y + 4} x2="154" y2={y + 4} stroke="#11152a" strokeOpacity="0.08" strokeWidth="1" />
          ))}

          {lines.map((l, idx) => {
            const isPast = idx < activeLine
            const isCurrent = idx === activeLine
            const color = l.who === 'A' ? '#d96b43' : '#2d7a64'
            return (
              <g key={idx}>
                <text
                  x="13"
                  y={l.y + 2}
                  fill="#11152a"
                  fillOpacity={isPast || isCurrent ? 0.72 : 0.25}
                  fontSize="7.5"
                  fontFamily="ui-monospace, monospace"
                  fontWeight="700"
                >
                  {l.who === 'A' ? 'ANA' : 'CAL'}
                </text>
                <motion.rect
                  x="36"
                  y={l.y - 4}
                  height="5.5"
                  rx="2.75"
                  fill={color}
                  fillOpacity={isPast || isCurrent ? 0.85 : 0.16}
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
                fill="#11152a"
                stroke="#fdfaf3"
                strokeWidth="0.8"
              />
              <path d="M0 10 L-2 13 L3 12 Z" fill="#d96b43" />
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
    <div className="relative h-[164px] w-full flex flex-col items-center justify-between py-2 px-2">
      {/* Top strip: ON AIR / MASTERED lamp */}
      <div className="flex items-center justify-center">
        {mastered ? (
          <span
            className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full font-mono text-[10px] font-bold uppercase tracking-[0.14em]"
            style={{ background: '#cdebe0', color: '#11152a', border: '1.5px solid #11152a' }}
          >
            ✓ Mastered to tape
          </span>
        ) : (
          <span
            className="inline-flex items-center gap-2 px-3 py-0.5 rounded-full font-mono text-[10px] font-bold uppercase tracking-[0.14em]"
            style={{ background: '#11152a', color: '#fdfaf3' }}
          >
            <motion.span
              className="w-2 h-2 rounded-full bg-[#ff5c4d]"
              animate={reduced ? undefined : { opacity: [1, 0.3, 1], scale: [1, 1.15, 1] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
            />
            On Air · Booth
          </span>
        )}
      </div>

      {/* Middle: Dual studio mics with alternating VU bars */}
      <div className="flex items-center justify-center gap-5 w-full max-w-[320px]">
        {(['A', 'B'] as const).map(who => {
          const active = !mastered && speaker === who
          const name = who === 'A' ? 'Ana' : 'Cal'
          const accent = who === 'A' ? '#e88a68' : '#4da88c'
          const barHeights = who === 'A' ? [10, 18, 13, 20, 11] : [12, 16, 20, 11, 15]
          return (
            <div
              key={who}
              className="flex-1 rounded-[11px] px-3 py-2 flex items-center gap-2.5 transition-colors duration-300"
              style={{
                background: active ? '#fdfaf3' : 'rgba(253, 250, 243, 0.55)',
                border: `1.5px solid ${active ? '#11152a' : 'rgba(17, 21, 42, 0.25)'}`,
                boxShadow: active ? '2px 2px 0 rgba(17, 21, 42, 0.24)' : 'none',
              }}
            >
              {/* Classic condenser mic glyph */}
              <svg width="20" height="28" viewBox="0 0 20 28" fill="none" className="flex-shrink-0">
                <rect
                  x="5"
                  y="2"
                  width="10"
                  height="14"
                  rx="5"
                  fill={active ? accent : '#e6decb'}
                  stroke="#11152a"
                  strokeWidth="1.5"
                />
                <line x1="7.5" y1="6.5" x2="12.5" y2="6.5" stroke="#11152a" strokeWidth="1" strokeOpacity="0.45" />
                <line x1="7.5" y1="9.5" x2="12.5" y2="9.5" stroke="#11152a" strokeWidth="1" strokeOpacity="0.45" />
                <path d="M3 12 C3 16.5, 17 16.5, 17 12" stroke="#11152a" strokeWidth="1.5" strokeLinecap="round" />
                <line x1="10" y1="16.5" x2="10" y2="23" stroke="#11152a" strokeWidth="1.5" />
                <line x1="6" y1="23" x2="14" y2="23" stroke="#11152a" strokeWidth="1.5" strokeLinecap="round" />
              </svg>

              <div className="min-w-0 flex-1">
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#11152a]">
                  {name}
                </div>
                <div className="flex items-end gap-[2.5px] h-[20px] mt-0.5">
                  {barHeights.map((h, i) => (
                    <motion.span
                      key={i}
                      className="w-[3.5px] rounded-full"
                      style={{ background: active ? '#11152a' : 'rgba(17, 21, 42, 0.22)' }}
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
        className="w-[210px] h-[38px] rounded-[9px] px-4 flex items-center justify-between"
        style={{
          background: '#fdfaf3',
          border: '1.5px solid #11152a',
          boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.18)',
        }}
      >
        <svg viewBox="0 0 176 32" className="w-full h-7" fill="none">
          {/* Tape ribbon connecting left and right spools */}
          <line x1="28" y1="16" x2="148" y2="16" stroke="#11152a" strokeWidth="1.2" strokeOpacity="0.25" />

          {/* Left spool */}
          <circle cx="28" cy="16" r={leftTapeR} fill="#11152a" fillOpacity="0.16" />
          <motion.g
            style={{ originX: '28px', originY: '16px' }}
            animate={reduced || mastered ? undefined : { rotate: 360 }}
            transition={{ duration: 4.5, repeat: Infinity, ease: 'linear' }}
          >
            <circle cx="28" cy="16" r="6.5" fill="#fdfaf3" stroke="#11152a" strokeWidth="1.4" />
            <line x1="28" y1="10.5" x2="28" y2="21.5" stroke="#11152a" strokeWidth="1.2" />
            <line x1="22.5" y1="16" x2="33.5" y2="16" stroke="#11152a" strokeWidth="1.2" />
          </motion.g>

          {/* Center cassette window label */}
          <rect x="64" y="9" width="48" height="14" rx="3" fill="#f7efd8" stroke="#11152a" strokeWidth="1" strokeOpacity="0.35" />
          <text x="88" y="18.5" textAnchor="middle" fill="#11152a" fontSize="7.5" fontFamily="ui-monospace, monospace" fontWeight="700">
            SIDE A
          </text>

          {/* Right spool */}
          <circle cx="148" cy="16" r={rightTapeR} fill="#11152a" fillOpacity="0.16" />
          <motion.g
            style={{ originX: '148px', originY: '16px' }}
            animate={reduced || mastered ? undefined : { rotate: 360 }}
            transition={{ duration: 4.5, repeat: Infinity, ease: 'linear' }}
          >
            <circle cx="148" cy="16" r="6.5" fill="#fdfaf3" stroke="#11152a" strokeWidth="1.4" />
            <line x1="148" y1="10.5" x2="148" y2="21.5" stroke="#11152a" strokeWidth="1.2" />
            <line x1="142.5" y1="16" x2="153.5" y2="16" stroke="#11152a" strokeWidth="1.2" />
          </motion.g>
        </svg>
      </div>
    </div>
  )
}

export function BrewingStage({ episode }: { episode: VennEpisode }) {
  const reduced = Boolean(useReducedMotion())
  const projects = useProjectStore(s => s.allProjects)
  const memories = useMemoryStore(s => s.memories)

  const isDeep = episode.length === 'deep'
  const act = actForStage(episode.stage)
  const actIndex = ACTS.findIndex(a => a.key === act)

  // Track elapsed time in the current server stage for smooth gradual easing
  const stageEnteredAtRef = useRef<number>(Date.now())
  const lastStageRef = useRef<string | null | undefined>(episode.stage)
  const [displayPct, setDisplayPct] = useState(6)
  const [beatIdx, setBeatIdx] = useState(0)

  useEffect(() => {
    if (episode.stage !== lastStageRef.current) {
      lastStageRef.current = episode.stage
      stageEnteredAtRef.current = Date.now()
      setBeatIdx(0)
    }
  }, [episode.stage])

  useEffect(() => {
    const id = window.setInterval(() => {
      const stageElapsedS = (Date.now() - stageEnteredAtRef.current) / 1000
      const target = targetProgress(episode.stage, stageElapsedS, isDeep)
      setDisplayPct(prev => Math.max(prev, Math.min(99, prev + (target - prev) * 0.25)))
    }, 250)
    return () => window.clearInterval(id)
  }, [episode.stage, isDeep])

  useEffect(() => {
    const id = window.setInterval(() => {
      setBeatIdx(i => i + 1)
    }, 4500)
    return () => window.clearInterval(id)
  }, [])

  const sampleCards = useMemo(() => {
    const pTitle = projects.find(p => p.status === 'active')?.title ?? 'Your live projects'
    const mTitle = memories.find(m => m.title?.trim())?.title ?? 'Recent voice notes'
    return [pTitle, mTitle, '4–5★ taste & reading']
  }, [projects, memories])

  const beatsByAct: Record<ActKey, string[]> = useMemo(
    () => ({
      desk: [
        `Rifling through ${sampleCards[0]} and your older notes…`,
        'Looking for where your projects and taste quietly collide…',
        'Ana is pushing back on the first angle…',
        'Pulling a fresh lens from outside your world…',
        'Sharpening the opening hook…',
      ],
      booth: [
        'Firing up the mics…',
        'Checking levels — Ana on channel 1, Cal on channel 2…',
        'Recording the opening hook…',
        'Ana and Cal are debating the outside lens…',
        'Nailing the closing experiment…',
        'Stitching the takes together…',
      ],
      tape: [
        'Pressing the master to tape…',
        'Almost ready to play…',
      ],
    }),
    [sampleCards],
  )

  const caption = beatsByAct[act][beatIdx % beatsByAct[act].length]

  return (
    <div
      className="rounded-[16px] p-4 sm:p-5 space-y-4 overflow-hidden"
      style={{
        background: '#f7efd8',
        border: '1.5px solid var(--ink)',
        boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.28)',
      }}
    >
      {/* 3 balanced studio steps */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          {ACTS.map((a, idx) => {
            const done = idx < actIndex
            const current = idx === actIndex
            return (
              <span
                key={a.key}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-mono text-[10px] uppercase tracking-[0.1em]"
                style={{
                  background: current ? '#11152a' : done ? 'rgba(17, 21, 42, 0.12)' : 'transparent',
                  color: current ? '#fdfaf3' : '#343a63',
                  border: current ? '1px solid #11152a' : '1px solid rgba(17, 21, 42, 0.18)',
                }}
              >
                {done ? '✓' : idx + 1}. {a.label}
              </span>
            )
          })}
        </div>
        <span className="font-mono text-[11px] font-semibold tabular-nums" style={{ color: '#343a63' }}>
          {Math.round(displayPct)}%
        </span>
      </div>

      {/* Handcrafted studio scene */}
      <div
        className="rounded-[13px] overflow-hidden"
        style={{
          background: 'rgba(253, 250, 243, 0.55)',
          border: '1px solid rgba(17, 21, 42, 0.14)',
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
              <DeskScriptScene cards={sampleCards} reduced={reduced} />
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

      {/* Reveal episode title, threads & outside lens as soon as the script lands */}
      {episode.title && (
        <motion.div
          initial={reduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-1.5 pt-0.5"
        >
          <h3 className="font-display text-[19px] font-bold leading-snug" style={{ color: '#11152a' }}>
            {episode.title}
          </h3>
          {episode.threads.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {episode.threads.map((t, i) => (
                <span
                  key={`${t}-${i}`}
                  className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-white/80 border border-[#11152a]/15 text-[#11152a]"
                >
                  {t}
                </span>
              ))}
            </div>
          )}
          {episode.outside_lens && (
            <p className="text-[12.5px] leading-snug" style={{ color: '#343a63' }}>
              <strong className="text-[#11152a]">Outside lens:</strong> {episode.outside_lens}
            </p>
          )}
        </motion.div>
      )}

      {/* Gradual progress track + rotating cozy studio caption */}
      <div className="space-y-2">
        <div className="h-2 w-full rounded-full overflow-hidden bg-[#11152a]/12">
          <div
            className="h-full rounded-full transition-[width] duration-300 ease-out"
            style={{ width: `${Math.max(4, Math.min(99, displayPct))}%`, background: '#11152a' }}
          />
        </div>
        <div className="flex items-center justify-between gap-2 text-[13px]" style={{ color: '#11152a' }}>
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
        <p className="text-[12px]" style={{ color: '#343a63' }}>
          Usually ~{isDeep ? '2 minutes' : '1 minute'} · <strong>Safe to lock your phone or wander off</strong> — it’ll be waiting right here.
        </p>
      </div>
    </div>
  )
}
