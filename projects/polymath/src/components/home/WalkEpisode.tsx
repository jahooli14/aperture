/**
 * The walk episode on the thing to carry: about three minutes, two voices
 * (api/_lib/walk-episode.ts). Made only when you tap "Make a walk episode",
 * never overnight. While it is being made there is a progress bar (it takes
 * about a minute); once it is ready there is a custom Tactile Dictaphone
 * player with scrubbable SVG waveform bars, tabular mm:ss timer, speed
 * toggle, and Media Session lock-screen controls.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Headphones, Loader2, Pause, Play } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { api } from '../../lib/apiClient'
import { spring } from '../../lib/motion'

interface Episode {
  available?: boolean
  status?: 'none' | 'making' | 'ready' | 'failed'
  url?: string | null
  seconds?: number | null
  carry?: string | null
}

const BASE = 'utilities?resource=walk-episode'
/** About how long making one takes, for the progress bar. */
const EXPECTED_SECONDS = 60
const SPEEDS = [1, 1.25, 1.5] as const
const BAR_COUNT = 38

/** How far along the bar sits: steady at first, never quite full until done. */
export function progressFor(elapsedSeconds: number): number {
  return Math.min(0.95, 1 - Math.exp(-elapsedSeconds / (EXPECTED_SECONDS * 0.7)))
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00'
  const whole = Math.floor(seconds)
  const mins = Math.floor(whole / 60)
  const secs = whole % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

/** Deterministic pseudo-random waveform heights (20%..100%) keyed on sparkId. */
function buildWaveformBars(seedStr: string): number[] {
  let h = 2166136261
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const bars: number[] = []
  for (let i = 0; i < BAR_COUNT; i++) {
    h ^= h << 13
    h ^= h >>> 17
    h ^= h << 5
    const norm = ((h >>> 0) % 100) / 100
    // Gentle envelope so ends taper slightly like speech phrases
    const env = 0.65 + 0.35 * Math.sin((i / (BAR_COUNT - 1)) * Math.PI)
    bars.push(Math.round((0.22 + norm * 0.78) * env * 100) / 100)
  }
  return bars
}

export function WalkEpisode({ sparkId }: { sparkId: string }) {
  const [ep, setEp] = useState<Episode | null>(null)
  const [making, setMaking] = useState(false)
  const [failed, setFailed] = useState(false)
  const [elapsed, setElapsed] = useState(0)

  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [speedIdx, setSpeedIdx] = useState(0)

  const audio = useRef<HTMLAudioElement | null>(null)
  const waveformRef = useRef<HTMLDivElement | null>(null)
  const activeSparkId = useRef(sparkId)
  activeSparkId.current = sparkId

  const bars = useMemo(() => buildWaveformBars(sparkId), [sparkId])
  const speed = SPEEDS[speedIdx]
  const shouldReduceMotion = useReducedMotion()

  useEffect(() => {
    let live = true
    setEp(null)
    setFailed(false)
    setMaking(false)
    setPlaying(false)
    setCurrentTime(0)
    setDuration(0)
    api.get(`${BASE}&spark_id=${encodeURIComponent(sparkId)}&_t=${Date.now()}`)
      .then((d: Episode | null) => { if (live) setEp(d) })
      .catch(() => {})
    return () => {
      live = false
      audio.current?.pause()
    }
  }, [sparkId])

  useEffect(() => {
    if (ep?.status !== 'making') return
    let live = true
    const id = window.setInterval(() => {
      api.get(`${BASE}&spark_id=${encodeURIComponent(sparkId)}&_t=${Date.now()}`)
        .then((d: Episode | null) => { if (live && d) setEp(d) })
        .catch(() => {})
    }, 3000)
    return () => {
      live = false
      window.clearInterval(id)
    }
  }, [ep?.status, sparkId])

  const working = making || ep?.status === 'making'
  useEffect(() => {
    if (!working) { setElapsed(0); return }
    const id = window.setInterval(() => setElapsed(e => e + 1), 1000)
    return () => window.clearInterval(id)
  }, [working])

  // Sync playbackRate when speed changes or audio loads
  useEffect(() => {
    if (audio.current) {
      audio.current.playbackRate = speed
    }
  }, [speed, ep?.url])

  // Media Session API for lock-screen controls
  useEffect(() => {
    if (ep?.status !== 'ready' || !ep.url || !('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    if (typeof MediaMetadata !== 'undefined') {
      ms.metadata = new MediaMetadata({
        title: ep.carry ? `Walk Episode: ${ep.carry}` : 'Walk Episode',
        artist: 'Polymath',
        album: 'One Thing to Carry',
      })
    }
    const el = audio.current
    const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try { ms.setActionHandler(action, handler) } catch { /* unsupported action */ }
    }
    safeSet('play', () => { void el?.play() })
    safeSet('pause', () => { el?.pause() })
    safeSet('seekbackward', (details) => {
      if (!el) return
      el.currentTime = Math.max(0, el.currentTime - (details.seekOffset ?? 15))
    })
    safeSet('seekforward', (details) => {
      if (!el) return
      const max = Number.isFinite(el.duration) ? el.duration : (ep.seconds ?? 0)
      el.currentTime = Math.min(max, el.currentTime + (details.seekOffset ?? 15))
    })
    safeSet('seekto', (details) => {
      if (!el || typeof details.seekTime !== 'number') return
      el.currentTime = details.seekTime
    })
    return () => {
      safeSet('play', null)
      safeSet('pause', null)
      safeSet('seekbackward', null)
      safeSet('seekforward', null)
      safeSet('seekto', null)
    }
  }, [ep?.status, ep?.url, ep?.carry, ep?.seconds])

  if (!ep?.available) return null

  const make = async () => {
    const targetSparkId = sparkId
    setMaking(true)
    setFailed(false)
    try {
      const d = (await api.post(BASE, { spark_id: targetSparkId }, { timeout: 100_000 })) as Episode | null
      if (activeSparkId.current !== targetSparkId) return
      if ((d?.status === 'ready' && d.url) || d?.status === 'making') setEp(d)
      else setFailed(true)
    } catch {
      if (activeSparkId.current !== targetSparkId) return
      setFailed(true)
    }
    setMaking(false)
  }

  const togglePlay = () => {
    const el = audio.current
    if (!el) return
    if (el.paused) {
      el.playbackRate = speed
      void el.play().catch(() => {})
    } else {
      el.pause()
    }
  }

  const cycleSpeed = () => {
    setSpeedIdx(i => (i + 1) % SPEEDS.length)
  }

  const totalSeconds = duration > 0 ? duration : (ep.seconds ?? 0)
  const progress = totalSeconds > 0 ? Math.min(1, Math.max(0, currentTime / totalSeconds)) : 0

  const seekAtClientX = (clientX: number) => {
    const box = waveformRef.current
    const el = audio.current
    if (!box || !el || totalSeconds <= 0) return
    const rect = box.getBoundingClientRect()
    if (rect.width <= 0) return
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    const nextTime = ratio * totalSeconds
    el.currentTime = nextTime
    setCurrentTime(nextTime)
  }

  if (ep.status === 'ready' && ep.url) {
    return (
      <div className="mt-3">
        <audio
          ref={audio}
          src={ep.url}
          preload="metadata"
          className="hidden"
          aria-label="Walk episode"
          onPlay={() => {
            setPlaying(true)
            if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing'
          }}
          onPause={() => {
            setPlaying(false)
            if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'
          }}
          onEnded={() => {
            setPlaying(false)
            if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            if (Number.isFinite(e.currentTarget.duration)) {
              setDuration(e.currentTarget.duration)
            }
          }}
        />

        {/* Tactile Dictaphone / TE-style embedded ink deck */}
        <div
          className="rounded-xl p-3.5 text-[#f4efe4]"
          style={{
            background: '#11152a',
            border: '1.5px solid #07080d',
            boxShadow: 'inset 0 2px 6px rgba(0, 0, 0, 0.55)',
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#bde8cf]">
              <span
                className={`inline-block w-2 h-2 rounded-full ${playing ? 'animate-pulse' : ''}`}
                style={{
                  background: playing ? '#bde8cf' : '#f7c9a3',
                  boxShadow: playing ? '0 0 8px #bde8cf' : 'none',
                }}
              />
              Walk Episode
            </span>
            <span className="font-mono text-[11px] tabular-nums text-[#a9b0d0]">
              {formatClock(currentTime)} / {formatClock(totalSeconds)}
            </span>
          </div>

          {ep.carry && (
            <p className="text-[13px] font-semibold leading-snug text-[#f4efe4] mb-2.5 line-clamp-2">
              {ep.carry}
            </p>
          )}

          {/* Scrubbable SVG waveform */}
          <div
            ref={waveformRef}
            role="slider"
            tabIndex={0}
            aria-label="Seek walk episode"
            aria-valuemin={0}
            aria-valuemax={Math.round(totalSeconds)}
            aria-valuenow={Math.round(currentTime)}
            onClick={(e) => seekAtClientX(e.clientX)}
            onKeyDown={(e) => {
              const el = audio.current
              if (!el) return
              if (e.key === 'ArrowRight') {
                e.preventDefault()
                el.currentTime = Math.min(totalSeconds, el.currentTime + 5)
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault()
                el.currentTime = Math.max(0, el.currentTime - 5)
              }
            }}
            className="w-full h-9 flex items-center cursor-pointer select-none py-0.5"
            title="Tap to scrub"
          >
            <svg
              viewBox="0 0 304 34"
              preserveAspectRatio="none"
              className="w-full h-8 block"
              aria-hidden="true"
            >
              {bars.map((amp, i) => {
                const barProgress = (i + 0.5) / bars.length
                const active = barProgress <= progress
                const playheadIdx = progress * bars.length
                const nearPlayhead = Math.abs(i - playheadIdx) <= 3.5
                const h = Math.max(4, Math.round(amp * 30))
                const y = Math.round((34 - h) / 2)
                const x = i * 8
                const breathe = playing && !shouldReduceMotion && nearPlayhead
                return (
                  <motion.rect
                    key={i}
                    x={x}
                    y={y}
                    width={5}
                    height={h}
                    rx={2}
                    fill={active ? '#f7c9a3' : 'rgba(244, 239, 228, 0.25)'}
                    style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                    animate={breathe ? { scaleY: [1, 1.18, 0.9, 1] } : { scaleY: 1 }}
                    transition={
                      breathe
                        ? {
                            duration: 0.72 + (i % 3) * 0.14,
                            repeat: Infinity,
                            ease: 'easeInOut',
                            delay: (i % 4) * 0.08,
                          }
                        : { duration: 0.18 }
                    }
                  />
                )
              })}
            </svg>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-3">
            <motion.button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? 'Pause walk episode' : 'Play walk episode'}
              whileTap={shouldReduceMotion ? undefined : { x: 1.5, y: 1.5 }}
              transition={spring.snap}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[42px] min-w-[96px] rounded-lg text-[13px] font-bold"
              style={{
                background: playing ? '#bde8cf' : '#f7c9a3',
                color: '#11152a',
                border: '1.5px solid #07080d',
                boxShadow: playing ? '1px 1px 0 #07080d' : '2px 2px 0 #07080d',
                transition: 'background-color 140ms ease, box-shadow 140ms ease',
              }}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={playing ? 'pause' : 'play'}
                  initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={shouldReduceMotion ? undefined : { opacity: 0, scale: 0.85 }}
                  transition={{ duration: 0.12 }}
                  className="inline-flex items-center gap-1.5"
                >
                  {playing ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                  <span>{playing ? 'Pause' : 'Play'}</span>
                </motion.span>
              </AnimatePresence>
            </motion.button>

            <button
              type="button"
              onClick={cycleSpeed}
              aria-label={`Playback speed ${speed}x`}
              className="font-mono text-[11px] font-medium px-3.5 py-2 min-h-[42px] rounded-md transition-colors hover:bg-white/15"
              style={{
                background: 'rgba(255, 255, 255, 0.08)',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                color: '#f4efe4',
              }}
            >
              {speed}×
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (working) {
    const pct = Math.round(progressFor(elapsed) * 100)
    return (
      <div
        className="mt-3 rounded-xl p-3.5 text-[#f4efe4]"
        role="status"
        aria-live="polite"
        style={{
          background: '#11152a',
          border: '1.5px solid #07080d',
        }}
      >
        <p className="text-[13px] font-mono flex items-center gap-2 text-[#f4efe4]">
          <Loader2 className="h-4 w-4 animate-spin text-[#f7c9a3]" />
          Making your walk episode. About a minute.
        </p>
        <div className="mt-2.5 h-2 rounded-full overflow-hidden bg-white/15" aria-hidden>
          <div
            className="h-full rounded-full"
            style={{ width: `${pct}%`, background: '#f7c9a3', transition: 'width 1s linear' }}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={make}
        className="min-h-[42px] px-4 py-2 rounded-xl inline-flex items-center gap-2 text-[13px] font-bold transition-transform active:translate-x-[1px] active:translate-y-[1px]"
        style={{
          background: '#11152a',
          color: '#f7c9a3',
          border: '1.5px solid #11152a',
          boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.28)',
        }}
      >
        <Headphones className="h-4 w-4" />
        Make a walk episode
      </button>
      {(failed || ep.status === 'failed') && (
        <p className="text-[12px] mt-1.5 font-medium" style={{ color: '#11152a' }}>
          That did not work. Try again.
        </p>
      )}
    </div>
  )
}
