/**
 * Calm, hands-off Pram-Walk Audio Mode for a Venn Podcast episode.
 *
 * Built for pushing a pram with one hand:
 * - Oversized transport controls (72px Play/Pause, -15s / +15s, speed pill)
 * - Soft live caption of what Ana or Cal is saying right now
 * - Giant 1-thumb "Catch a thought" mic dock: tap once to auto-pause and speak,
 *   tap again to transcribe, save straight to the project/notes, and auto-resume.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Bookmark, Check, Loader2, Mic, Pause, Play, RotateCcw, RotateCw, Square, X } from 'lucide-react'
import { formatDuration, type VennEpisode, type VennTranscriptTurn } from '../../lib/vennPodcast'
import { usePodcastPlayerStore } from '../../stores/usePodcastPlayerStore'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { useProjectStore } from '../../stores/useProjectStore'
import { useMediaRecorderVoice } from '../../hooks/useMediaRecorderVoice'
import { haptic } from '../../utils/haptics'

type TimedTurn = VennTranscriptTurn & { start_sec?: number }

function speakerName(turn: TimedTurn): string {
  return turn.speaker?.trim() || turn.who?.trim() || 'Host'
}

function findActiveTurn(turns: TimedTurn[], currentSec: number, totalDur: number): TimedTurn | null {
  if (!turns.length || currentSec < 0) return null
  const hasRealStarts = turns.some(t => typeof t.start_sec === 'number' && Number.isFinite(t.start_sec))
  let starts: number[]
  if (hasRealStarts) {
    starts = turns.map((t, i) => (typeof t.start_sec === 'number' ? t.start_sec : i * 5))
  } else {
    const weights = turns.map(t => Math.max(1, t.line.trim().split(/\s+/).filter(Boolean).length))
    const sum = weights.reduce((a, b) => a + b, 0) || 1
    let acc = 0
    starts = weights.map(w => {
      const s = (acc / sum) * totalDur
      acc += w
      return s
    })
  }
  let idx = 0
  for (let i = 0; i < starts.length; i++) {
    if (starts[i] <= currentSec + 0.25) idx = i
    else break
  }
  return turns[idx] ?? null
}

export function WalkPlayerOverlay({
  episode,
  carryProject,
  activeTurn,
  current,
  totalDur,
  nextUnlistened,
  onClose,
}: {
  episode: VennEpisode
  carryProject: { id: string; title: string } | null
  activeTurn: TimedTurn | null
  current: number
  totalDur: number
  nextUnlistened?: VennEpisode | null
  onClose: () => void
}) {
  const activeEpisode = usePodcastPlayerStore(s => s.episode)
  const storeIsPlaying = usePodcastPlayerStore(s => s.isPlaying)
  const storeCurrentTime = usePodcastPlayerStore(s => s.currentTime)
  const storeDuration = usePodcastPlayerStore(s => s.duration)
  const playbackRate = usePodcastPlayerStore(s => s.playbackRate)
  const justFinishedEpisodeId = usePodcastPlayerStore(s => s.justFinishedEpisodeId)
  const toggleEpisode = usePodcastPlayerStore(s => s.toggleEpisode)
  const playEpisode = usePodcastPlayerStore(s => s.playEpisode)
  const pause = usePodcastPlayerStore(s => s.pause)
  const seekTo = usePodcastPlayerStore(s => s.seekTo)
  const skipBy = usePodcastPlayerStore(s => s.skipBy)
  const cyclePlaybackRate = usePodcastPlayerStore(s => s.cyclePlaybackRate)
  const allProjects = useProjectStore(s => s.allProjects)

  // If Walk Mode auto-advances to the next unlistened episode, follow the active store episode
  // instead of staying stuck displaying the previous episode's title/transcript/timer.
  const switchedEpisode = Boolean(activeEpisode && activeEpisode.id !== episode.id)
  const displayEpisode = switchedEpisode && activeEpisode ? activeEpisode : episode
  const displayCarryProject = useMemo(() => {
    if (!switchedEpisode) return carryProject
    if (!displayEpisode.project_id) return null
    const found = (allProjects ?? []).find(p => p.id === displayEpisode.project_id)
    return found ? { id: found.id, title: found.title } : null
  }, [switchedEpisode, carryProject, displayEpisode.project_id, allProjects])

  const isActive = activeEpisode?.id === displayEpisode.id
  const playing = isActive && storeIsPlaying
  const displayCurrent = switchedEpisode ? storeCurrentTime : current
  const displayTotalDur = switchedEpisode ? (storeDuration || displayEpisode.seconds || 0) : totalDur
  const displayActiveTurn = useMemo(() => {
    if (!switchedEpisode) return activeTurn
    const turns = (displayEpisode.script?.turns ?? []) as TimedTurn[]
    return findActiveTurn(turns, displayCurrent, displayTotalDur)
  }, [switchedEpisode, activeTurn, displayEpisode.script?.turns, displayCurrent, displayTotalDur])
  const progress = displayTotalDur > 0 ? Math.min(100, (displayCurrent / displayTotalDur) * 100) : 0

  const wasPlayingBeforeMicRef = useRef(false)
  const bannerTimerRef = useRef<number | null>(null)
  const [savingNote, setSavingNote] = useState(false)
  const [clipping, setClipping] = useState(false)
  const [savedBanner, setSavedBanner] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedCount, setSavedCount] = useState(0)
  const [advanceCancelled, setAdvanceCancelled] = useState(false)

  const showBanner = (msg: string, ms = 3000) => {
    if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current)
    setSaveError(null)
    setSavedBanner(msg)
    bannerTimerRef.current = window.setTimeout(() => {
      setSavedBanner(null)
      bannerTimerRef.current = null
    }, ms)
  }

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current)
    }
  }, [])

  useEffect(() => {
    setAdvanceCancelled(false)
  }, [displayEpisode.id])

  const handleSilentClip = async () => {
    if (clipping) return
    setClipping(true)
    setSaveError(null)
    haptic.light()
    try {
      const epTitle = displayEpisode.title ?? 'Venn episode'
      const stamp = formatDuration(displayCurrent)
      const body = displayActiveTurn
        ? `“${displayActiveTurn.line}” — ${speakerName(displayActiveTurn)} (${stamp})`
        : `Clip from “${epTitle}” at ${stamp}`
      await useMemoryStore.getState().createMemory({
        title: `Clip from “${epTitle}” (${stamp})`,
        body,
        memory_type: 'quick-note',
        source_reference: displayCarryProject
          ? { type: 'project', id: displayCarryProject.id, title: epTitle.slice(0, 500) }
          : { type: 'episode', id: displayEpisode.id, title: epTitle.slice(0, 500) },
        tags: ['podcast-clip', `podcast-ep:${displayEpisode.id}`],
      })
      if (displayCarryProject) {
        window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: displayCarryProject.id } }))
      }
      setSavedCount(c => c + 1)
      showBanner('Clipped line', 2800)
    } catch {
      setSaveError("Couldn't save clip — check connection and try again.")
    } finally {
      setClipping(false)
    }
  }

  const resumeIfNeeded = () => {
    if (wasPlayingBeforeMicRef.current) {
      wasPlayingBeforeMicRef.current = false
      const st = usePodcastPlayerStore.getState()
      if (!st.isPlaying) {
        st.toggleEpisode(displayEpisode)
      }
    }
  }

  const voice = useMediaRecorderVoice({
    maxDuration: 90,
    onTranscript: async (text) => {
      const cleaned = text.trim()
      if (!cleaned) {
        resumeIfNeeded()
        return
      }
      setSavingNote(true)
      setSaveError(null)
      try {
        const stamp = formatDuration(displayCurrent)
        await useMemoryStore.getState().createMemory({
          title: displayCarryProject
            ? `Walk note on ${displayCarryProject.title}`
            : `Walk note from "${displayEpisode.title ?? 'Venn episode'}" (${stamp})`,
          body: cleaned,
          memory_type: 'quick-note',
          source_reference: displayCarryProject
            ? {
                type: 'project',
                id: displayCarryProject.id,
                title: (displayEpisode.title ?? displayCarryProject.title).slice(0, 500),
              }
            : {
                type: 'episode',
                id: displayEpisode.id,
                title: (displayEpisode.title ?? 'Venn episode').slice(0, 500),
              },
          tags: [
            'walk-note',
            `podcast-ep:${displayEpisode.id}`,
            ...displayEpisode.threads
              .slice(0, 3)
              .map(t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)),
          ],
        })
        if (displayCarryProject) {
          window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: displayCarryProject.id } }))
        }
        haptic.light()
        setSavedCount(c => c + 1)
        showBanner(displayCarryProject ? `Saved to ${displayCarryProject.title}` : 'Saved to your notes', 3500)
      } catch {
        setSaveError("Couldn't save that note — check your connection and try again.")
      } finally {
        setSavingNote(false)
        resumeIfNeeded()
      }
    },
    onError: () => {
      wasPlayingBeforeMicRef.current = false
    },
  })

  // Continuous walk queue: auto-advance after 5s when another unlistened episode is ready
  // (paused while recording or saving a voice note).
  const shouldAutoAdvance =
    !advanceCancelled &&
    !voice.isRecording &&
    !voice.isProcessing &&
    !savingNote &&
    Boolean(nextUnlistened && nextUnlistened.id !== displayEpisode.id) &&
    justFinishedEpisodeId === displayEpisode.id

  useEffect(() => {
    if (!shouldAutoAdvance || !nextUnlistened) return
    const timer = window.setTimeout(() => {
      playEpisode(nextUnlistened)
    }, 5000)
    return () => window.clearTimeout(timer)
  }, [shouldAutoAdvance, nextUnlistened, playEpisode])

  // Lock body scroll while Walk Mode is open; Escape closes.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !voice.isRecording) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose, voice.isRecording])

  const handleMicPress = () => {
    haptic.light()
    if (voice.isRecording) {
      voice.stopRecording()
      return
    }
    if (voice.isProcessing || savingNote) return
    wasPlayingBeforeMicRef.current = playing
    if (playing) pause()
    voice.clearError()
    void voice.startRecording()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Walk mode player"
      className="fixed inset-0 z-50 flex flex-col justify-between px-5 pt-5 pb-7 sm:px-8"
      style={{ background: 'var(--brand-bg)', color: 'var(--txt)' }}
    >
      {/* Top bar */}
      <div className="flex items-center justify-between gap-3 max-w-lg w-full mx-auto">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="inline-block w-2.5 h-2.5 rounded-full flex-shrink-0"
            style={{
              background: playing ? 'var(--peach)' : 'var(--edge-bold)',
              boxShadow: playing ? '0 0 0 4px rgba(255, 198, 165, 0.35)' : undefined,
            }}
          />
          <span className="font-mono text-[11px] uppercase tracking-[0.14em]" style={{ color: 'var(--mut)' }}>
            Walk mode {savedCount > 0 ? `· ${savedCount} caught` : ''}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={voice.isRecording}
          aria-label="Close walk mode"
          className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-colors hover:bg-[var(--raised)] disabled:opacity-40"
          style={{ border: '1px solid var(--edge-bold)', color: 'var(--txt)' }}
        >
          <X size={20} />
        </button>
      </div>

      {/* Center calm visual & live spoken caption */}
      <div className="flex-1 flex flex-col items-center justify-center text-center max-w-lg w-full mx-auto py-6 space-y-5 min-h-0">
        {displayCarryProject && (
          <span
            className="px-3 py-1 rounded-full text-[12px] font-semibold"
            style={{ background: 'var(--raised)', border: '1px solid var(--edge-bold)', color: 'var(--brand-text-secondary)' }}
          >
            {displayCarryProject.title}
          </span>
        )}

        <h2 className="font-display text-[26px] sm:text-[30px] font-bold leading-tight tracking-tight">
          {displayEpisode.title ?? 'Walk episode'}
        </h2>

        {shouldAutoAdvance && nextUnlistened ? (
          <div
            className="w-full rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-left"
            style={{ background: 'var(--raised)', border: '1.5px solid var(--edge-bold)' }}
          >
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[11px] uppercase tracking-[0.12em]" style={{ color: 'var(--mut)' }}>
                Playing next in 5s
              </p>
              <p className="text-[14px] font-semibold truncate" style={{ color: 'var(--txt)' }}>
                {nextUnlistened.title ?? 'Next episode'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAdvanceCancelled(true)}
              className="min-h-[38px] px-3 rounded-full text-[12px] font-semibold flex-shrink-0"
              style={{ border: '1px solid var(--edge-bold)', color: 'var(--txt)' }}
            >
              Cancel
            </button>
          </div>
        ) : savedBanner ? (
          <div
            className="on-pastel inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-[14px] font-bold"
            style={{ background: 'var(--mint)', color: '#11152a', border: '1.5px solid #11152a' }}
          >
            <Check size={16} strokeWidth={2.5} /> {savedBanner}
          </div>
        ) : displayActiveTurn ? (
          <div
            className="w-full rounded-2xl p-4 text-left space-y-1.5"
            style={{ background: 'var(--raised)', border: '1px solid var(--edge)' }}
          >
            <p className="font-mono text-[11px] uppercase tracking-[0.12em]" style={{ color: 'var(--mut)' }}>
              {speakerName(displayActiveTurn)}
            </p>
            <p className="text-[16px] leading-relaxed line-clamp-4" style={{ color: 'var(--txt)' }}>
              {displayActiveTurn.line}
            </p>
          </div>
        ) : displayEpisode.summary ? (
          <p className="text-[15px] leading-relaxed max-w-md" style={{ color: 'var(--brand-text-secondary)' }}>
            {displayEpisode.summary}
          </p>
        ) : null}
      </div>

      {/* Transport + 1-thumb Catch a Thought dock */}
      <div className="max-w-lg w-full mx-auto space-y-6">
        {/* Progress bar */}
        <div className="space-y-1.5">
          <div
            role="progressbar"
            aria-valuenow={Math.round(displayCurrent)}
            aria-valuemax={Math.round(displayTotalDur)}
            onClick={e => {
              if (!displayTotalDur) return
              const rect = e.currentTarget.getBoundingClientRect()
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
              seekTo(ratio * displayTotalDur, displayEpisode)
            }}
            className="h-3 w-full rounded-full overflow-hidden cursor-pointer"
            style={{ background: 'var(--raised-2)', border: '1px solid var(--edge-bold)' }}
          >
            <div
              className="h-full rounded-full transition-[width] duration-200"
              style={{ width: `${progress}%`, background: 'var(--txt)' }}
            />
          </div>
          <div className="flex items-center justify-between font-mono text-[12px] tabular-nums" style={{ color: 'var(--mut)' }}>
            <span>{formatDuration(displayCurrent)}</span>
            <span>{formatDuration(displayTotalDur)}</span>
          </div>
        </div>

        {/* Oversized one-thumb transport */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={cyclePlaybackRate}
            className="min-h-[48px] min-w-[56px] px-3 rounded-full font-mono text-[13px] font-semibold"
            style={{ background: 'var(--raised)', border: '1.5px solid var(--edge-bold)', color: 'var(--txt)' }}
            aria-label={`Playback speed ${playbackRate}x`}
          >
            {playbackRate}×
          </button>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => skipBy(-15, displayEpisode)}
              aria-label="Skip back 15 seconds"
              className="w-14 h-14 rounded-full flex flex-col items-center justify-center transition-colors hover:bg-[var(--raised)]"
              style={{ border: '1px solid var(--edge-bold)', color: 'var(--txt)' }}
            >
              <RotateCcw size={18} />
              <span className="font-mono text-[11px] leading-none mt-0.5" style={{ color: 'var(--mut)' }}>15</span>
            </button>

            <button
              type="button"
              onClick={() => {
                haptic.light()
                toggleEpisode(displayEpisode)
              }}
              aria-label={playing ? 'Pause episode' : 'Play episode'}
              className="on-pastel w-[72px] h-[72px] rounded-full flex items-center justify-center transition-transform active:scale-95"
              style={{
                background: 'var(--peach)',
                color: '#11152a',
                border: '2px solid #11152a',
                boxShadow: 'var(--shadow-offset)',
              }}
            >
              {playing ? <Pause size={28} fill="currentColor" /> : <Play size={28} fill="currentColor" className="ml-1" />}
            </button>

            <button
              type="button"
              onClick={() => skipBy(15, displayEpisode)}
              aria-label="Skip forward 15 seconds"
              className="w-14 h-14 rounded-full flex flex-col items-center justify-center transition-colors hover:bg-[var(--raised)]"
              style={{ border: '1px solid var(--edge-bold)', color: 'var(--txt)' }}
            >
              <RotateCw size={18} />
              <span className="font-mono text-[11px] leading-none mt-0.5" style={{ color: 'var(--mut)' }}>15</span>
            </button>
          </div>

          <button
            type="button"
            disabled={clipping}
            onClick={() => { void handleSilentClip() }}
            aria-label="Bookmark current line"
            className="min-h-[48px] min-w-[56px] px-3 rounded-full inline-flex items-center justify-center gap-1 font-mono text-[12px] font-semibold transition-transform active:scale-95 disabled:opacity-50"
            style={{ background: 'var(--raised)', border: '1.5px solid var(--edge-bold)', color: 'var(--txt)' }}
          >
            {clipping ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Bookmark size={14} aria-hidden />}
            <span>{clipping ? 'Saving…' : 'Clip'}</span>
          </button>
        </div>

        {/* 1-thumb Catch a Thought mic dock */}
        <div className="space-y-2">
          {saveError && (
            <p className="text-[13px] font-medium px-1" style={{ color: 'rgb(var(--color-error-rgb))' }}>
              {saveError}
            </p>
          )}
          {voice.error && (
            <div className="flex items-center justify-between gap-2 text-[13px] px-1" style={{ color: 'var(--brand-text-secondary)' }}>
              <span>{voice.error}</span>
              {voice.canRetry && (
                <button
                  type="button"
                  onClick={() => { void voice.retry() }}
                  className="font-bold underline underline-offset-2 min-h-[36px]"
                  style={{ color: 'var(--txt)' }}
                >
                  Try again
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleMicPress}
            disabled={voice.isProcessing || savingNote}
            className="on-pastel w-full min-h-[64px] px-5 rounded-2xl text-[16px] font-bold flex items-center justify-center gap-3 transition-transform active:scale-[0.98] disabled:opacity-70"
            style={
              voice.isRecording
                ? { background: 'var(--rose)', color: '#11152a', border: '2px solid #11152a', boxShadow: 'var(--shadow-offset)' }
                : voice.isProcessing || savingNote
                  ? { background: 'var(--mint)', color: '#11152a', border: '2px solid #11152a' }
                  : { background: 'var(--butter)', color: '#11152a', border: '2px solid #11152a', boxShadow: 'var(--shadow-offset)' }
            }
          >
            {voice.isRecording ? (
              <>
                <Square size={18} fill="currentColor" />
                <span>Listening… tap to save &amp; resume</span>
              </>
            ) : voice.isProcessing || savingNote ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                <span>Saving your thought…</span>
              </>
            ) : (
              <>
                <Mic size={20} />
                <span>Catch a thought{displayCarryProject ? ` for ${displayCarryProject.title}` : ''}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
