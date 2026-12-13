/**
 * Onboarding screen 2: a few thoughts, about anything. Owner, 13 Dec 2026:
 * "the gradual bridge here is feeding it thoughts. Anyone can feed thoughts
 * about anything." A project can feel like a commitment; a thought costs
 * nothing. Each one is saved as an ordinary note, so the very first take can
 * put one of them next to the project they just named.
 */

import { useState } from 'react'
import { Mic, Loader2, Check } from 'lucide-react'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { useMediaRecorderVoice } from '../../hooks/useMediaRecorderVoice'
import { titleFromWords } from '../../lib/onboardingWords'

export const MAX_THOUGHTS = 3

const NUDGES = [
  'Something you noticed today',
  'A half-idea you keep coming back to',
  'A thing you’d love to try one day',
]

export function ThoughtsStep({ onAdded, onDraft, dryRun = false }: {
  onAdded: (count: number, thoughts: string[]) => void
  /** What's typed but not kept yet, so Next can keep it rather than drop it. */
  onDraft?: (text: string) => void
  dryRun?: boolean
}) {
  const createMemory = useMemoryStore(s => s.createMemory)
  const [text, setTextRaw] = useState('')
  const setText = (v: string | ((w: string) => string)) => setTextRaw(w => {
    const next = typeof v === 'function' ? v(w) : v
    onDraft?.(next)
    return next
  })
  const [kept, setKept] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  const voice = useMediaRecorderVoice({
    onTranscript: t => setText(w => (w ? `${w} ${t}` : t).trim()),
    onError: () => setFailed(true),
    maxDuration: 90,
  })

  const full = kept.length >= MAX_THOUGHTS
  const nudge = NUDGES[Math.min(kept.length, NUDGES.length - 1)]

  const keep = async () => {
    const said = text.trim()
    if (said.length < 3 || saving || full) return
    setSaving(true)
    setFailed(false)
    try {
      if (!dryRun) await createMemory({ title: titleFromWords(said), body: said })
      const next = [...kept, said]
      setKept(next)
      setText('')
      onAdded(next.length, next)
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      {kept.map((t, i) => (
        <p
          key={i}
          className="flex items-start gap-2 rounded-2xl px-4 py-3 text-[15px]"
          style={{ background: 'var(--raised)', border: '1.5px solid var(--edge)', color: 'var(--txt)' }}
        >
          <Check className="h-4 w-4 mt-0.5 flex-shrink-0" style={{ color: 'var(--mut)' }} aria-hidden />
          <span>{t}</span>
        </p>
      ))}

      {!full && (
        <div className="rounded-2xl p-3" style={{ background: 'var(--raised)', border: '1.5px solid var(--edge-bold)' }}>
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            rows={3}
            placeholder={nudge}
            aria-label="A thought, about anything"
            className="field w-full px-3 py-2 rounded-xl text-[16px] resize-none"
            style={{ color: 'var(--txt)' }}
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            {voice.isSupported ? (
              <button
                type="button"
                onClick={() => void voice.toggleRecording()}
                disabled={voice.isProcessing}
                className="quiet-pill inline-flex items-center gap-1.5"
                data-on={voice.isRecording ? 'true' : 'false'}
                aria-label={voice.isRecording ? 'Stop recording' : 'Say it'}
              >
                {voice.isProcessing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mic className="h-3.5 w-3.5" />}
                {voice.isProcessing ? 'Writing it down…' : voice.isRecording ? `Listening · ${Math.max(0, voice.timeLeft)}s` : 'Say it'}
              </button>
            ) : <span />}
            <button
              type="button"
              onClick={() => void keep()}
              disabled={text.trim().length < 3 || saving}
              className="solid-button min-h-[40px] px-4 rounded-xl text-[15px]"
              style={text.trim().length >= 3 && !saving ? { background: 'var(--peach)', color: '#11152a', border: '1.5px solid #11152a' } : {}}
            >
              {saving ? 'Keeping…' : 'Keep it'}
            </button>
          </div>
        </div>
      )}

      {failed && (
        <p role="alert" className="text-[14px]" style={{ color: 'var(--brand-text-secondary)' }}>
          That didn’t save. Try again, or carry on and say it later.
        </p>
      )}
      {full && (
        <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>
          That’s plenty to start with. Say more any time with the +.
        </p>
      )}
    </div>
  )
}
