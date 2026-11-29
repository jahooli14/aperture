import { describe, it, expect } from 'vitest'
import { filterNotes, groupNotes, dayLabel, isSpoken, noteProjectId } from './notesList'

const NOW = new Date('2026-11-28T12:00:00Z')
const n = (id: string, iso: string, extra: Record<string, unknown> = {}) => ({
  id, created_at: iso, audiopen_created_at: iso, audio_path: null, orig_transcript: null, ...extra,
})

describe('isSpoken / filterNotes', () => {
  const notes = [
    n('a', '2026-11-27T10:00:00Z', { audio_path: 'u/a.ogg' }),
    n('b', '2026-11-26T10:00:00Z', { orig_transcript: 'said this out loud' }),
    n('c', '2026-11-25T10:00:00Z'),
  ]
  it('counts a kept recording or a transcript as spoken', () => {
    expect(isSpoken(notes[0])).toBe(true)
    expect(isSpoken(notes[1])).toBe(true)
    expect(isSpoken(notes[2])).toBe(false)
  })
  it('filters', () => {
    expect(filterNotes(notes, 'all')).toHaveLength(3)
    expect(filterNotes(notes, 'spoken').map(x => x.id)).toEqual(['a', 'b'])
    expect(filterNotes(notes, 'written').map(x => x.id)).toEqual(['c'])
  })
})

describe('groupNotes', () => {
  it('puts the last seven days together, then months, newest first', () => {
    const groups = groupNotes([
      n('old', '2025-11-28T10:00:00Z'),
      n('new', '2026-11-27T10:00:00Z'),
      n('oct1', '2026-10-02T10:00:00Z'),
      n('oct2', '2026-10-20T10:00:00Z'),
    ], NOW)
    expect(groups.map(g => g.label)).toEqual(['This week', 'October 2026', 'November 2025'])
    expect(groups[1].notes.map(x => x.id)).toEqual(['oct2', 'oct1'])
  })
  it('returns nothing for no notes', () => {
    expect(groupNotes([], NOW)).toEqual([])
  })
})

describe('dayLabel', () => {
  it('reads in plain days', () => {
    expect(dayLabel(n('a', '2026-11-28T08:00:00Z'), NOW)).toBe('Today')
    expect(dayLabel(n('a', '2026-11-27T08:00:00Z'), NOW)).toBe('Yesterday')
    expect(dayLabel(n('a', '2026-11-20T08:00:00Z'), NOW)).toBe('20 Nov')
    expect(dayLabel(n('a', '2025-11-28T08:00:00Z'), NOW)).toBe('28 Nov 2025')
  })
})

describe('noteProjectId', () => {
  it('reads the three ways a note is filed', () => {
    expect(noteProjectId({ source_reference: { type: 'project', id: 'p1' }, triage: null } as never)).toBe('p1')
    expect(noteProjectId({ source_reference: 'project:p2', triage: null } as never)).toBe('p2')
    expect(noteProjectId({ source_reference: null, triage: { project_id: 'p3' } } as never)).toBe('p3')
    expect(noteProjectId({ source_reference: null, triage: null })).toBeNull()
  })
})
