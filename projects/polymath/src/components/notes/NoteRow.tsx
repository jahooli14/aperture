/**
 * One note in the Notes list: a round button on the left (Play when a
 * recording was kept, a pencil for something typed), the title, and one
 * quiet line: when, and which project it was said on.
 */

import { Pencil, Mic } from 'lucide-react'
import type { Memory } from '../../types'
import { NoteAudioButton } from '../memories/NoteAudioButton'
import { dayLabel, isSpoken } from '../../lib/notesList'

interface Props {
  note: Memory
  projectTitle?: string | null
  onOpen: (note: Memory) => void
}

export function NoteRow({ note, projectTitle, onOpen }: Props) {
  const meta = [dayLabel(note), projectTitle].filter(Boolean).join(' · ')
  const title = note.title?.trim() || note.body.slice(0, 60)
  return (
    <div className="flex items-center gap-3.5 py-3">
      {note.audio_path ? (
        <NoteAudioButton memoryId={note.id} hasAudio label={false} round />
      ) : (
        <span
          className="flex items-center justify-center rounded-full flex-shrink-0"
          style={{ width: 44, height: 44, background: isSpoken(note) ? 'var(--lilac)' : 'var(--butter)', color: 'var(--ink)' }}
          aria-hidden
        >
          {isSpoken(note) ? <Mic className="h-5 w-5" /> : <Pencil className="h-5 w-5" />}
        </span>
      )}
      <button type="button" onClick={() => onOpen(note)} className="flex-1 min-w-0 text-left min-h-[44px]">
        <p className="type-lead line-clamp-2" style={{ color: 'var(--txt)' }}>{title}</p>
        <p className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>{meta}</p>
      </button>
    </div>
  )
}
