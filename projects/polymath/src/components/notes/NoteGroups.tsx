/** Notes under "This week" / month headings, each group in one card. */

import { useEffect } from 'react'
import { useProjectStore } from '../../stores/useProjectStore'
import type { Memory } from '../../types'
import { groupNotes, noteProjectId } from '../../lib/notesList'
import { NoteRow } from './NoteRow'

interface Props {
  notes: Memory[]
  onOpen: (note: Memory) => void
}

export function NoteGroups({ notes, onOpen }: Props) {
  const projects = useProjectStore(s => s.allProjects)
  const fetchProjects = useProjectStore(s => s.fetchProjects)
  useEffect(() => { if (projects.length === 0) void fetchProjects() }, [projects.length, fetchProjects])
  const titleOf = (n: Memory) => {
    const id = noteProjectId(n)
    return id ? projects.find(p => p.id === id)?.title ?? null : null
  }
  return (
    <div className="space-y-6">
      {groupNotes(notes).map(g => (
        <section key={g.key}>
          <h2 className="eyebrow mb-2">{g.label}</h2>
          <div className="glass-card px-4 divide-y" style={{ borderColor: 'var(--edge)' }}>
            {g.notes.map(n => (
              <div key={n.id} style={{ borderColor: 'var(--edge)' }}>
                <NoteRow note={n} projectTitle={titleOf(n)} onOpen={onOpen} />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
