/**
 * The walk episode on the thing to carry: about three minutes, two voices
 * (api/_lib/walk-episode.ts). Made only when you tap "Make a walk episode",
 * never overnight. While it is being made there is a progress bar (it takes
 * about a minute); once it is ready there is a custom Tactile Dictaphone
 * player with scrubbable SVG waveform bars, tabular mm:ss timer, speed
 * toggle, and Media Session lock-screen controls.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Headphones, Loader2, Pause, PenLine, Play } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { api } from '../../lib/apiClient'
import { spring } from '../../lib/motion'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { InFieldMic } from '../VoiceInput'

interface Episode {
  available?: boolean
  status?: 'none' | 'making' | 'ready' | 'failed'
  url?: string | null
  seconds?: number | null
  carry?: string | null
}

const BASE = 'utilities?resource=walk-episode'
const WALK_CACHE = 'walk-episodes-v1'
/** About how long making one takes, for the progress bar. */
const EXPECTED_SECONDS = 60
const SPEEDS = [1, 1.25, 1.5] as const
const BAR_COUNT = 38

function metaCacheRequest(sparkId: string): Request {
  return new Request(`/__walk-episode-cache/${encodeURIComponent(sparkId)}/meta.json`)
}

function audioCacheRequest(sparkId: string): Request {
  return new Request(`/__walk-episode-cache/${encodeURIComponent(sparkId)}/audio`)
}

async function readCachedEpisode(sparkId: string): Promise<{ ep: Episode | null; blobUrl: string | null }> {
  if (typeof caches === 'undefined') return { ep: null, blobUrl: null }
  try {
    const cache = await caches.open(WALK_CACHE)
    const [metaRes, audioRes] = await Promise.all([
      cache.match(metaCacheRequest(sparkId)),
      cache.match(audioCacheRequest(sparkId)),
    ])
    const ep = metaRes ? ((await metaRes.json()) as Episode) : null
    const blobUrl = audioRes ? URL.createObjectURL(await audioRes.blob()) : null
    return { ep, blobUrl }
  } catch {
    return { ep: null, blobUrl: null }
  }
}

async function cacheEpisodeMeta(sparkId: string, ep: Episode): Promise<void> {
  if (typeof caches === 'undefined') return
  try {
    const cache = await caches.open(WALK_CACHE)
    await cache.put(
      metaCacheRequest(sparkId),
      new Response(JSON.stringify(ep), { headers: { 'Content-Type': 'application/json' } })
    )
  } catch { /* ignore quota / restricted context */ }
}

async function cacheEpisodeAudio(sparkId: string, url: string): Promise<string | null> {
  if (typeof caches === 'undefined') return null
  try {
    const cache = await caches.open(WALK_CACHE)
    const existing = await cache.match(audioCacheRequest(sparkId))
    if (existing) {
      return URL.createObjectURL(await existing.blob())
    }
    const res = await fetch(url)
    if (!res.ok) return null
    await cache.put(audioCacheRequest(sparkId), res.clone())
    return URL.createObjectURL(await res.blob())
  } catch {
    return null
  }
}

function syncMediaPositionState(el: HTMLAudioElement | null, fallbackSeconds: number | null | undefined, rate: number): void {
  if (!el || !('mediaSession' in navigator) || typeof navigator.mediaSession.setPositionState !== 'function') return
  const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : (fallbackSeconds ?? 0)
  if (dur <= 0) return
  try {
    navigator.mediaSession.setPositionState({
      duration: dur,
      playbackRate: el.playbackRate || rate || 1,
      position: Math.min(dur, Math.max(0, el.currentTime || 0)),
    })
  } catch { /* unsupported or invalid state */ }
}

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

export function WalkEpisode({
  sparkId,
  onReply,
  projectId = null,
  projectTitle = null,
}: {
  sparkId: string
  onReply?: () => void
  projectId?: string | null
  projectTitle?: string | null
}) {
  const [ep, setEp] = useState<Episode | null>(null)
  const [making, setMaking] = useState(false)
  const [failed, setFailed] = useState(false)
  const [elapsed, setElapsed] = useState(0)

  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [speedIdx, setSpeedIdx] = useState(0)
  const [cachedAudioUrl, setCachedAudioUrl] = useState<string | null>(null)

  const [captureOpen, setCaptureOpen] = useState(false)
  const [captureText, setCaptureText] = useState('')
  const [savingCapture, setSavingCapture] = useState(false)
  const [captureReceipt, setCaptureReceipt] = useState<string | null>(null)
  const [captureError, setCaptureError] = useState<string | null>(null)

  const audio = useRef<HTMLAudioElement | null>(null)
  const waveformRef = useRef<HTMLDivElement | null>(null)
  const activeSparkId = useRef(sparkId)
  const objectUrlRef = useRef<string | null>(null)
  const refreshedOnErrorRef = useRef(false)
  activeSparkId.current = sparkId

  const setManagedAudioUrl = (nextUrl: string | null) => {
    if (objectUrlRef.current && objectUrlRef.current !== nextUrl) {
      URL.revokeObjectURL(objectUrlRef.current)
    }
    objectUrlRef.current = nextUrl
    setCachedAudioUrl(nextUrl)
  }

  const bars = useMemo(() => buildWaveformBars(sparkId), [sparkId])
  const speed = SPEEDS[speedIdx]
  const shouldReduceMotion = useReducedMotion()

  useEffect(() => {
    let live = true
    refreshedOnErrorRef.current = false
    setEp(null)
    setFailed(false)
    setMaking(false)
    setPlaying(false)
    setCurrentTime(0)
    setDuration(0)
    setManagedAudioUrl(null)
    setCaptureOpen(false)
    setCaptureText('')
    setSavingCapture(false)
    setCaptureReceipt(null)
    setCaptureError(null)

    api.get(`${BASE}&spark_id=${encodeURIComponent(sparkId)}&_t=${Date.now()}`)
      .then((d: Episode | null) => {
        if (!live) return
        setEp(d)
      })
      .catch(async () => {
        const cached = await readCachedEpisode(sparkId)
        if (!live) {
          if (cached.blobUrl) URL.revokeObjectURL(cached.blobUrl)
          return
        }
        if (cached.ep) setEp(cached.ep)
        if (cached.blobUrl) setManagedAudioUrl(cached.blobUrl)
      })
    return () => {
      live = false
      audio.current?.pause()
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current)
        objectUrlRef.current = null
      }
    }
  }, [sparkId])

  useEffect(() => {
    if (ep?.status !== 'ready' || !ep.url) return
    let live = true
    void cacheEpisodeMeta(sparkId, ep)
    void cacheEpisodeAudio(sparkId, ep.url).then(blobUrl => {
      if (!live) {
        if (blobUrl) URL.revokeObjectURL(blobUrl)
        return
      }
      if (blobUrl) setManagedAudioUrl(blobUrl)
    })
    return () => { live = false }
  }, [ep?.status, ep?.url, sparkId])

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
      syncMediaPositionState(audio.current, ep?.seconds, speed)
    }
  }, [speed, ep?.url, ep?.seconds, cachedAudioUrl])

  // Media Session API for lock-screen controls
  useEffect(() => {
    const activeSrc = cachedAudioUrl || ep?.url
    if (ep?.status !== 'ready' || !activeSrc || !('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    if (typeof MediaMetadata !== 'undefined') {
      ms.metadata = new MediaMetadata({
        title: ep.carry ? `Walk Episode: ${ep.carry}` : 'Walk Episode',
        artist: 'Theseus',
        album: 'One Thing to Carry',
        artwork: [
          { src: '/icon.png', sizes: '1024x1024', type: 'image/png' },
        ],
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
      syncMediaPositionState(el, ep.seconds, speed)
    })
    safeSet('seekforward', (details) => {
      if (!el) return
      const max = Number.isFinite(el.duration) ? el.duration : (ep.seconds ?? 0)
      el.currentTime = Math.min(max, el.currentTime + (details.seekOffset ?? 15))
      syncMediaPositionState(el, ep.seconds, speed)
    })
    safeSet('seekto', (details) => {
      if (!el || typeof details.seekTime !== 'number') return
      el.currentTime = details.seekTime
      syncMediaPositionState(el, ep.seconds, speed)
    })
    syncMediaPositionState(el, ep.seconds, speed)
    return () => {
      safeSet('play', null)
      safeSet('pause', null)
      safeSet('seekbackward', null)
      safeSet('seekforward', null)
      safeSet('seekto', null)
    }
  }, [ep?.status, ep?.url, ep?.carry, ep?.seconds, cachedAudioUrl, speed])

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
      try {
        const d = (await api.get(`${BASE}&spark_id=${encodeURIComponent(targetSparkId)}&_t=${Date.now()}`)) as Episode | null
        if (activeSparkId.current !== targetSparkId) return
        if ((d?.status === 'ready' && d.url) || d?.status === 'making') setEp(d)
        else setFailed(true)
      } catch {
        if (activeSparkId.current !== targetSparkId) return
        setFailed(true)
      }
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
    syncMediaPositionState(el, ep.seconds, speed)
  }

  const refreshSignedUrlOnError = async () => {
    if (cachedAudioUrl) {
      // Cached blob failed; drop it and fall back to network URL.
      setManagedAudioUrl(null)
      return
    }
    if (refreshedOnErrorRef.current) return
    refreshedOnErrorRef.current = true
    const targetSparkId = sparkId
    try {
      const d = (await api.get(`${BASE}&spark_id=${encodeURIComponent(targetSparkId)}&_t=${Date.now()}`)) as Episode | null
      if (activeSparkId.current !== targetSparkId || !d) return
      if (d.status === 'ready' && d.url) {
        setEp(d)
      }
    } catch { /* offline or transient */ }
  }

  const audioSrc = cachedAudioUrl || ep.url

  const openCapture = () => {
    audio.current?.pause()
    setCaptureError(null)
    setCaptureReceipt(null)
    setCaptureOpen(true)
  }

  const cancelCapture = () => {
    setCaptureOpen(false)
    setCaptureText('')
    setCaptureError(null)
  }

  const saveCapture = async () => {
    const trimmed = captureText.trim()
    if (!trimmed || savingCapture) return
    setSavingCapture(true)
    setCaptureError(null)
    try {
      await useMemoryStore.getState().createMemory({
        body: trimmed,
        ...(projectId ? { source_reference: { type: 'project' as const, id: projectId } } : {}),
      })
      setCaptureText('')
      setCaptureOpen(false)
      setCaptureReceipt(projectTitle ? `Kept on ${projectTitle}.` : 'Kept as a note.')
    } catch {
      setCaptureError('Could not save just now. Try again.')
    } finally {
      setSavingCapture(false)
    }
  }

  if (ep.status === 'ready' && audioSrc) {
    return (
      <div className="mt-3">
        <audio
          ref={audio}
          src={audioSrc}
          preload="metadata"
          className="hidden"
          aria-label="Walk episode"
          onPlay={(e) => {
            setPlaying(true)
            refreshedOnErrorRef.current = false
            if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing'
            syncMediaPositionState(e.currentTarget, ep.seconds, speed)
          }}
          onPause={(e) => {
            setPlaying(false)
            if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'
            syncMediaPositionState(e.currentTarget, ep.seconds, speed)
          }}
          onEnded={() => {
            setPlaying(false)
            if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime)
            syncMediaPositionState(e.currentTarget, ep.seconds, speed)
          }}
          onLoadedMetadata={(e) => {
            refreshedOnErrorRef.current = false
            if (Number.isFinite(e.currentTarget.duration)) {
              setDuration(e.currentTarget.duration)
            }
            syncMediaPositionState(e.currentTarget, ep.seconds, speed)
          }}
          onError={() => { void refreshSignedUrlOnError() }}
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
          {onReply && (currentTime > 10 || (duration > 0 && currentTime >= duration - 1)) && (
            <button
              type="button"
              onClick={() => {
                if (audio.current && !audio.current.paused) audio.current.pause()
                onReply()
              }}
              className="w-full mt-1 py-2 px-3 rounded-lg text-[12px] font-semibold text-center transition-colors hover:bg-white/15"
              style={{
                background: 'rgba(247, 201, 163, 0.14)',
                border: '1px solid rgba(247, 201, 163, 0.35)',
                color: '#f7c9a3',
              }}
            >
              Sparked a thought? Reply to this episode →
            </button>
          )}
        </div>

        {/* Talk back mid-episode */}
        {!captureOpen ? (
          <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={openCapture}
              className="min-h-[40px] px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 text-[12.5px] font-semibold transition-colors hover:bg-[#f4efe4]"
              style={{
                background: 'rgba(244, 239, 228, 0.72)',
                color: '#11152a',
                border: '1.5px solid rgba(17, 21, 42, 0.28)',
              }}
            >
              <PenLine className="h-3.5 w-3.5 shrink-0" />
              Capture a thought from this
            </button>
            {captureReceipt && (
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold"
                style={{ color: '#11152a' }}
              >
                <Check className="h-3.5 w-3.5 shrink-0" />
                {captureReceipt}
              </span>
            )}
          </div>
        ) : (
          <div
            className="mt-2.5 rounded-xl p-3"
            style={{
              background: '#f4efe4',
              color: '#11152a',
              border: '1.5px solid #11152a',
              boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.18)',
            }}
          >
            <div className="relative">
              <textarea
                rows={2}
                value={captureText}
                onChange={(e) => setCaptureText(e.target.value)}
                placeholder="Say or jot what just clicked…"
                aria-label="Capture a thought from this episode"
                disabled={savingCapture}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault()
                    void saveCapture()
                  } else if (e.key === 'Escape') {
                    e.preventDefault()
                    cancelCapture()
                  }
                }}
                className="w-full min-h-[60px] rounded-lg px-3 py-2 pr-12 text-[13.5px] leading-snug resize-none focus:outline-none placeholder:text-[#11152a]/55"
                style={{
                  background: '#fffdf8',
                  color: '#11152a',
                  border: '1.5px solid rgba(17, 21, 42, 0.24)',
                }}
              />
              <InFieldMic
                onTranscript={(spoken) => {
                  const next = spoken.trim()
                  if (!next) return
                  setCaptureText((prev) => (prev.trim() ? `${prev.trim()} ${next}` : next))
                }}
              />
            </div>

            {captureError && (
              <p className="mt-1.5 text-[12px] font-medium" style={{ color: '#991b1b' }} role="alert">
                {captureError}
              </p>
            )}

            <div className="mt-2.5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={cancelCapture}
                disabled={savingCapture}
                className="min-h-[40px] px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition-colors disabled:opacity-50"
                style={{
                  background: 'transparent',
                  color: '#11152a',
                  border: '1.5px solid rgba(17, 21, 42, 0.24)',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => { void saveCapture() }}
                disabled={savingCapture || !captureText.trim()}
                className="min-h-[40px] px-4 py-1.5 rounded-lg text-[12.5px] font-bold transition-transform active:translate-x-[1px] active:translate-y-[1px] disabled:opacity-45"
                style={{
                  background: '#11152a',
                  color: '#f7c9a3',
                  border: '1.5px solid #11152a',
                  boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.25)',
                }}
              >
                {savingCapture ? 'Keeping…' : 'Keep'}
              </button>
            </div>
          </div>
        )}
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
          Making your walk episode. About 20–30 seconds.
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
