/**
 * One note in the Notes list: a round button on the left (Play when a
 * recording was kept, Mic/Pencil otherwise), title, Literata excerpt, and
 * the day plus the project it is filed under. The whole row opens it.
 */

import { Mic, Pencil } from 'lucide-react'
import type { Memory } from '../../types'
import { NoteAudioButton } from '../memories/NoteAudioButton'
import { dayLabel, isSpoken } from '../../lib/notesList'

interface Props {
  note: Memory
  projectTitle?: string | null
  projectColor?: string | null
  onOpen: (note: Memory) => void
}

export function NoteRow({ note, projectTitle, projectColor, onOpen }: Props) {
  const spoken = isSpoken(note)
  const rawTitle = note.title?.trim()
  const body = (note.body ?? '').trim()
  const title = rawTitle || body.slice(0, 72) || 'Untitled note'
  const excerpt = rawTitle && body && body !== rawTitle ? body : !rawTitle && body.length > 72 ? body.slice(72).trim() : ''

  return (
    <div className="flex items-start gap-3.5 py-3.5">
      {note.audio_path ? (
        <NoteAudioButton memoryId={note.id} hasAudio label={false} round />
      ) : (
        <span
          className="flex items-center justify-center rounded-full flex-shrink-0 mt-0.5"
          style={{
            width: 44,
            height: 44,
            background: spoken ? 'var(--lilac)' : 'var(--butter)',
            color: '#11152a',
            border: '1.5px solid #11152a',
          }}
          aria-hidden="true"
        >
          {spoken ? <Mic className="h-5 w-5" /> : <Pencil className="h-5 w-5" />}
        </span>
      )}

      <button
        type="button"
        data-memory-id={note.id}
        onClick={() => onOpen(note)}
        className="flex-1 min-w-0 text-left min-h-[44px] flex items-center gap-3 group"
      >
        <div className="flex-1 min-w-0">
          <p className="card-title text-[16px] leading-snug line-clamp-2" style={{ color: 'var(--txt)' }}>
            {title}
          </p>

          {excerpt && (
            <p
              className="text-[14px] leading-snug mt-1 line-clamp-2"
              style={{
                fontFamily: 'var(--brand-font-reading, Literata, Georgia, serif)',
                color: 'var(--brand-text-secondary)',
              }}
            >
              {excerpt}
            </p>
          )}

          <div
            className="flex items-center gap-2 mt-1.5 text-[12px] flex-wrap"
            style={{
              fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)',
              color: 'var(--brand-text-muted)',
            }}
          >
            <span>{dayLabel(note)}</span>
            {projectTitle && (
              <span className="inline-flex items-center gap-1.5 truncate">
                <span aria-hidden="true">·</span>
                <span
                  className="w-2 h-2 rounded-full flex-shrink-0"
                  style={{ background: projectColor || 'var(--peach)' }}
                  aria-hidden="true"
                />
                <span className="truncate">{projectTitle}</span>
              </span>
            )}
          </div>
        </div>

      </button>
    </div>
  )
}
