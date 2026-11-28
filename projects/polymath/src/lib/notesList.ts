/**
 * The Notes list, in plain pieces: which notes are spoken and which are
 * written, and the "This week / November 2026" grouping. Pure.
 */

import type { Memory } from '../types'

export type NoteFilter = 'all' | 'spoken' | 'written'

const DAY = 86_400_000

type Dated = Pick<Memory, 'created_at' | 'audiopen_created_at'>

export function noteDate(m: Dated): Date {
  return new Date(m.audiopen_created_at || m.created_at)
}

/** Spoken = a recording was kept, or the words came from a transcript. */
export function isSpoken(m: Pick<Memory, 'audio_path' | 'orig_transcript'>): boolean {
  return Boolean(m.audio_path) || Boolean(m.orig_transcript && m.orig_transcript.trim())
}

export function filterNotes<T extends Pick<Memory, 'audio_path' | 'orig_transcript'>>(notes: T[], filter: NoteFilter): T[] {
  if (filter === 'all') return notes
  return notes.filter(n => (filter === 'spoken') === isSpoken(n))
}

export interface NoteGroup<T> {
  key: string
  label: string
  notes: T[]
}

/** Newest first. The last seven days are one group; older notes group by month. */
export function groupNotes<T extends Dated>(notes: T[], now: Date = new Date()): NoteGroup<T>[] {
  const sorted = notes.slice().sort((a, b) => noteDate(b).getTime() - noteDate(a).getTime())
  const groups: NoteGroup<T>[] = []
  for (const n of sorted) {
    const d = noteDate(n)
    if (Number.isNaN(d.getTime())) continue
    const recent = now.getTime() - d.getTime() < 7 * DAY
    const key = recent ? 'week' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const label = recent ? 'This week' : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.notes.push(n)
    else groups.push({ key, label, notes: [n] })
  }
  return groups
}

/** "Today", "Yesterday", "26 Nov", or "28 Nov 2025" once it is not this year. */
export function dayLabel(m: Dated, now: Date = new Date()): string {
  const d = noteDate(m)
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((startOf(now) - startOf(d)) / DAY)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  const opts: Intl.DateTimeFormatOptions = d.getFullYear() === now.getFullYear()
    ? { day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' }
  return d.toLocaleDateString('en-GB', opts)
}

/** The project a note was said on or filed under, if any. */
export function noteProjectId(m: Pick<Memory, 'source_reference' | 'triage'>): string | null {
  const ref = m.source_reference as unknown
  if (ref && typeof ref === 'object') {
    const r = ref as { type?: string; id?: string }
    if (r.type === 'project' && r.id) return r.id
  }
  if (typeof ref === 'string' && ref.startsWith('project:')) return ref.slice('project:'.length)
  return m.triage?.project_id ?? null
}
