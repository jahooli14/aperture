/**
 * One note or photo on a project's page, editable (owner, Dec 2026:
 * "everything in the app should be editable"). Change the words, take one
 * photo off, or delete the whole thing. Same sheet and buttons as a piece
 * you made (PieceSheet), so the two read as one system.
 */

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Sheet } from '../made/Sheet'
import { deleteSpaceNote, editSpaceNote } from '../../lib/projectSpace'
import { editedBody, shortDate, withoutPhoto, type SpaceNote } from '../../lib/projectSpaceOps'

export function SpaceNoteSheet({ note, projectTitle, onChanged, onClose }: {
  note: SpaceNote
  projectTitle: string
  onChanged: () => void
  onClose: () => void
}) {
  const [words, setWords] = useState(note.text)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isPhoto = note.images.length > 0
  const changed = words.trim() !== note.text.trim()

  const run = async (work: () => Promise<void>, failed: string) => {
    setBusy(true)
    setError(null)
    try {
      await work()
      onChanged()
      onClose()
    } catch {
      setError(failed)
      setBusy(false)
    }
  }

  const save = () => {
    const body = editedBody(note, words)
    // Every word cleared from a note with nothing else on it: that's a delete.
    if (!body) return run(() => deleteSpaceNote(note.id), "Couldn't delete it. Try again.")
    return run(() => editSpaceNote(note.id, { body }), "Couldn't save that. Try again.")
  }

  const removePhoto = (url: string) => {
    const left = withoutPhoto({ ...note, text: words }, url)
    return left
      ? run(() => editSpaceNote(note.id, { body: left.body, image_urls: left.images }), "Couldn't remove the photo. Try again.")
      : run(() => deleteSpaceNote(note.id), "Couldn't delete it. Try again.")
  }

  return (
    <Sheet eyebrow={`${projectTitle} · ${shortDate(note.at)}`} title={isPhoto ? 'Photo' : 'Note'} onClose={onClose} busy={busy}>
      {note.images.map(url => (
        <div key={url} className="space-y-2">
          <img src={url} alt={note.text || 'Photo'} className="w-full max-h-[44vh] object-contain rounded-xl" />
          {(note.images.length > 1 || words.trim() || note.links.length > 0) && (
            <button type="button" onClick={() => { void removePhoto(url) }} disabled={busy} className="quiet-pill !text-[12px] disabled:opacity-40">
              Remove this photo
            </button>
          )}
        </div>
      ))}

      <textarea
        value={words}
        onChange={e => setWords(e.target.value)}
        disabled={busy}
        rows={isPhoto ? 3 : 6}
        placeholder={isPhoto ? 'Words for this photo' : 'Your note'}
        aria-label={isPhoto ? 'Words for this photo' : 'Your note'}
        className="field w-full px-3 py-2 text-[15px] leading-relaxed"
      />
      {note.links.length > 0 && (
        <p className="text-[13px] truncate" style={{ color: 'var(--brand-text-muted)' }}>
          Keeps {note.links.length === 1 ? 'its link' : `its ${note.links.length} links`}: {note.links.map(l => l.domain || l.url).join(', ')}
        </p>
      )}
      {error && <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>{error}</p>}

      <div className="flex items-center justify-between gap-3">
        <button
          onClick={() => (confirming ? void run(() => deleteSpaceNote(note.id), "Couldn't delete it. Try again.") : setConfirming(true))}
          disabled={busy}
          className="text-[13px] min-h-[44px]"
          style={{ color: 'var(--brand-text-muted)' }}
        >
          {confirming ? 'Tap again to delete it' : 'Delete'}
        </button>
        <button onClick={() => { void save() }} disabled={busy || !changed} className="neon-button px-5 py-2.5 rounded-xl font-semibold text-[15px] flex items-center gap-2 disabled:opacity-40">
          {busy && <Loader2 size={14} className="animate-spin" />} Save
        </button>
      </div>
    </Sheet>
  )
}
