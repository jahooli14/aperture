/**
 * Voice Input Component
 * Records audio and transcribes using Web Speech API (web) or Capacitor Voice Recorder (native)
 */

import { useEffect, useState } from 'react'
import { Mic, Square, Loader2, RotateCcw } from 'lucide-react'
import { Button } from './ui/button'
import { useMediaRecorderVoice } from '../hooks/useMediaRecorderVoice'

interface VoiceInputProps {
  onTranscript: (text: string) => void
  onError?: (message: string) => void
  maxDuration?: number // seconds
  autoSubmit?: boolean
  autoStart?: boolean // Auto-start recording when component mounts
  shouldStop?: boolean // Externally signal to stop recording
  /** 'icon' collapses the resting state to a single mic button so voice can
   *  live INSIDE a text field rather than above it as a second full-width
   *  button competing with the screen's real action. Recording and
   *  processing still take over the full block — you need the timer and the
   *  transcript then. */
  variant?: 'block' | 'icon'
  /** Fires whenever "actively capturing something" (recording or
   *  transcribing) changes. For a parent with its own timer or auto-advance
   *  logic -- a countdown that fires while someone is mid-sentence isn't a
   *  ritual, it's a trap, and "there's unsent text" isn't the only shape
   *  "busy" can take here. */
  onRecordingChange?: (active: boolean) => void
}

export function VoiceInput({
  onTranscript,
  onError,
  maxDuration = 30,
  autoSubmit = false,
  autoStart = false,
  shouldStop = false,
  variant = 'block',
  onRecordingChange,
}: VoiceInputProps) {
  const {
    isRecording,
    transcript,
    timeLeft,
    isProcessing,
    isSupported,
    error,
    canRetry,
    audioLevels,
    silentWarning,
    retry,
    toggleRecording,
    startRecording,
    stopRecording
  } = useMediaRecorderVoice({
    onTranscript,
    onError,
    maxDuration,
    autoSubmit
  })

  // Auto-start recording if requested
  useEffect(() => {
    if (autoStart && !isRecording && !isProcessing && isSupported) {
      console.log('[VoiceInput] Auto-starting recording...')
      // Small delay to ensure component is fully mounted and modal animation complete
      const timer = setTimeout(() => {
        console.log('[VoiceInput] Calling startRecording()')
        startRecording().catch(err => {
          console.error('[VoiceInput] Auto-start failed:', err)
        })
      }, 50) // Reduced from 200ms to minimize "start cutoff"
      return () => clearTimeout(timer)
    }
  }, [autoStart, isSupported]) // Reduced dependencies to prevent re-triggers

  // Tell the parent whenever "actively capturing something" changes, so it
  // can hold off a countdown or auto-advance without duplicating this
  // hook's internal state. Cleared on unmount too -- switching away from
  // voice mid-recording must not leave the parent thinking it's still busy.
  useEffect(() => {
    onRecordingChange?.(isRecording || isProcessing || canRetry)
    return () => onRecordingChange?.(false)
  }, [isRecording, isProcessing, canRetry, onRecordingChange])

  // Stop recording if externally requested
  useEffect(() => {
    if (shouldStop && isRecording) {
      console.log('[VoiceInput] Stop requested via shouldStop prop')
      stopRecording()
    }
  }, [shouldStop, isRecording, stopRecording])

  // Unmount cleanup (releasing mic, timer, and MediaRecorder without transcribing)
  // is handled directly inside useMediaRecorderVoice's mount/unmount effect.
  // Calling stopRecording() from an effect keyed on [isRecording] would fire on
  // every true -> false transition and race with the in-flight stopRecording().

  // Recording progress: elapsed counts up, the bar fills toward the cap, and
  // both turn amber in the final 15s so the auto-stop isn't a surprise.
  const elapsed = Math.max(0, maxDuration - timeLeft)
  const progressPct = maxDuration > 0 ? Math.min(100, (elapsed / maxDuration) * 100) : 0
  // Amber means "time is running out", so it can't be on for the whole
  // recording. A flat 15s threshold was: the window prompt caps at 10s, so
  // it opened amber and stayed amber, and the 30s reshape spent half its
  // life warning. It's the last quarter now, and never more than 15s.
  const lowTime = timeLeft <= Math.min(15, Math.max(2, maxDuration * 0.25))
  // Matches the app's existing amber (FocusSession blocker, priority star).
  // The chrome is cyan-only, so amber is reserved for "time running out".
  const WARN_COLOR = 'rgb(245, 158, 11)'
  const fmtTime = (s: number) => {
    const total = Math.max(0, Math.floor(s))
    const m = Math.floor(total / 60)
    const sec = total % 60
    return `${m}:${sec.toString().padStart(2, '0')}`
  }

  if (!isSupported && variant === 'icon') return null

  if (!isSupported) {
    return (
      <div className="p-6 text-center glass-card">
        <Mic className="h-10 w-10 mx-auto mb-4 text-brand-text-secondary opacity-75" />
        <p className="text-brand-primary font-medium mb-1">Recording unsupported</p>
        <p className="text-sm text-[var(--mut)]">
          Your browser doesn't support voice recording. Try using Chrome, Firefox or a recent Safari.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* Active-recording panel: a big count-up timer is the hero, with a
          progress bar filling toward the cap and an explicit "time left" so
          you always know how much you've used and how much remains. */}
      {isRecording && !isProcessing && (
        <div className="rounded-2xl px-5 py-4" style={{ background: 'var(--raised)' }}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              {/* Pulsing live dot */}
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75 animate-ping" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
              </span>
              <span className="meta-caps">Recording</span>
            </div>
            <span
              className="text-sm font-medium tabular-nums"
              style={{ color: lowTime ? WARN_COLOR : 'var(--brand-text-secondary)' }}
            >
              {fmtTime(timeLeft)} left
            </span>
          </div>

          {/* Hero: elapsed time, counting up. Serif + light matches the app's
              display-number convention (e.g. the Power Hour focus timer). */}
          <div
            className="text-center font-serif font-light tabular-nums leading-none mb-3"
            style={{ fontSize: '2.75rem', color: 'var(--brand-text-primary)' }}
          >
            {fmtTime(elapsed)}
          </div>

          {/* Live Dictaphone VU meter — confirms mic input in real time */}
          {audioLevels.length > 0 && (
            <div
              className="flex items-end justify-center gap-1 h-7 mb-3"
              aria-hidden="true"
            >
              {audioLevels.map((lvl, idx) => {
                const heightPct = Math.round(Math.max(14, Math.min(100, lvl * 100)))
                const isActiveBar = lvl > 0.14
                return (
                  <span
                    key={idx}
                    className="w-1.5 rounded-full transition-[height] duration-75 motion-reduce:transition-none"
                    style={{
                      height: `${heightPct}%`,
                      background: isActiveBar ? 'var(--peach)' : 'var(--edge-bold)',
                      border: isActiveBar ? '1px solid var(--ink)' : 'none',
                    }}
                  />
                )
              })}
            </div>
          )}

          {silentWarning && (
            <p
              className="text-center text-[12px] font-medium mb-2.5"
              style={{ color: WARN_COLOR }}
              role="status"
            >
              Not hearing anything yet — check your mic.
            </p>
          )}

          {/* Progress toward the cap */}
          <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--raised-2)' }}>
            <div
              className="h-full rounded-full transition-[width] duration-1000 ease-linear"
              style={{
                width: `${progressPct}%`,
                background: lowTime ? WARN_COLOR : 'var(--peach)',
              }}
            />
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-[var(--brand-text-secondary)]">
            <span>0:00</span>
            <span>{fmtTime(maxDuration)}</span>
          </div>
        </div>
      )}

      {/* Icon variant at rest: one mic button, sized to sit inside a field.
          It swaps back to the full block the moment recording or
          transcribing starts, because those states genuinely need the
          timer and the transcript. */}
      {variant === 'icon' && !isRecording && !isProcessing && !canRetry ? (
        <button
          type="button"
          onClick={toggleRecording}
          aria-label="Tap to talk"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center transition-opacity hover:opacity-100"
          style={{ color: 'var(--brand-text-secondary)' }}
        >
          <Mic className="h-4 w-4" />
        </button>
      ) : (
      <Button
        type="button"
        onClick={canRetry ? retry : toggleRecording}
        disabled={isProcessing}
        className="w-full h-14 rounded-2xl flex items-center justify-center gap-3 text-[16px] font-bold hover:brightness-105"
        style={{ background: 'var(--peach)', color: 'var(--ink)' }}
      >
        {isProcessing ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" />
            Transcribing your note…
          </>
        ) : canRetry ? (
          <>
            <RotateCcw className="h-5 w-5" />
            Try again
          </>
        ) : isRecording ? (
          <>
            <Square className="h-5 w-5" />
            Stop Recording
          </>
        ) : (
          <>
            <Mic className="h-5 w-5" />
            Tap to talk
          </>
        )}
      </Button>
      )}

      {/* Processing: a calm moving rule so the wait reads as deliberate work,
          not a frozen spinner. */}
      {isProcessing && (
        <div className="h-[2px] w-full overflow-hidden rounded-full" style={{ background: 'var(--raised-2)' }}>
          <div
            className="h-full w-1/3 rounded-full animate-voice-progress"
            style={{ background: 'var(--peach)' }}
          />
        </div>
      )}

      {/* Recording failed (non-network) — the audio is kept; the button above
          becomes a one-tap retry. Explain in plain English. */}
      {error && !isProcessing && (
        <p className="text-[13px] text-center text-[var(--brand-text-secondary)] opacity-90 leading-relaxed">
          {error}
        </p>
      )}

      {/* In a field the words are already in the box, so quoting them again just covers it. */}
      {transcript && !isProcessing && variant !== 'icon' && (
        <div className="p-4 bg-[var(--raised)] rounded-xl">
          <p className="text-sm text-[var(--brand-text-secondary)] italic leading-relaxed">
            "{transcript}"
          </p>
        </div>
      )}
    </div>
  )
}

/** The mic that sits inside a text field. At rest it tucks into the corner;
 *  while recording or transcribing it drops into normal flow under the field,
 *  because the timer and stop button need room and used to be painted on top
 *  of the text. Must be a child of a `relative` wrapper around the field. */
export function InFieldMic({ onTranscript, maxDuration = 60, autoStart }: { onTranscript: (text: string) => void; maxDuration?: number; autoStart?: boolean }) {
  const [active, setActive] = useState(false)
  return (
    <div className={active ? 'mt-3' : 'absolute right-2 bottom-2'}>
      <VoiceInput variant="icon" autoStart={autoStart} onTranscript={onTranscript} maxDuration={maxDuration} onRecordingChange={setActive} />
    </div>
  )
}
