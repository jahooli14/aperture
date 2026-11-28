/**
 * "Your year": the note from a year ago today (when there is one), then the
 * last twelve months of notes, month by month.
 */

import { YearAgo } from '../home/YearAgo'
import type { Memory } from '../../types'
import { noteDate } from '../../lib/notesList'
import { NoteGroups } from './NoteGroups'

const YEAR_MS = 365 * 86_400_000

export function YourYearView({ notes, onOpen }: { notes: Memory[]; onOpen: (note: Memory) => void }) {
  const cutoff = Date.now() - YEAR_MS
  const lastYear = notes.filter(n => noteDate(n).getTime() >= cutoff)
  return (
    <div>
      <YearAgo />
      {lastYear.length === 0 ? (
        <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>Nothing from the last year yet. Say something and it lands here.</p>
      ) : (
        <>
          <p className="text-[13px] mb-3" style={{ color: 'var(--brand-text-muted)' }}>
            {lastYear.length} {lastYear.length === 1 ? 'note' : 'notes'} in the last year
          </p>
          <NoteGroups notes={lastYear} onOpen={onOpen} />
        </>
      )}
    </div>
  )
}
