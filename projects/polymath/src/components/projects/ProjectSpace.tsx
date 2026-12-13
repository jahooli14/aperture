/**
 * A project's space: the owner's own notes, photos and links about it, and
 * what they've made, newest first. Their words, not a summary. It leads the
 * page for ideas and build-list items, where there's no next move to show
 * and the material IS the project (projectSpaceOps.materialLeads).
 *
 * Adding is one tap: a photo (camera or library), a link, a note said or
 * typed, or something made. Each becomes a note filed under the project
 * (lib/projectSpace.ts), so it also feeds the takes. Made pieces open their
 * own sheet, where they're edited as before.
 */

import { useEffect, useRef, useState } from 'react'
import { Camera, Link2, Mic, PenLine, Plus } from 'lucide-react'
import { loadSpace } from '../../lib/projectSpace'
import { entriesOf, photosOf, shortDate, stageOf, withoutLatestUpdate, type Entry, type SpaceData, type SpaceNote } from '../../lib/projectSpaceOps'
import { projectShape } from '../../lib/projectShape'
import { MadeTile } from '../made/MadeTile'
import { AddMadeSheet } from '../made/AddMadeSheet'
import { PieceSheet } from '../made/PieceSheet'
import { unitOf } from '../made/MadeShelf'
import { SpaceAddSheet, type AddMode } from './SpaceAddSheet'
import { SpaceNoteSheet } from './SpaceNoteSheet'
import { ProjectNotes } from './ProjectNotes'
import { ProjectLedger } from './ProjectLedger'
import type { Project } from '../../types'

const PHOTOS_SHOWN = 6
const ENTRIES_SHOWN = 5
const EMPTY: SpaceData = { notes: [], made: [], made_available: false }

export function ProjectSpace({ project, addingMade, onAddingMadeChange, updateAbove, lastUpdateAbove }: {
  project: Project
  /** "Made something?" after an Update opens the made sheet from here. */
  addingMade?: boolean
  onAddingMadeChange?: (open: boolean) => void
  /** The page has an Update box above (an active project): no Note button. */
  updateAbove?: boolean
  /** The newest Update already shows above as "where you are": don't repeat it. */
  lastUpdateAbove?: boolean
}) {
  const [raw, setData] = useState<SpaceData>(EMPTY)
  const data = lastUpdateAbove ? withoutLatestUpdate(raw) : raw
  const [loaded, setLoaded] = useState(false)
  const [adding, setAdding] = useState<AddMode | null>(null)
  const [files, setFiles] = useState<File[]>([])
  const [editingId, setEditingId] = useState<string | null>(null)
  const editing = editingId ? data.notes.find(n => n.id === editingId) ?? null : null
  const [pieceId, setPieceId] = useState<string | null>(null)
  const piece = pieceId ? data.made.find(m => m.id === pieceId) ?? null : null
  const [allPhotos, setAllPhotos] = useState(false)
  const [allEntries, setAllEntries] = useState(false)
  // An empty editor never sits above real content. Decided once the space has
  // loaded, so typing into it doesn't make it jump.
  const [editorBelow, setEditorBelow] = useState(false)
  const photoInput = useRef<HTMLInputElement>(null)
  const unit = unitOf(project)
  const ongoing = projectShape(project) === 'ongoing'

  useEffect(() => {
    let cancelled = false
    setData(EMPTY)
    setLoaded(false)
    setEditorBelow(false)
    loadSpace(project.id)
      .then(d => {
        if (cancelled) return
        setData(d)
        setEditorBelow(!project.notes_doc?.trim() && (photosOf(d).length > 0 || entriesOf(d).length > 0))
      })
      .catch(() => { /* a failed read shows the empty space, not an error card */ })
      .finally(() => { if (!cancelled) setLoaded(true) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id])

  const reload = () => { loadSpace(project.id, true).then(setData).catch(() => {}) }

  useEffect(() => {
    const onSpaceChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ projectId?: string }>).detail
      if (detail?.projectId === project.id) {
        reload()
      }
    }
    window.addEventListener('project-space-changed', onSpaceChanged)
    return () => window.removeEventListener('project-space-changed', onSpaceChanged)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id])
  const added = (note: SpaceNote) => {
    setData(d => ({ ...d, notes: [note, ...d.notes.filter(n => n.id !== note.id)] }))
    reload()
  }

  const photos = photosOf(data)
  const entries = entriesOf(data)
  const shownPhotos = allPhotos ? photos : photos.slice(0, PHOTOS_SHOWN)
  const shownEntries = allEntries ? entries : entries.slice(0, ENTRIES_SHOWN)

  return (
    <section className="space-y-3" aria-label="Your notes, photos and links">
      <p className="eyebrow">Your notes, photos and links</p>

      {/* Their own words come first: the project's free-writing page lives here, in the one space. */}
      {!editorBelow && <ProjectNotes embedded projectId={project.id} notesDoc={project.notes_doc} />}

      <div className="flex flex-wrap gap-2">
        <button className="quiet-pill min-h-[40px]" onClick={() => photoInput.current?.click()}><Camera size={13} /> Photo</button>
        <button className="quiet-pill min-h-[40px]" onClick={() => setAdding('link')}><Link2 size={13} /> Link</button>
        {!updateAbove && <button className="quiet-pill min-h-[40px]" onClick={() => setAdding('note')}><PenLine size={13} /> Note</button>}
        {/* An idea has nothing made yet: don't offer it. */}
        {data.made_available && stageOf(project) !== 'idea' && (
          <button className="quiet-pill min-h-[40px]" onClick={() => onAddingMadeChange?.(true)}>
            <Plus size={13} />{' '}
            {ongoing
              ? (unit ? `Finished ${unit}` : 'Finished piece')
              : (unit ? `A ${unit} you made` : 'Something you made')}
          </button>
        )}
        <input
          ref={photoInput} type="file" accept="image/*" multiple className="hidden"
          onChange={e => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) { setFiles(f); setAdding('photo') } }}
        />
      </div>

      {shownPhotos.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {shownPhotos.map(p => p.kind === 'made' ? (
            <MadeTile key={p.key} item={p.item} showNumber={data.made.length > 1} onOpen={() => setPieceId(p.item.id)} />
          ) : (
            <button key={p.key} onClick={() => setEditingId(p.note.id)} className="relative aspect-square rounded-xl overflow-hidden" style={{ background: 'var(--glass-surface)' }} aria-label={p.note.text || `Photo from ${shortDate(p.at)}`}>
              <img src={p.url} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
      {photos.length > shownPhotos.length && (
        <button className="text-[13px] min-h-[40px]" style={{ color: 'var(--brand-text-secondary)' }} onClick={() => setAllPhotos(true)}>
          All {photos.length} photos
        </button>
      )}

      {stageOf(project) !== 'idea' && <ProjectLedger project={project} made={data.made} />}

      {shownEntries.length > 0 && (
        <div className="space-y-2">
          {shownEntries.map(e => <EntryCard key={e.key} entry={e} onEdit={() => setEditingId(e.kind === 'note' ? e.note.id : e.noteId)} />)}
        </div>
      )}
      {entries.length > shownEntries.length && (
        <button className="text-[13px] min-h-[40px]" style={{ color: 'var(--brand-text-secondary)' }} onClick={() => setAllEntries(true)}>
          Show all {entries.length}
        </button>
      )}

      {editorBelow && <ProjectNotes embedded projectId={project.id} notesDoc={project.notes_doc} />}

      {adding && (
        <SpaceAddSheet
          mode={adding} projectId={project.id} projectTitle={project.title} files={files}
          onAdded={added} onClose={() => { setAdding(null); setFiles([]) }}
        />
      )}
      {addingMade && data.made_available && (
        <AddMadeSheet projectId={project.id} projectTitle={project.title} unit={unit} onClose={() => onAddingMadeChange?.(false)} onAdded={reload} />
      )}
      {editing && <SpaceNoteSheet note={editing} projectTitle={project.title} onChanged={reload} onClose={() => setEditingId(null)} />}
      {piece && (
        <PieceSheet item={piece} total={data.made.length} onChanged={reload} onRemoved={reload} onClose={() => setPieceId(null)} />
      )}
    </section>
  )
}

function EntryCard({ entry, onEdit }: { entry: Entry; onEdit: () => void }) {
  if (entry.kind === 'link') {
    const { link, words } = entry
    let path = ''
    try { const u = new URL(link.url); path = u.pathname === '/' ? '' : u.pathname } catch { /* none */ }
    return (
      <div className="glass-card-subtle p-4 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="eyebrow">{shortDate(entry.at)}</p>
          <button type="button" onClick={onEdit} className="text-[13px] min-h-[44px] -my-3 px-2 -mr-2" style={{ color: 'var(--brand-text-muted)' }}>
            Edit
          </button>
        </div>
        <a href={link.url} target="_blank" rel="noopener noreferrer" className="block space-y-1.5">
          {words && <p className="text-[15px] leading-relaxed" style={{ color: 'var(--brand-text-primary)' }}>{words}</p>}
          <div className="flex items-start gap-2">
            <Link2 size={14} className="mt-0.5 flex-shrink-0" style={{ color: 'rgb(var(--brand-primary-rgb))' }} />
            <div className="min-w-0">
              <p className="text-[13px] font-medium truncate" style={{ color: 'var(--brand-text-primary)' }}>{link.title || `${link.domain}${path}`}</p>
              <p className="text-[13px] truncate" style={{ color: 'var(--brand-text-muted)' }}>{link.domain}</p>
            </div>
          </div>
        </a>
      </div>
    )
  }
  const { note } = entry
  return (
    <button onClick={onEdit} className="glass-card-subtle w-full text-left p-4 space-y-1.5" aria-label={`Edit note from ${shortDate(entry.at)}`}>
      <p className="eyebrow flex items-center gap-1.5">
        {shortDate(entry.at)}
        {note.voice && <Mic size={11} aria-label="said out loud" />}
        {note.images.length > 0 && <Camera size={11} aria-label="with a photo" />}
      </p>
      <p className="text-[15px] leading-relaxed whitespace-pre-line line-clamp-5" style={{ color: 'var(--brand-text-primary)' }}>
        {note.text}
      </p>
    </button>
  )
}
