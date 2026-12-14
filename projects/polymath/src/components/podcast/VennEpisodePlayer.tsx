/**
 * Tactile Dictaphone player for a finished Venn Podcast episode.
 * Connected to the global persistent audio store so playback survives
 * navigation. Includes -15s/+15s skip, pointer-drag & keyboard scrubbable
 * waveform, playback speed, collapsible card state, quiet transcript drawer,
 * desktop share fallback, outside-lens badge, project update loop, and
 * 1-tap Talk Back.
 */

import { useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  FileText,
  Headphones,
  Pause,
  PenLine,
  Play,
  RotateCcw,
  RotateCw,
  Share2,
  Trash2,
} from 'lucide-react'
import {
  formatDuration,
  MODE_LABELS,
  readCachedVennAudio,
  type VennEpisode,
} from '../../lib/vennPodcast'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { useProjectStore } from '../../stores/useProjectStore'
import { usePodcastPlayerStore } from '../../stores/usePodcastPlayerStore'
import { useToast } from '../ui/toast'
import { InFieldMic } from '../VoiceInput'
import { UpdateSheet } from '../projects/UpdateSheet'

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
  const { addToast } = useToast()

  const activeEpisode = usePodcastPlayerStore(s => s.episode)
  const storeIsPlaying = usePodcastPlayerStore(s => s.isPlaying)
  const storeCurrentTime = usePodcastPlayerStore(s => s.currentTime)
  const storeDuration = usePodcastPlayerStore(s => s.duration)
  const playbackRate = usePodcastPlayerStore(s => s.playbackRate)
  const persistedEpisodeId = usePodcastPlayerStore(s => s.persistedEpisodeId)
  const persistedTime = usePodcastPlayerStore(s => s.persistedTime)
  const toggleEpisode = usePodcastPlayerStore(s => s.toggleEpisode)
  const seekTo = usePodcastPlayerStore(s => s.seekTo)
  const skipBy = usePodcastPlayerStore(s => s.skipBy)
  const cyclePlaybackRate = usePodcastPlayerStore(s => s.cyclePlaybackRate)

  const isActive = activeEpisode?.id === episode.id
  const playing = isActive && storeIsPlaying
  const current = isActive
    ? storeCurrentTime
    : persistedEpisodeId === episode.id
      ? persistedTime
      : 0
  const totalDur = (isActive && storeDuration > 0 ? storeDuration : episode.seconds) ?? 0
  const hasAudio = Boolean(episode.url) && !episode.audio_expired

  const [expanded, setExpanded] = useState(defaultExpanded)
  const [transcriptOpen, setTranscriptOpen] = useState(false)
  const [talkOpen, setTalkOpen] = useState(false)
  const [talkText, setTalkText] = useState('')
  const [savingTalk, setSavingTalk] = useState(false)
  const [talkSaved, setTalkSaved] = useState(false)
  const [updateOpen, setUpdateOpen] = useState(false)

  const waveformRef = useRef<HTMLDivElement | null>(null)
  const draggingRef = useRef(false)

  // The takeaway is tried on one thing they're making: saying how it went is
  // an Update on that project, not a loose reaction.
  const carryProject = useProjectStore(s =>
    episode.project_id ? (s.allProjects ?? []).find(p => p.id === episode.project_id) ?? null : null,
  )

  const bars = useMemo(() => makeBars(episode.id), [episode.id])
  const transcriptTurns = episode.script?.turns ?? []

  // Send the audio itself (signed links expire in an hour), else copy notes or download on desktop.
  const shareEpisode = async () => {
    const title = episode.title ?? 'A podcast from my notebook'
    const summary = episode.summary ?? ''
    const carry = episode.carry ? `Takeaway: ${episode.carry}` : ''
    const formattedText = [title, summary, carry].filter(Boolean).join('\n\n')

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const audioSrc = (await readCachedVennAudio(episode.id)) ?? episode.url
        if (audioSrc) {
          try {
            const blob = await (await fetch(audioSrc)).blob()
            const safeName = title.replace(/[^\w\s-]/g, '').trim() || 'episode'
            const isMp3 = blob.type.includes('mpeg') || blob.type.includes('mp3') || episode.url?.includes('.mp3')
            const ext = isMp3 ? 'mp3' : 'wav'
            const mime = blob.type || (isMp3 ? 'audio/mpeg' : 'audio/wav')
            const file = new File([blob], `${safeName}.${ext}`, { type: mime })
            if (navigator.canShare?.({ files: [file] })) {
              await navigator.share({ title, text: summary || title, files: [file] })
              return
            }
          } finally {
            if (audioSrc.startsWith('blob:')) URL.revokeObjectURL(audioSrc)
          }
        }
        await navigator.share({ title, text: formattedText })
        return
      } catch (err) {
        // User cancelled native share sheet
        if (err instanceof Error && err.name === 'AbortError') return
      }
    }

    // Desktop fallback: copy title + summary + takeaway to clipboard, or download audio.
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(formattedText)
        addToast({
          title: 'Copied episode notes',
          description: 'Title, summary and takeaway copied to your clipboard.',
          variant: 'success',
        })
        return
      } catch {
        // Fall through to audio download
      }
    }

    if (episode.url) {
      const a = document.createElement('a')
      a.href = episode.url
      const ext = episode.url.includes('.mp3') ? 'mp3' : 'wav'
      a.download = `${(episode.title ?? 'episode').replace(/[^\w\s-]/g, '').trim() || 'episode'}.${ext}`
      a.rel = 'noopener noreferrer'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      addToast({ title: 'Downloading episode audio' })
    }
  }

  const seekFromClientX = (clientX: number) => {
    const el = waveformRef.current
    if (!el || !totalDur) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    seekTo(frac * totalDur, episode)
  }

  const handleWaveformPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasAudio) return
    draggingRef.current = true
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Ignore synthetic events
    }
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
    } catch {
      // Ignore
    }
  }

  const handleWaveformKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!hasAudio || !totalDur) return
    const step = e.shiftKey ? 15 : 5
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      skipBy(-step, episode)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      skipBy(step, episode)
    } else if (e.key === 'Home') {
      e.preventDefault()
      seekTo(0, episode)
    } else if (e.key === 'End') {
      e.preventDefault()
      seekTo(totalDur, episode)
    }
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
        source_reference: {
          type: 'episode',
          id: episode.id,
          title: (episode.carry ?? episode.title ?? 'Venn episode').slice(0, 500),
        },
        tags: [
          'podcast-reaction',
          ...episode.threads
            .slice(0, 3)
            .map(t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)),
        ],
      })
      setTalkText('')
      setTalkSaved(true)
      setTalkOpen(false)
    } finally {
      setSavingTalk(false)
    }
  }

  const progress = totalDur > 0 ? Math.min(1, current / totalDur) : 0
  const modeMeta = MODE_LABELS[episode.mode] ?? MODE_LABELS.venn

  return (
    <article
      className="rounded-[16px] p-4 sm:p-5 space-y-3.5"
      style={{
        background: 'var(--raised)',
        border: '1.5px solid var(--edge-bold)',
        boxShadow: 'var(--shadow-offset)',
      }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          {!expanded && hasAudio && (
            <button
              type="button"
              onClick={() => toggleEpisode(episode)}
              aria-label={playing ? 'Pause episode' : 'Play episode'}
              className="mt-0.5 min-w-[40px] min-h-[40px] w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition-transform active:scale-95"
              style={{
                background: 'var(--txt)',
                color: 'var(--brand-bg)',
              }}
            >
              {playing ? (
                <Pause size={16} fill="currentColor" />
              ) : (
                <Play size={16} fill="currentColor" className="ml-0.5" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded(e => !e)}
            aria-expanded={expanded}
            className="min-w-0 flex-1 text-left space-y-1 rounded-lg py-0.5 transition-opacity"
          >
            <div
              className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em]"
              style={{ color: 'var(--mut)' }}
            >
              <span>{modeMeta.short}</span>
              <span>·</span>
              <span>{episode.length === 'deep' ? 'Deep dive' : 'Quick walk'}</span>
              <span>·</span>
              <span>{relativeDate(episode.created_at)}</span>
              {!expanded && totalDur > 0 && (
                <>
                  <span>·</span>
                  <span className="tabular-nums">{formatDuration(totalDur)}</span>
                </>
              )}
            </div>
            <h3
              className="font-display text-[19px] sm:text-[21px] font-bold leading-snug"
              style={{ color: 'var(--txt)' }}
            >
              {episode.title ?? 'From the middle of your Venn'}
            </h3>
          </button>
        </div>

        <div className="flex items-center flex-shrink-0">
          {(hasAudio || episode.summary || episode.carry) && (
            <button
              type="button"
              onClick={() => {
                void shareEpisode()
              }}
              aria-label="Share episode"
              className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--raised-2)]"
              style={{ color: 'var(--mut)' }}
            >
              <Share2 size={16} />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(episode.id)}
              aria-label="Delete episode"
              className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--raised-2)] flex-shrink-0"
              style={{ color: 'var(--mut)' }}
            >
              <Trash2 size={16} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded(e => !e)}
            aria-label={expanded ? 'Collapse episode' : 'Expand episode'}
            aria-expanded={expanded}
            className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--raised-2)] flex-shrink-0"
            style={{ color: 'var(--mut)' }}
          >
            {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>
        </div>
      </div>

      {expanded && (
        <>
          {/* Connected threads */}
          {episode.threads.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {episode.threads.map((t, idx) => (
                <span
                  key={`${t}-${idx}`}
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-medium"
                  style={{
                    background: 'var(--raised-2)',
                    color: 'var(--txt)',
                    border: '1px solid var(--edge)',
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
          {hasAudio ? (
            <div
              className="rounded-[12px] p-3 space-y-2.5"
              style={{
                background: 'var(--raised-2)',
                border: '1.5px solid var(--edge-bold)',
              }}
            >
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => skipBy(-15, episode)}
                  aria-label="Skip back 15 seconds"
                  className="min-w-[40px] min-h-[40px] rounded-full flex flex-col items-center justify-center flex-shrink-0 transition-colors hover:bg-[var(--raised)]"
                  style={{ color: 'var(--txt)' }}
                >
                  <RotateCcw size={14} aria-hidden />
                  <span className="font-mono text-[9px] leading-none mt-0.5" style={{ color: 'var(--mut)' }}>
                    15
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleEpisode(episode)}
                  aria-label={playing ? 'Pause episode' : 'Play episode'}
                  className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center flex-shrink-0 transition-transform active:scale-95"
                  style={{
                    background: 'var(--txt)',
                    color: 'var(--brand-bg)',
                    boxShadow: 'var(--shadow-offset)',
                  }}
                >
                  {playing ? (
                    <Pause size={18} fill="currentColor" />
                  ) : (
                    <Play size={18} fill="currentColor" className="ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => skipBy(15, episode)}
                  aria-label="Skip forward 15 seconds"
                  className="min-w-[40px] min-h-[40px] rounded-full flex flex-col items-center justify-center flex-shrink-0 transition-colors hover:bg-[var(--raised)]"
                  style={{ color: 'var(--txt)' }}
                >
                  <RotateCw size={14} aria-hidden />
                  <span className="font-mono text-[9px] leading-none mt-0.5" style={{ color: 'var(--mut)' }}>
                    15
                  </span>
                </button>

                <div className="flex-1 min-w-0 px-1">
                  <div
                    ref={waveformRef}
                    role="slider"
                    tabIndex={0}
                    aria-label="Seek audio"
                    aria-valuemin={0}
                    aria-valuemax={Math.round(totalDur)}
                    aria-valuenow={Math.round(current)}
                    aria-valuetext={`${formatDuration(current)} of ${formatDuration(totalDur)}`}
                    onPointerDown={handleWaveformPointerDown}
                    onPointerMove={handleWaveformPointerMove}
                    onPointerUp={handleWaveformPointerUp}
                    onPointerCancel={handleWaveformPointerUp}
                    onKeyDown={handleWaveformKeyDown}
                    className="flex items-end gap-[2.5px] h-10 py-1 cursor-pointer select-none touch-none rounded-md"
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
                    className="flex items-center justify-between mt-0.5 font-mono text-[11px] tabular-nums"
                    style={{ color: 'var(--mut)' }}
                  >
                    <span>{formatDuration(current)}</span>
                    <span>{formatDuration(totalDur)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={cyclePlaybackRate}
                  className="min-h-[40px] min-w-[44px] px-2.5 rounded-full font-mono text-[11px] font-semibold flex-shrink-0 transition-colors hover:bg-[var(--raised)]"
                  style={{
                    border: '1.5px solid var(--edge-bold)',
                    background: 'var(--raised)',
                    color: 'var(--txt)',
                  }}
                  aria-label={`Change playback speed, currently ${playbackRate}x`}
                >
                  {playbackRate}×
                </button>
              </div>
            </div>
          ) : (
            <div
              className="rounded-[12px] px-3.5 py-2.5 flex items-center gap-2 text-[13px]"
              style={{
                background: 'var(--raised-2)',
                border: '1px solid var(--edge)',
                color: 'var(--mut)',
              }}
            >
              <Headphones size={15} className="flex-shrink-0" />
              <span>Audio archived to save storage — notes and takeaway kept below.</span>
            </div>
          )}

          {/* Outside lens */}
          {episode.outside_lens && (
            <div
              className="flex items-start gap-2 text-[13px] leading-snug"
              style={{ color: 'var(--brand-text-secondary)' }}
            >
              <Compass size={14} className="mt-0.5 flex-shrink-0" style={{ color: 'var(--mut)' }} />
              <span>
                <strong className="font-semibold" style={{ color: 'var(--txt)' }}>
                  Outside lens:
                </strong>{' '}
                {episode.outside_lens}
              </span>
            </div>
          )}

          {/* Quiet expandable Transcript drawer */}
          {transcriptTurns.length > 0 && (
            <div
              className="rounded-[12px] overflow-hidden"
              style={{
                background: 'var(--raised-2)',
                border: '1px solid var(--edge)',
              }}
            >
              <button
                type="button"
                onClick={() => setTranscriptOpen(o => !o)}
                aria-expanded={transcriptOpen}
                className="w-full min-h-[40px] px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors hover:bg-[var(--raised)]"
              >
                <span
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.1em]"
                  style={{ color: 'var(--mut)' }}
                >
                  <FileText size={13} aria-hidden />
                  Transcript · {transcriptTurns.length} lines
                </span>
                <span style={{ color: 'var(--mut)' }}>
                  {transcriptOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </span>
              </button>
              {transcriptOpen && (
                <div
                  className="px-3 pb-3 pt-2 max-h-72 overflow-y-auto space-y-2.5 border-t"
                  style={{ borderColor: 'var(--edge)' }}
                >
                  {transcriptTurns.map((turn, i) => {
                    const who = turn.who ?? turn.speaker ?? 'Host'
                    return (
                      <div key={i} className="text-[13px] leading-relaxed">
                        <span
                          className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] mr-2"
                          style={{ color: 'var(--mut)' }}
                        >
                          {who}
                        </span>
                        <span style={{ color: 'var(--txt)' }}>{turn.line}</span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Live experiment / carry line + Talk back */}
          {episode.carry && (
            <div
              className="rounded-[12px] p-3 space-y-2"
              style={{
                background: 'var(--raised-2)',
                border: '1px dashed var(--edge-bold)',
              }}
            >
              <p
                className="font-mono text-[10px] uppercase tracking-[0.12em]"
                style={{ color: 'var(--mut)' }}
              >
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
                    className="inline-flex items-center gap-1.5 min-h-[40px] text-[13px] font-semibold px-3.5 py-2 rounded-full transition-colors hover:bg-[var(--raised-2)]"
                    style={{
                      border: '1.5px solid var(--edge-bold)',
                      background: 'var(--raised)',
                      color: 'var(--txt)',
                    }}
                  >
                    <PenLine size={13} /> Tried it? Say how it went
                  </button>
                ) : talkSaved ? (
                  <span
                    className="inline-flex items-center gap-1.5 text-[12px] font-medium"
                    style={{ color: 'rgb(var(--color-success-rgb))' }}
                  >
                    <Check size={14} /> Saved to your thoughts — future episodes will build on it
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTalkOpen(o => !o)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] text-[12px] font-semibold px-3.5 py-2 rounded-full transition-colors hover:bg-[var(--raised-2)]"
                    style={{
                      border: '1.5px solid var(--edge-bold)',
                      background: 'var(--raised)',
                      color: 'var(--txt)',
                    }}
                  >
                    <PenLine size={12} /> {talkOpen ? 'Close reply' : 'Talk back'}
                  </button>
                )}
              </div>

              {updateOpen && carryProject && (
                <UpdateSheet project={carryProject} onClose={() => setUpdateOpen(false)} />
              )}

              {!carryProject && talkOpen && !talkSaved && (
                <div className="pt-1 space-y-2">
                  <div className="relative">
                    <textarea
                      value={talkText}
                      onChange={e => setTalkText(e.target.value)}
                      rows={2}
                      placeholder="Push back on Ana & Cal, or jot what this sparked…"
                      className="w-full rounded-[10px] px-3 py-2 pr-11 text-[14px] focus:outline-none"
                      style={{
                        background: 'var(--brand-bg)',
                        border: '1.5px solid var(--edge-bold)',
                        color: 'var(--txt)',
                      }}
                    />
                    <div className="absolute right-2 bottom-2">
                      <InFieldMic
                        onTranscript={t => setTalkText(prev => (prev ? `${prev} ${t}` : t))}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!talkText.trim() || savingTalk}
                      onClick={() => {
                        void handleSaveTalkBack()
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-full text-[12px] font-semibold disabled:opacity-40 transition-transform active:scale-95"
                      style={{
                        background: 'var(--txt)',
                        color: 'var(--brand-bg)',
                      }}
                    >
                      {savingTalk ? 'Saving…' : 'Save reaction'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </article>
  )
}
