/**
 * Tactile Dictaphone player for a finished Venn Podcast episode.
 * Includes scrubbable waveform bars, playback speed, Media Session lock-screen
 * controls, offline audio caching, outside-lens badge, and 1-tap Talk Back.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Compass, Headphones, Pause, PenLine, Play, Share2, Trash2 } from 'lucide-react'
import {
  cacheVennAudio,
  formatDuration,
  MODE_LABELS,
  readCachedVennAudio,
  type VennEpisode,
} from '../../lib/vennPodcast'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { useProjectStore } from '../../stores/useProjectStore'
import { InFieldMic } from '../VoiceInput'
import { UpdateSheet } from '../projects/UpdateSheet'

const SPEEDS = [1, 1.25, 1.5] as const
const BAR_COUNT = 38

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

function relativeDate(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days}d ago`
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export function VennEpisodePlayer({
  episode,
  onDelete,
  defaultExpanded = false,
}: {
  episode: VennEpisode
  onDelete?: (id: string) => void
  defaultExpanded?: boolean
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [src, setSrc] = useState<string | null>(episode.url)

  // Send the audio itself (signed links expire in an hour), else the words.
  const shareEpisode = async () => {
    if (!src || typeof navigator === 'undefined' || !navigator.share) return
    const title = episode.title ?? 'A podcast from my notebook'
    const text = episode.summary ?? title
    try {
      const blob = await (await fetch(src)).blob()
      const file = new File([blob], `${title.replace(/[^\w\s-]/g, '').trim() || 'episode'}.wav`, { type: blob.type || 'audio/wav' })
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title, text, files: [file] })
        return
      }
      await navigator.share({ title, text })
    } catch { /* cancelled or unsupported */ }
  }
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState<number>(episode.seconds ?? 0)
  const [speedIdx, setSpeedIdx] = useState(0)
  const [talkOpen, setTalkOpen] = useState(false)
  const [talkText, setTalkText] = useState('')
  const [savingTalk, setSavingTalk] = useState(false)
  const [talkSaved, setTalkSaved] = useState(false)
  const [updateOpen, setUpdateOpen] = useState(false)
  // The takeaway is tried on one thing they're making: saying how it went is
  // an Update on that project, not a loose reaction.
  const carryProject = useProjectStore(s =>
    episode.project_id ? (s.allProjects ?? []).find(p => p.id === episode.project_id) ?? null : null,
  )

  const bars = useMemo(() => makeBars(episode.id), [episode.id])
  const rate = SPEEDS[speedIdx]

  useEffect(() => {
    let active = true
    let objectUrl: string | null = null
    ;(async () => {
      const cached = await readCachedVennAudio(episode.id)
      if (!active) {
        if (cached) URL.revokeObjectURL(cached)
        return
      }
      if (cached) {
        objectUrl = cached
        setSrc(cached)
        return
      }
      setSrc(episode.url)
      if (episode.url) {
        const saved = await cacheVennAudio(episode.id, episode.url)
        if (!active) {
          if (saved) URL.revokeObjectURL(saved)
          return
        }
        if (saved) {
          objectUrl = saved
          // Swap in blob URL once cached if not mid-playback
          if (!audioRef.current || audioRef.current.paused) {
            setSrc(saved)
          }
        }
      }
    })()
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [episode.id, episode.url])

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate
  }, [rate])

  const syncMediaSession = () => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: episode.title ?? 'Venn Podcast',
        artist: 'Ana & Cal · Aperture',
        album: MODE_LABELS[episode.mode]?.label ?? 'Venn Podcast',
      })
      navigator.mediaSession.setActionHandler('play', () => { void audioRef.current?.play() })
      navigator.mediaSession.setActionHandler('pause', () => { audioRef.current?.pause() })
      navigator.mediaSession.setActionHandler('seekbackward', () => {
        if (audioRef.current) audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 15)
      })
      navigator.mediaSession.setActionHandler('seekforward', () => {
        if (audioRef.current) audioRef.current.currentTime = Math.min(duration || 999, audioRef.current.currentTime + 15)
      })
    } catch { /* ignore unsupported browsers */ }
  }

  const togglePlay = () => {
    const el = audioRef.current
    if (!el || !src) return
    if (el.paused) {
      el.playbackRate = rate
      syncMediaSession()
      void el.play().catch(() => {})
    } else {
      el.pause()
    }
  }

  const scrub = (index: number) => {
    const el = audioRef.current
    const total = (el && Number.isFinite(el.duration) && el.duration > 0) ? el.duration : duration
    if (!el || !total) return
    const target = ((index + 0.5) / BAR_COUNT) * total
    el.currentTime = target
    setCurrent(target)
  }

  const handleSaveTalkBack = async () => {
    const trimmed = talkText.trim()
    if (!trimmed || savingTalk) return
    setSavingTalk(true)
    try {
      await useMemoryStore.getState().createMemory({
        title: `Reaction to "${episode.title ?? 'Venn episode'}"`,
        // Only their words go in the body: the app's carry line rides in
        // source_reference, so no take can quote it back as theirs.
        body: trimmed,
        source_reference: { type: 'episode', id: episode.id, title: (episode.carry ?? episode.title ?? 'Venn episode').slice(0, 500) },
        tags: ['podcast-reaction', ...episode.threads.slice(0, 3).map(t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28))],
      })
      setTalkText('')
      setTalkSaved(true)
      setTalkOpen(false)
    } finally {
      setSavingTalk(false)
    }
  }

  const totalDur = duration || episode.seconds || 0
  const progress = totalDur > 0 ? Math.min(1, current / totalDur) : 0
  const modeMeta = MODE_LABELS[episode.mode] ?? MODE_LABELS.venn

  return (
    <article
      className="rounded-[16px] p-4 sm:p-5 space-y-3.5"
      style={{
        background: 'var(--raised)',
        border: '1.5px solid var(--ink)',
        boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.28)',
      }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em]" style={{ color: 'var(--mut)' }}>
            <span>{modeMeta.short}</span>
            <span>·</span>
            <span>{episode.length === 'deep' ? 'Deep dive' : 'Quick walk'}</span>
            <span>·</span>
            <span>{relativeDate(episode.created_at)}</span>
          </div>
          <h3 className="font-display text-[19px] sm:text-[21px] font-bold leading-snug" style={{ color: 'var(--txt)' }}>
            {episode.title ?? 'From the middle of your Venn'}
          </h3>
        </div>
        <div className="flex items-center flex-shrink-0">
        {src && (
          <button
            type="button"
            onClick={() => { void shareEpisode() }}
            aria-label="Send to a friend"
            className="p-2 rounded-lg text-[var(--mut)] hover:text-[var(--txt)] hover:bg-black/5 transition-colors"
          >
            <Share2 size={15} />
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            onClick={() => onDelete(episode.id)}
            aria-label="Delete episode"
            className="p-2 rounded-lg text-[var(--mut)] hover:text-[#b42318] hover:bg-black/5 transition-colors flex-shrink-0"
          >
            <Trash2 size={15} />
          </button>
        )}
        </div>
      </div>

      {/* Connected threads */}
      {episode.threads.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {episode.threads.map((t, idx) => (
            <span
              key={`${t}-${idx}`}
              className="px-2.5 py-0.5 rounded-full text-[11px] font-medium"
              style={{
                background: 'rgba(17, 21, 42, 0.06)',
                color: 'var(--txt)',
                border: '1px solid rgba(17, 21, 42, 0.14)',
              }}
            >
              {t}
            </span>
          ))}
        </div>
      )}

      {episode.summary && (
        <p className="text-[14px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
          {episode.summary}
        </p>
      )}

      {/* Tactile Dictaphone Player */}
      {src ? (
        <div
          className="rounded-[12px] p-3 space-y-2.5"
          style={{
            background: '#f5efe2',
            border: '1.5px solid rgba(17, 21, 42, 0.22)',
          }}
        >
          <audio
            ref={audioRef}
            src={src}
            preload="metadata"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onTimeUpdate={e => setCurrent(e.currentTarget.currentTime)}
            onLoadedMetadata={e => {
              if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
                setDuration(e.currentTarget.duration)
              }
            }}
          />
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? 'Pause episode' : 'Play episode'}
              className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 transition-transform active:scale-95"
              style={{
                background: '#11152a',
                color: '#fdfaf3',
                boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.28)',
              }}
            >
              {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
            </button>

            <div className="flex-1 min-w-0">
              <div
                className="flex items-end gap-[2.5px] h-9 cursor-pointer select-none"
                role="slider"
                aria-label="Seek audio"
                aria-valuemin={0}
                aria-valuemax={Math.round(totalDur)}
                aria-valuenow={Math.round(current)}
              >
                {bars.map((h, i) => {
                  const filled = i / BAR_COUNT <= progress
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => scrub(i)}
                      aria-label={`Jump to ${Math.round(((i + 0.5) / BAR_COUNT) * 100)}%`}
                      className="flex-1 h-full flex items-end p-0 border-0 bg-transparent"
                    >
                      <span
                        className="w-full rounded-full transition-colors"
                        style={{
                          height: `${h}%`,
                          background: filled ? '#11152a' : 'rgba(17, 21, 42, 0.22)',
                        }}
                      />
                    </button>
                  )
                })}
              </div>
              <div className="flex items-center justify-between mt-1 font-mono text-[11px] tabular-nums" style={{ color: '#343a63' }}>
                <span>{formatDuration(current)}</span>
                <span>{formatDuration(totalDur)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSpeedIdx((speedIdx + 1) % SPEEDS.length)}
              className="px-2.5 py-1.5 rounded-full font-mono text-[11px] font-semibold border border-[#11152a]/25 bg-white/70 text-[#11152a] flex-shrink-0"
              aria-label="Change playback speed"
            >
              {rate}×
            </button>
          </div>
        </div>
      ) : (
        <div
          className="rounded-[12px] px-3.5 py-2.5 flex items-center gap-2 text-[13px]"
          style={{ background: 'rgba(17, 21, 42, 0.04)', color: 'var(--mut)' }}
        >
          <Headphones size={15} />
          <span>Audio archived to save storage — notes and takeaway kept below.</span>
        </div>
      )}

      {/* Outside lens */}
      {episode.outside_lens && (
        <div className="flex items-start gap-2 text-[13px] leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
          <Compass size={14} className="mt-0.5 flex-shrink-0" style={{ color: 'var(--mut)' }} />
          <span><strong className="font-semibold text-[var(--txt)]">Outside lens:</strong> {episode.outside_lens}</span>
        </div>
      )}

      {/* Live experiment / carry line + Talk back */}
      {episode.carry && (
        <div
          className="rounded-[12px] p-3 space-y-2"
          style={{
            background: 'rgba(17, 21, 42, 0.04)',
            border: '1px dashed rgba(17, 21, 42, 0.22)',
          }}
        >
          <p className="font-mono text-[10px] uppercase tracking-[0.12em]" style={{ color: 'var(--mut)' }}>
            {carryProject ? `Try it on ${carryProject.title}` : 'Try or notice on your walk'}
          </p>
          <p className="font-serif text-[15px] leading-snug" style={{ color: 'var(--txt)' }}>
            {episode.carry}
          </p>

          <div className="pt-1 flex items-center gap-2">
            {carryProject ? (
              <button
                type="button"
                onClick={() => setUpdateOpen(true)}
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold px-3 py-1.5 rounded-full border border-[#11152a]/20 bg-[var(--raised)] text-[var(--txt)] hover:bg-black/5"
              >
                <PenLine size={13} /> Tried it? Say how it went
              </button>
            ) : talkSaved ? (
              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-emerald-700">
                <Check size={14} /> Saved to your thoughts — future episodes will build on it
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setTalkOpen(o => !o)}
                className="inline-flex items-center gap-1.5 text-[12px] font-semibold px-2.5 py-1 rounded-full border border-[#11152a]/20 bg-[var(--raised)] text-[var(--txt)] hover:bg-black/5"
              >
                <PenLine size={12} /> {talkOpen ? 'Close reply' : 'Talk back'}
              </button>
            )}
          </div>

          {updateOpen && carryProject && <UpdateSheet project={carryProject} onClose={() => setUpdateOpen(false)} />}

          {!carryProject && talkOpen && !talkSaved && (
            <div className="pt-1 space-y-2">
              <div className="relative">
                <textarea
                  value={talkText}
                  onChange={e => setTalkText(e.target.value)}
                  rows={2}
                  placeholder="Push back on Ana & Cal, or jot what this sparked…"
                  className="w-full rounded-[10px] px-3 py-2 pr-10 text-[14px] bg-white border border-[#11152a]/25 text-[#11152a] focus:outline-none focus:border-[#11152a]"
                />
                <div className="absolute right-2 bottom-2">
                  <InFieldMic onTranscript={t => setTalkText(prev => (prev ? `${prev} ${t}` : t))} />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!talkText.trim() || savingTalk}
                  onClick={() => { void handleSaveTalkBack() }}
                  className="px-3.5 py-1.5 rounded-full text-[12px] font-semibold bg-[#11152a] text-[#fdfaf3] disabled:opacity-40"
                >
                  {savingTalk ? 'Saving…' : 'Save reaction'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  )
}
