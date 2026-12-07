/**
 * Add what you made: a photo (or a batch of them), a recording, or a link
 * (a mix on SoundCloud, a video, a page). One photo or a link gets a title,
 * a few words and the day; a batch goes straight on, each dated from its own
 * photo, so seven years of paintings is one pick, not three hundred forms.
 */

import { useEffect, useRef, useState } from 'react'
import { Camera, Link2, Loader2, Mic } from 'lucide-react'
import { addFile, addLink, dateOfFile, type ProjectOutput } from '../../lib/projectOutputs'
import { haptic } from '../../utils/haptics'
import { api } from '../../lib/apiClient'
import { pieceSaid } from '../../lib/pieceMovesOn'
import { projectStage } from '../../lib/projectStage'
import { projectShape } from '../../lib/projectShape'
import { useProjectStore } from '../../stores/useProjectStore'
import { patchCachedMove, type SessionMove } from '../../stores/useMoveStore'
import { Sheet, PieceFieldsForm } from './Sheet'

type Mode = 'file' | 'link'
const today = () => new Date().toISOString().slice(0, 10)

/** A piece made this week is a session that just ended: move the project's
 *  next move on from it (pieceMovesOn.ts). Never for a finished project or an
 *  idea, never for a backfill of old work. Quiet: the old move stays on failure. */
function moveOnFrom(projectId: string, added: ProjectOutput[], unit?: string, pieceName?: string) {
  const project = useProjectStore.getState().allProjects.find(p => p.id === projectId)
  if (!project || project.status !== 'active') return
  const stage = projectStage(project)
  if (stage === 'idea' || stage === 'done') return
  const text = pieceSaid(added, { unit, pieceName, oneOff: projectShape(project) === 'quick' })
  if (!text) return
  api.post('utilities?resource=move', { project_id: projectId, action: 'say', text, keep: false }, { timeout: 30_000 })
    .then((d: { move?: SessionMove }) => { if (d?.move?.text) patchCachedMove(projectId, d.move) })
    .catch(() => { /* the old move stays until the next Update */ })
}

export function AddMadeSheet({ projectId, projectTitle, unit, pieceName, onAdded, onClose }: {
  projectId: string; projectTitle: string
  /** "painting", "mix": what one piece of this project is called. */
  unit?: string
  /** "mix 8": the home card's name for this one, used when it has no title. */
  pieceName?: string
  onAdded: (items: ProjectOutput[]) => void
  onClose: () => void
}) {
  const photoRef = useRef<HTMLInputElement>(null)
  const audioRef = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<Mode | null>(null)
  const [files, setFiles] = useState<File[]>([])
  const [preview, setPreview] = useState<string | null>(null)
  const [link, setLink] = useState('')
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [madeOn, setMadeOn] = useState(today())
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [preview])

  const pick = async (list: FileList | null) => {
    const chosen = Array.from(list ?? [])
    if (!chosen.length) return
    setError(null)
    setFiles(chosen)
    setMode('file')
    if (chosen.length === 1) {
      setPreview(chosen[0].type.startsWith('image/') ? URL.createObjectURL(chosen[0]) : null)
      setMadeOn((await dateOfFile(chosen[0])) ?? today())
    } else {
      setPreview(null)
    }
  }

  const save = async () => {
    const normalizedLink = link.trim().match(/^https?:\/\//i) ? link.trim() : (link.trim() ? `https://${link.trim()}` : '')
    setBusy(true)
    setError(null)
    const added: ProjectOutput[] = []
    try {
      if (mode === 'link') {
        added.push(await addLink(projectId, normalizedLink, { title, note, made_on: madeOn }))
      } else if (files.length === 1) {
        added.push(await addFile(projectId, files[0], { title, note, made_on: madeOn }))
      } else {
        // One at a time: on mobile data one upload in flight does better.
        for (const [i, f] of files.entries()) {
          setProgress(`${i + 1} of ${files.length}`)
          added.push(await addFile(projectId, f, { made_on: (await dateOfFile(f)) ?? undefined }))
        }
      }
      haptic.success()
      onAdded(added)
      moveOnFrom(projectId, added, unit, pieceName)
      onClose()
    } catch (e) {
      if (added.length) {
        onAdded(added)
        moveOnFrom(projectId, added, unit, pieceName)
      }
      const left = files.length > 1 ? ` ${added.length} of ${files.length} went on.` : ''
      setError((e instanceof Error && e.message ? e.message : "Couldn't save that. Try again.") + left)
      if (added.length) {
        const remaining = files.slice(added.length)
        setFiles(remaining)
        if (remaining.length === 1) {
          if (remaining[0].type.startsWith('image/')) setPreview(URL.createObjectURL(remaining[0]))
          void dateOfFile(remaining[0]).then(d => { if (d) setMadeOn(d) })
        }
      }
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const thing = unit || 'something you made'
  const ready = mode === 'link' ? /^https?:\/\/\S+\.\S+/.test(link.trim().match(/^https?:\/\//i) ? link.trim() : (link.trim() ? `https://${link.trim()}` : '')) : files.length > 0

  return (
    <Sheet eyebrow={projectTitle} title={`Add ${unit ? `a ${unit}` : 'what you made'}`} onClose={onClose} busy={busy}>
      <input ref={photoRef} type="file" accept="image/*" multiple className="hidden" onChange={e => { void pick(e.target.files); e.target.value = '' }} />
      <input ref={audioRef} type="file" accept="audio/*" className="hidden" onChange={e => { void pick(e.target.files); e.target.value = '' }} />

      {mode !== null && !busy && (
        <button
          type="button"
          onClick={() => { setMode(null); setFiles([]); setPreview(null); setLink(''); setError(null) }}
          className="text-[12px] self-start"
          style={{ color: 'var(--brand-text-muted)' }}
        >
          ← Choose photo, recording, or link
        </button>
      )}

      {mode === null && (
        <div className="grid grid-cols-3 gap-2">
          <Choice icon={<Camera size={18} />} label="Photos" onClick={() => photoRef.current?.click()} />
          <Choice icon={<Mic size={18} />} label="Recording" onClick={() => audioRef.current?.click()} />
          <Choice icon={<Link2 size={18} />} label="Link" onClick={() => setMode('link')} />
        </div>
      )}

      {mode === 'link' && (
        <input value={link} onChange={e => setLink(e.target.value)} disabled={busy} inputMode="url" autoFocus placeholder="Paste a link: SoundCloud, YouTube, any page" className="field w-full px-3 py-2.5 text-[15px]" aria-label="Link" />
      )}

      {mode === 'file' && files.length === 1 && preview && (
        <img src={preview} alt="" className="w-full max-h-[40vh] object-contain rounded-xl" />
      )}
      {mode === 'file' && files.length === 1 && !preview && (
        <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>{files[0].name}</p>
      )}
      {mode === 'file' && files.length > 1 && (
        <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>
          {files.length} files. Each goes on as its own {unit ?? 'piece'}, dated from the photo where it can be. Add titles and words after, one at a time.
        </p>
      )}

      {mode && !(mode === 'file' && files.length > 1) && (
        <PieceFieldsForm
          title={title} setTitle={setTitle} note={note} setNote={f => setNote(f)} madeOn={madeOn} setMadeOn={setMadeOn}
          titlePlaceholder={mode === 'link' ? 'Title (taken from the link if left empty)' : `What's this ${thing} called? (optional)`}
          disabled={busy}
        />
      )}

      {error && <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>{error}</p>}

      {mode && (
        <button onClick={() => { void save() }} disabled={busy || !ready} className="neon-button w-full py-3 rounded-xl font-semibold text-[15px] flex items-center justify-center gap-2 disabled:opacity-40">
          {busy ? <><Loader2 size={15} className="animate-spin" /> {progress ? `Adding ${progress}…` : 'Saving…'}</> : files.length > 1 ? `Add ${files.length}` : 'Add it'}
        </button>
      )}
    </Sheet>
  )
}

function Choice({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="glass-card-subtle flex flex-col items-center gap-2 py-4 rounded-xl text-[13px]" style={{ color: 'var(--brand-text-primary)' }}>
      <span style={{ color: 'var(--peach)' }}>{icon}</span>
      {label}
    </button>
  )
}
