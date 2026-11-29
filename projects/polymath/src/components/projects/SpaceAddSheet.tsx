/**
 * Add to a project from its page: a note (typed or said), a link, or photos.
 * Each one is saved as a note filed under the project (lib/projectSpace.ts).
 */

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Sheet } from '../made/Sheet'
import { InFieldMic } from '../VoiceInput'
import { addLink, addNote, addPhotos } from '../../lib/projectSpace'
import type { SpaceNote } from '../../lib/projectSpaceOps'

export type AddMode = 'note' | 'link' | 'photo'

const TITLES: Record<AddMode, string> = { note: 'A note', link: 'A link', photo: 'Photos' }

export function SpaceAddSheet({ mode, projectId, projectTitle, files, onAdded, onClose }: {
  mode: AddMode
  projectId: string
  projectTitle: string
  /** For mode 'photo': the photos already picked. */
  files?: File[]
  onAdded: (note: SpaceNote) => void
  onClose: () => void
}) {
  const [words, setWords] = useState('')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [previews, setPreviews] = useState<string[]>([])

  useEffect(() => {
    if (mode !== 'photo' || !files?.length) return
    const made = files.map(f => URL.createObjectURL(f))
    setPreviews(made)
    return () => { made.forEach(u => URL.revokeObjectURL(u)) }
  }, [mode, files])

  const ready = mode === 'note' ? !!words.trim() : mode === 'link' ? !!url.trim() : !!files?.length

  const save = async () => {
    if (!ready || busy) return
    setBusy(true)
    setError(null)
    try {
      if (mode === 'note') onAdded(await addNote(projectId, words))
      else if (mode === 'photo') onAdded(await addPhotos(projectId, files ?? [], words))
      else {
        const note = await addLink(projectId, url, words)
        if (!note) { setError('That needs to be a full link, like https://example.com.'); return }
        onAdded(note)
      }
      onClose()
    } catch {
      setError("That didn't save. What you wrote is still here, so try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet eyebrow={projectTitle} title={TITLES[mode]} onClose={onClose} busy={busy}>
      <div className="space-y-3">
        {mode === 'photo' && previews.length > 0 && (
          <div className={`grid gap-2 ${previews.length === 1 ? 'grid-cols-1' : 'grid-cols-3'}`}>
            {previews.map(src => (
              <img key={src} src={src} alt="" className={`w-full rounded-xl object-cover ${previews.length === 1 ? 'max-h-64' : 'aspect-square'}`} />
            ))}
          </div>
        )}
        {mode === 'link' && (
          <input
            value={url}
            onChange={e => setUrl(e.target.value)}
            disabled={busy}
            inputMode="url"
            autoFocus
            placeholder="Paste a link"
            className="field w-full px-3 py-2.5 text-[15px]"
            aria-label="Link"
          />
        )}
        <div className="relative">
          <textarea
            value={words}
            onChange={e => setWords(e.target.value)}
            disabled={busy}
            autoFocus={mode === 'note'}
            rows={mode === 'note' ? 5 : 3}
            placeholder={mode === 'note' ? 'Say or type it.' : 'A few words, if you like. Why you kept it.'}
            className="field w-full px-3 py-2.5 pr-12 text-[15px]"
            aria-label={mode === 'note' ? 'Note' : 'A few words'}
          />
          <InFieldMic onTranscript={t => setWords(c => (c ? `${c} ${t}` : t))} maxDuration={120} />
        </div>
        {error && <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>{error}</p>}
        <button
          onClick={() => { void save() }}
          disabled={!ready || busy}
          className="neon-button w-full py-3 rounded-xl font-semibold text-[15px] disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {busy && <Loader2 size={16} className="animate-spin" />}
          {busy ? 'Saving…' : 'Keep it'}
        </button>
      </div>
    </Sheet>
  )
}
