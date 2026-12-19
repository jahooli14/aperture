/**
 * Make Piece #1 inline from a spark or take, without facing an empty project
 * card first. Three zero-setup modes: a photo, a voice note (spoken or audio
 * file), or a quick three-sentence sketch.
 *
 * When no project exists yet, nothing is created until the user actually
 * submits their first bit.
 */

import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Camera, FileAudio, Loader2, Mic, PenLine, X } from 'lucide-react'
import { api } from '../../lib/apiClient'
import { addFile, dateOfFile } from '../../lib/projectOutputs'
import { useProjectStore } from '../../stores/useProjectStore'
import { haptic } from '../../utils/haptics'
import { InFieldMic } from '../VoiceInput'
import { useToast } from '../ui/toast'
import { Sheet } from './Sheet'

export interface MakeFirstBitSheetProps {
  open: boolean
  onClose: () => void
  prompt: string
  suggestedTitle: string
  projectId?: string | null
  onCreated?: (result: { projectId: string; projectTitle: string }) => void
}

type Mode = 'photo' | 'voice' | 'words'

const today = () => new Date().toISOString().slice(0, 10)

function fallbackTitle(prompt: string): string {
  const cleaned = prompt
    .replace(/[“”"'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return 'First bit'
  const words = cleaned.split(' ').slice(0, 5).join(' ')
  return words.replace(/[,:;.\-–—?!]+$/, '') || 'First bit'
}

const MODES: { id: Mode; label: string; icon: typeof Camera }[] = [
  { id: 'photo', label: 'Photo', icon: Camera },
  { id: 'voice', label: 'Voice', icon: Mic },
  { id: 'words', label: 'Words', icon: PenLine },
]

export function MakeFirstBitSheet(props: MakeFirstBitSheetProps) {
  if (!props.open) return null
  return <MakeFirstBitSheetInner {...props} />
}

function MakeFirstBitSheetInner({
  open,
  onClose,
  prompt,
  suggestedTitle,
  projectId,
  onCreated,
}: MakeFirstBitSheetProps) {
  const navigate = useNavigate()
  const { addToast } = useToast()

  const photoRef = useRef<HTMLInputElement>(null)
  const audioRef = useRef<HTMLInputElement>(null)
  const createdRef = useRef<{ id: string; title: string } | null>(null)

  const [mode, setMode] = useState<Mode>('photo')
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [caption, setCaption] = useState('')

  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [voiceNote, setVoiceNote] = useState('')

  const [words, setWords] = useState('')

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview)
    }
  }, [photoPreview])

  // Reset form cleanly when closed so each opening starts fresh.
  useEffect(() => {
    if (!open) {
      setMode('photo')
      setPhotoFile(null)
      setPhotoPreview(null)
      setCaption('')
      setAudioFile(null)
      setVoiceNote('')
      setWords('')
      setBusy(false)
      setError(null)
      createdRef.current = null
    }
  }, [open])

  if (!open) return null

  const resolvedTitle = suggestedTitle.trim() || fallbackTitle(prompt)

  const pickPhoto = (list: FileList | null) => {
    const file = list?.[0]
    if (!file) return
    setError(null)
    setPhotoFile(file)
    setPhotoPreview(file.type.startsWith('image/') ? URL.createObjectURL(file) : null)
  }

  const pickAudio = (list: FileList | null) => {
    const file = list?.[0]
    if (!file) return
    setError(null)
    setAudioFile(file)
  }

  const ready =
    mode === 'photo'
      ? Boolean(photoFile)
      : mode === 'voice'
        ? Boolean(audioFile || voiceNote.trim())
        : Boolean(words.trim())

  const submit = async () => {
    if (!ready || busy) return
    setBusy(true)
    setError(null)

    try {
      let pid = projectId ?? createdRef.current?.id ?? null
      let title = createdRef.current?.title ?? resolvedTitle

      if (!pid) {
        const created = await useProjectStore.getState().createProject({
          title,
          description: prompt,
          status: 'active',
          metadata: { stage: 'active', shape: 'quick' } as Record<string, unknown>,
        })
        pid = created.id
        title = created.title || title
        createdRef.current = { id: pid, title }
      }

      if (mode === 'photo' && photoFile) {
        const madeOn = (await dateOfFile(photoFile)) ?? today()
        await addFile(pid, photoFile, {
          title: caption.trim() || undefined,
          made_on: madeOn,
        })
      } else if (mode === 'voice' && audioFile) {
        const madeOn = (await dateOfFile(audioFile)) ?? today()
        await addFile(pid, audioFile, {
          note: voiceNote.trim() || undefined,
          made_on: madeOn,
        })
      } else {
        const body = (mode === 'voice' ? voiceNote : words).trim()
        await api.post('memories?capture=true', {
          body,
          source_reference: { type: 'project', id: pid, title },
        })
      }

      window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: pid } }))
      haptic.success()

      const savedPid = pid
      const savedTitle = title
      addToast({
        title: `First bit saved on ${savedTitle}`,
        variant: 'success',
        action: {
          label: 'Open project',
          onClick: () => navigate(`/projects/${savedPid}`),
        },
      })

      onCreated?.({ projectId: savedPid, projectTitle: savedTitle })
      onClose()
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Couldn't save that. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      eyebrow="Make the first bit"
      title={resolvedTitle}
      onClose={onClose}
      busy={busy}
    >
      <input
        ref={photoRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={e => {
          pickPhoto(e.target.files)
          e.target.value = ''
        }}
      />
      <input
        ref={audioRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={e => {
          pickAudio(e.target.files)
          e.target.value = ''
        }}
      />

      {/* Calm prompt callout */}
      <div
        className="rounded-xl px-3.5 py-3 border-[1.5px]"
        style={{
          background: 'var(--butter)',
          borderColor: 'var(--ink)',
          color: 'var(--ink)',
        }}
      >
        <p className="text-[14px] leading-snug font-medium">{prompt}</p>
      </div>

      {/* Mode tabs */}
      <div
        role="tablist"
        aria-label="How to make the first bit"
        className="grid grid-cols-3 gap-2"
      >
        {MODES.map(({ id, label, icon: Icon }) => {
          const active = mode === id
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={busy}
              onClick={() => {
                haptic.light()
                setMode(id)
                setError(null)
              }}
              className="min-h-[42px] px-3 py-2 rounded-xl border-[1.5px] text-[13px] font-bold flex items-center justify-center gap-1.5 transition-transform active:translate-x-[1px] active:translate-y-[1px] disabled:opacity-45"
              style={
                active
                  ? {
                      background: 'var(--ink)',
                      color: 'var(--cream)',
                      borderColor: 'var(--ink)',
                      boxShadow: 'var(--shadow-offset)',
                    }
                  : {
                      background: 'var(--raised)',
                      color: 'var(--brand-text-primary)',
                      borderColor: 'var(--edge-bold)',
                    }
              }
            >
              <Icon size={15} aria-hidden="true" />
              <span>{label}</span>
            </button>
          )
        })}
      </div>

      {/* Photo mode */}
      {mode === 'photo' && (
        <div className="space-y-3">
          {photoFile ? (
            <div className="space-y-2">
              {photoPreview ? (
                <img
                  src={photoPreview}
                  alt=""
                  className="w-full max-h-[34vh] object-contain rounded-xl border-[1.5px]"
                  style={{ borderColor: 'var(--edge-bold)', background: 'var(--raised)' }}
                />
              ) : (
                <p className="text-[14px]" style={{ color: 'var(--brand-text-secondary)' }}>
                  {photoFile.name}
                </p>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => photoRef.current?.click()}
                className="text-[13px] font-semibold underline underline-offset-2"
                style={{ color: 'var(--brand-text-secondary)' }}
              >
                Pick a different photo
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => photoRef.current?.click()}
              className="w-full py-7 px-4 rounded-xl border-[1.5px] flex flex-col items-center justify-center gap-2 text-[14px] font-bold transition-transform active:translate-x-[1px] active:translate-y-[1px]"
              style={{
                background: 'var(--raised)',
                borderColor: 'var(--edge-bold)',
                color: 'var(--brand-text-primary)',
                boxShadow: 'var(--shadow-offset)',
              }}
            >
              <span
                className="w-10 h-10 rounded-xl border-[1.5px] flex items-center justify-center"
                style={{
                  background: 'var(--peach)',
                  borderColor: 'var(--ink)',
                  color: 'var(--ink)',
                }}
              >
                <Camera size={18} aria-hidden="true" />
              </span>
              <span>Take or pick a photo</span>
            </button>
          )}

          <input
            value={caption}
            onChange={e => setCaption(e.target.value)}
            disabled={busy}
            maxLength={120}
            placeholder="One line about it (optional)"
            aria-label="Caption"
            className="field w-full px-3 py-2.5 text-[15px]"
          />
        </div>
      )}

      {/* Voice mode */}
      {mode === 'voice' && (
        <div className="space-y-3">
          {audioFile ? (
            <div
              className="flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl border-[1.5px]"
              style={{
                background: 'var(--mint)',
                borderColor: 'var(--ink)',
                color: 'var(--ink)',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <FileAudio size={16} className="shrink-0" aria-hidden="true" />
                <span className="text-[14px] font-semibold truncate">{audioFile.name}</span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setAudioFile(null)}
                aria-label="Remove audio file"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          ) : null}

          <div className="relative">
            <textarea
              value={voiceNote}
              onChange={e => setVoiceNote(e.target.value)}
              disabled={busy}
              rows={3}
              maxLength={1200}
              placeholder={
                audioFile
                  ? 'Add a quick note about this clip (optional)'
                  : 'Tap the mic and talk it out for 20 seconds…'
              }
              aria-label="Voice note"
              className="field w-full px-3 py-2.5 pr-12 text-[15px]"
            />
            <InFieldMic
              onTranscript={t => setVoiceNote(c => (c ? `${c} ${t}` : t))}
              maxDuration={120}
            />
          </div>

          {!audioFile && (
            <button
              type="button"
              disabled={busy}
              onClick={() => audioRef.current?.click()}
              className="text-[13px] font-semibold underline underline-offset-2"
              style={{ color: 'var(--brand-text-secondary)' }}
            >
              Or upload an audio file
            </button>
          )}
        </div>
      )}

      {/* Words mode */}
      {mode === 'words' && (
        <div className="relative">
          <textarea
            value={words}
            onChange={e => setWords(e.target.value)}
            disabled={busy}
            rows={4}
            maxLength={1600}
            placeholder="Write a rough three-sentence sketch. Don't polish it."
            aria-label="Three-sentence sketch"
            className="field w-full px-3 py-2.5 pr-12 text-[15px]"
          />
          <InFieldMic
            onTranscript={t => setWords(c => (c ? `${c} ${t}` : t))}
            maxDuration={120}
          />
        </div>
      )}

      {error && (
        <p className="text-[13px] font-medium" style={{ color: 'var(--brand-text-secondary)' }}>
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => { void submit() }}
        disabled={busy || !ready}
        className="neon-button w-full py-3 rounded-xl font-bold text-[15px] flex items-center justify-center gap-2 disabled:opacity-40"
      >
        {busy ? (
          <>
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            <span>Saving…</span>
          </>
        ) : (
          <span>Save first bit</span>
        )}
      </button>
    </Sheet>
  )
}
