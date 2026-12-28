/**
 * Standalone public "audience of one" episode player at `/listen/:token`.
 * No login required, no app chrome. Fetches only public-safe episode fields
 * via `/api/utilities?resource=public-episode&token=...`.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ChevronDown, ChevronUp, Compass, FileText, Headphones, Pause, Play, RotateCcw, RotateCw } from 'lucide-react'
import { formatDuration, type EpisodeSource, type VennTranscriptTurn } from '../lib/vennPodcast'

interface PublicEpisode {
  id: string
  title: string | null
  summary: string | null
  threads: string[]
  outside_lens: string | null
  carry: string | null
  seconds: number | null
  script?: { turns?: VennTranscriptTurn[] } | null
  sources?: EpisodeSource[]
  created_at: string
  url: string | null
  audio_expired: boolean
}

const BAR_COUNT = 32
const RATES = [1, 1.25, 1.5] as const

function makeBars(seed: string): number[] {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const bars: number[] = []
  for (let i = 0; i < BAR_COUNT; i++) {
    h ^= i + 17
    h = Math.imul(h, 16777619)
    const raw = (h >>> 0) % 100
    const wave = 0.25 + 0.75 * Math.sin(((i + 0.5) / BAR_COUNT) * Math.PI)
    bars.push(Math.max(18, Math.min(96, Math.round((28 + (raw % 68)) * (0.65 + 0.35 * wave)))))
  }
  return bars
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function ListenEpisodePage() {
  const { token } = useParams<{ token: string }>()
  const [episode, setEpisode] = useState<PublicEpisode | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const waveformRef = useRef<HTMLDivElement | null>(null)
  const draggingRef = useRef(false)

  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [rateIdx, setRateIdx] = useState(0)
  const [audioFailed, setAudioFailed] = useState(false)

  const playbackRate = RATES[rateIdx]

  useEffect(() => {
    if (!token) {
      setError('This link is not valid.')
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    setAudioFailed(false)

    fetch(`/api/utilities?resource=public-episode&token=${encodeURIComponent(token)}`)
      .then(async res => {
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.episode) {
          throw new Error(typeof data?.error === 'string' ? data.error : 'This link is not valid.')
        }
        return data.episode as PublicEpisode
      })
      .then(ep => {
        if (cancelled) return
        setEpisode(ep)
        setDuration(ep.seconds ?? 0)
        if (ep.title) document.title = `${ep.title} · Theseus`
      })
      .catch(err => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Could not load this episode.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [token])

  useEffect(() => {
    const el = audioRef.current
    if (el) el.playbackRate = playbackRate
  }, [playbackRate])

  const bars = useMemo(() => makeBars(episode?.id ?? 'theseus'), [episode?.id])
  const hasAudio = Boolean(episode?.url) && !episode?.audio_expired && !audioFailed
  const totalDur = duration > 0 ? duration : (episode?.seconds ?? 0)
  const progress = totalDur > 0 ? Math.min(1, currentTime / totalDur) : 0

  const togglePlay = async () => {
    const el = audioRef.current
    if (!el || !hasAudio) return
    if (el.paused) {
      try {
        el.playbackRate = playbackRate
        await el.play()
      } catch {
        setPlaying(false)
      }
    } else {
      el.pause()
    }
  }

  const pendingSeekRef = useRef<number | null>(null)

  const seekTo = (sec: number) => {
    const el = audioRef.current
    if (!el || !totalDur) return
    const clamped = Math.max(0, Math.min(totalDur, sec))
    if (el.readyState < 1) {
      pendingSeekRef.current = clamped
      setCurrentTime(clamped)
      return
    }
    pendingSeekRef.current = null
    el.currentTime = clamped
    setCurrentTime(clamped)
  }

  const skipBy = (delta: number) => {
    seekTo(currentTime + delta)
  }

  const seekFromClientX = (clientX: number) => {
    const el = waveformRef.current
    if (!el || !totalDur) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    seekTo(frac * totalDur)
  }

  const handleWaveformPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasAudio) return
    draggingRef.current = true
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch { /* ignore */ }
    seekFromClientX(e.clientX)
  }

  const handleWaveformPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return
    seekFromClientX(e.clientX)
  }

  const handleWaveformPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return
    draggingRef.current = false
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch { /* ignore */ }
  }

  const handleWaveformKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!hasAudio || !totalDur) return
    const step = e.shiftKey ? 15 : 5
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      skipBy(-step)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      skipBy(step)
    } else if (e.key === 'Home') {
      e.preventDefault()
      seekTo(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      seekTo(totalDur)
    }
  }

  return (
    <div
      className="min-h-[100dvh] px-4 py-8 sm:py-12 flex flex-col items-center justify-center"
      style={{ background: 'var(--brand-bg)', color: 'var(--txt)' }}
    >
      <div className="w-full max-w-lg space-y-5">
        {/* Wordmark */}
        <header className="flex items-center justify-between gap-2 px-1">
          <span
            className="font-mono text-[11px] uppercase tracking-[0.14em] font-semibold"
            style={{ color: 'var(--mut)' }}
          >
            Theseus · Private radio
          </span>
          {episode?.created_at && (
            <span
              className="font-mono text-[11px] uppercase tracking-[0.1em]"
              style={{ color: 'var(--mut)' }}
            >
              {formatDate(episode.created_at)}
            </span>
          )}
        </header>

        {loading ? (
          <div
            className="rounded-[18px] p-6 space-y-4"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--edge-bold)',
              boxShadow: 'var(--shadow-offset)',
            }}
          >
            <div className="h-6 w-2/3 rounded-md" style={{ background: 'var(--raised-2)' }} />
            <div className="h-4 w-full rounded-md" style={{ background: 'var(--raised-2)' }} />
            <div className="h-24 w-full rounded-[12px]" style={{ background: 'var(--raised-2)' }} />
          </div>
        ) : error || !episode ? (
          <div
            className="rounded-[18px] p-6 space-y-3"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--edge-bold)',
              boxShadow: 'var(--shadow-offset)',
            }}
          >
            <p
              className="font-mono text-[11px] uppercase tracking-[0.12em]"
              style={{ color: 'var(--mut)' }}
            >
              Private link
            </p>
            <h1 className="font-display text-[22px] font-bold leading-snug" style={{ color: 'var(--txt)' }}>
              {error ?? 'This link is no longer available.'}
            </h1>
            <p className="text-[14px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
              Ask the person who sent it for a fresh link.
            </p>
          </div>
        ) : (
          <article
            className="rounded-[18px] p-5 sm:p-6 space-y-5"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--edge-bold)',
              boxShadow: 'var(--shadow-offset)',
            }}
          >
            {/* Title & Summary */}
            <div className="space-y-2.5">
              <h1
                className="font-display text-[24px] sm:text-[28px] font-bold leading-tight"
                style={{ color: 'var(--txt)' }}
              >
                {episode.title ?? 'Private episode'}
              </h1>
              {episode.summary && (
                <p
                  className="text-[15px] leading-relaxed"
                  style={{ color: 'var(--brand-text-secondary)' }}
                >
                  {episode.summary}
                </p>
              )}
              {episode.threads.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {episode.threads.slice(0, 4).map((thread, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-full text-[11px] font-medium"
                      style={{
                        background: 'var(--raised-2)',
                        border: '1px solid var(--edge-bold)',
                        color: 'var(--txt)',
                      }}
                    >
                      {thread}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Hidden native audio element */}
            {episode.url && !episode.audio_expired && (
              <audio
                ref={audioRef}
                src={episode.url}
                preload="metadata"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
                onTimeUpdate={e => setCurrentTime(e.currentTarget.currentTime)}
                onLoadedMetadata={e => {
                  const el = e.currentTarget
                  if (Number.isFinite(el.duration) && el.duration > 0) {
                    setDuration(el.duration)
                  }
                  if (pendingSeekRef.current !== null) {
                    const target = Number.isFinite(el.duration) && el.duration > 0
                      ? Math.min(pendingSeekRef.current, el.duration)
                      : pendingSeekRef.current
                    el.currentTime = target
                    setCurrentTime(target)
                    pendingSeekRef.current = null
                  }
                }}
                onError={() => {
                  setPlaying(false)
                  setAudioFailed(true)
                }}
              />
            )}

            {/* Tactile 32-bar Dictaphone Player */}
            {hasAudio ? (
              <div
                className="rounded-[14px] p-3.5 space-y-3"
                style={{
                  background: 'var(--raised-2)',
                  border: '1.5px solid var(--edge-bold)',
                }}
              >
                <div className="w-full">
                  <div
                    ref={waveformRef}
                    role="slider"
                    tabIndex={0}
                    aria-label="Seek audio"
                    aria-valuemin={0}
                    aria-valuemax={Math.round(totalDur)}
                    aria-valuenow={Math.round(currentTime)}
                    aria-valuetext={`${formatDuration(currentTime)} of ${formatDuration(totalDur)}`}
                    onPointerDown={handleWaveformPointerDown}
                    onPointerMove={handleWaveformPointerMove}
                    onPointerUp={handleWaveformPointerUp}
                    onPointerCancel={handleWaveformPointerUp}
                    onKeyDown={handleWaveformKeyDown}
                    className="flex items-end gap-[3px] h-11 py-1 cursor-pointer select-none touch-none rounded-md"
                  >
                    {bars.map((h, i) => {
                      const filled = i / BAR_COUNT <= progress
                      return (
                        <span
                          key={i}
                          aria-hidden="true"
                          className="flex-1 rounded-full transition-colors"
                          style={{
                            height: `${h}%`,
                            background: filled ? 'var(--txt)' : 'var(--edge-bold)',
                          }}
                        />
                      )
                    })}
                  </div>
                  <div
                    className="flex items-center justify-between mt-1 font-mono text-[11px] tabular-nums"
                    style={{ color: 'var(--mut)' }}
                  >
                    <span>{formatDuration(currentTime)}</span>
                    <span>{formatDuration(totalDur)}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setRateIdx(i => (i + 1) % RATES.length)}
                    className="min-h-[40px] min-w-[50px] px-2.5 rounded-full font-mono text-[11px] font-semibold flex-shrink-0 transition-colors hover:bg-[var(--raised)]"
                    style={{
                      border: '1.5px solid var(--edge-bold)',
                      background: 'var(--raised)',
                      color: 'var(--txt)',
                    }}
                    aria-label={`Change playback speed, currently ${playbackRate}x`}
                  >
                    {playbackRate}×
                  </button>

                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => skipBy(-15)}
                      aria-label="Skip back 15 seconds"
                      className="min-w-[44px] min-h-[44px] rounded-full flex flex-col items-center justify-center flex-shrink-0 transition-colors hover:bg-[var(--raised)]"
                      style={{ color: 'var(--txt)' }}
                    >
                      <RotateCcw size={15} aria-hidden />
                      <span className="font-mono text-[11px] leading-none mt-0.5" style={{ color: 'var(--mut)' }}>
                        15
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => { void togglePlay() }}
                      aria-label={playing ? 'Pause episode' : 'Play episode'}
                      className="on-pastel w-12 h-12 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center flex-shrink-0 transition-transform active:scale-95"
                      style={{
                        background: 'var(--peach)',
                        color: 'var(--ink)',
                        border: '1.5px solid var(--ink)',
                        boxShadow: 'var(--shadow-offset)',
                      }}
                    >
                      {playing ? (
                        <Pause size={19} fill="currentColor" />
                      ) : (
                        <Play size={19} fill="currentColor" className="ml-0.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => skipBy(15)}
                      aria-label="Skip forward 15 seconds"
                      className="min-w-[44px] min-h-[44px] rounded-full flex flex-col items-center justify-center flex-shrink-0 transition-colors hover:bg-[var(--raised)]"
                      style={{ color: 'var(--txt)' }}
                    >
                      <RotateCw size={15} aria-hidden />
                      <span className="font-mono text-[11px] leading-none mt-0.5" style={{ color: 'var(--mut)' }}>
                        15
                      </span>
                    </button>
                  </div>

                  <div className="min-w-[50px]" aria-hidden="true" />
                </div>
              </div>
            ) : (
              <div
                className="rounded-[12px] px-3.5 py-3 flex items-center gap-2.5 text-[13px]"
                style={{
                  background: 'var(--raised-2)',
                  border: '1.5px solid var(--edge-bold)',
                  color: 'var(--mut)',
                }}
              >
                <Headphones size={16} className="flex-shrink-0" />
                <span>
                  {audioFailed
                    ? 'The audio could not be played. Refresh the page to try again.'
                    : 'The audio for this episode is no longer kept. The notes are below.'}
                </span>
              </div>
            )}

            {/* Outside lens & verified sources */}
            {(episode.outside_lens || (episode.sources && episode.sources.length > 0)) && (
              <div className="space-y-2">
                {episode.outside_lens && (
                  <div
                    className="flex items-start gap-2.5 text-[14px] leading-snug"
                    style={{ color: 'var(--brand-text-secondary)' }}
                  >
                    <Compass size={15} className="mt-0.5 flex-shrink-0" style={{ color: 'var(--mut)' }} />
                    <span>
                      <strong className="font-semibold" style={{ color: 'var(--txt)' }}>
                        Outside views:
                      </strong>{' '}
                      {episode.outside_lens}
                    </span>
                  </div>
                )}
                {episode.sources && episode.sources.length > 0 && (
                  <div className={`flex flex-wrap gap-1.5 ${episode.outside_lens ? 'pl-6' : ''}`}>
                    {episode.sources.map((src, idx) => (
                      <a
                        key={`${src.url}-${idx}`}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-full text-[11.5px] font-medium underline underline-offset-2 hover:opacity-80"
                        style={{
                          background: 'var(--raised-2)',
                          border: '1px solid var(--edge-bold)',
                          color: 'var(--txt)',
                        }}
                      >
                        ↗ {src.title}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Collapsible interactive transcript */}
            {episode.script?.turns && episode.script.turns.length > 0 && (
              <PublicTranscriptDrawer
                turns={episode.script.turns}
                totalDur={totalDur}
                currentTime={currentTime}
                hasAudio={hasAudio}
                onSeek={seekTo}
              />
            )}

            {/* Takeaway card */}
            {episode.carry && (
              <div
                className="rounded-[14px] p-4 space-y-1.5"
                style={{
                  background: 'var(--butter)',
                  color: 'var(--ink)',
                  border: '1.5px solid var(--ink)',
                  boxShadow: 'var(--shadow-offset)',
                }}
              >
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] font-semibold opacity-80">
                  {/\?\s*$/.test(episode.carry) ? 'To think about' : 'Something to try'}
                </p>
                <p className="font-serif text-[16px] leading-snug font-medium">
                  {episode.carry}
                </p>
              </div>
            )}
          </article>
        )}
      </div>
    </div>
  )
}

function PublicTranscriptDrawer({
  turns,
  totalDur,
  currentTime,
  hasAudio,
  onSeek,
}: {
  turns: VennTranscriptTurn[]
  totalDur: number
  currentTime: number
  hasAudio: boolean
  onSeek: (sec: number) => void
}) {
  const [open, setOpen] = useState(false)
  const starts = useMemo(() => {
    const hasExplicit = turns.some(t => typeof t.start_sec === 'number' && Number.isFinite(t.start_sec) && t.start_sec >= 0)
    if (hasExplicit) {
      let last = 0
      return turns.map(t => {
        if (typeof t.start_sec === 'number' && Number.isFinite(t.start_sec) && t.start_sec >= 0) {
          last = t.start_sec
          return t.start_sec
        }
        return last
      })
    }
    const weights = turns.map(t => Math.max(1, t.line.trim().split(/\s+/).filter(Boolean).length))
    const totalW = weights.reduce((a, b) => a + b, 0)
    let acc = 0
    return weights.map(w => {
      const s = totalDur > 0 && totalW > 0 ? (acc / totalW) * totalDur : 0
      acc += w
      return s
    })
  }, [turns, totalDur])

  const activeIdx = useMemo(() => {
    if (currentTime <= 0) return -1
    let idx = 0
    for (let i = 0; i < starts.length; i++) {
      if (starts[i] <= currentTime + 0.25) idx = i
      else break
    }
    return idx
  }, [starts, currentTime])

  return (
    <div className="pt-2 border-t" style={{ borderColor: 'var(--edge)' }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="w-full min-h-[40px] py-1 flex items-center justify-between gap-2 text-left transition-opacity hover:opacity-80"
      >
        <span
          className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.1em]"
          style={{ color: 'var(--mut)' }}
        >
          <FileText size={13} aria-hidden />
          Transcript · {turns.length} lines
        </span>
        <span style={{ color: 'var(--mut)' }}>
          {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </span>
      </button>
      {open && (
        <div className="pt-2 pb-1 max-h-72 overflow-y-auto space-y-1.5">
          {turns.map((turn, i) => {
            const start = starts[i] ?? 0
            const isCurrent = i === activeIdx
            return (
              <button
                key={i}
                type="button"
                disabled={!hasAudio}
                onClick={() => { if (hasAudio) onSeek(start) }}
                className="w-full text-left rounded-[9px] px-2.5 py-2 text-[13px] leading-relaxed disabled:cursor-default transition-colors"
                style={
                  isCurrent
                    ? { background: 'var(--raised-2)', border: '1px solid var(--edge-bold)' }
                    : { border: '1px solid transparent' }
                }
              >
                <span
                  className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] mr-2"
                  style={{ color: isCurrent ? 'var(--txt)' : 'var(--mut)' }}
                >
                  {turn.speaker?.trim() || turn.who?.trim() || 'Host'}
                </span>
                <span style={{ color: 'var(--txt)' }}>{turn.line}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default ListenEpisodePage
