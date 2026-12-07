/**
 * Notes under "This week" / month headings. The newest group renders
 * directly; older month groups collapse into tactile Card Stacks so Notes
 * stays scannable while keeping all click/edit/play/delete actions working.
 */

import { useEffect } from 'react'
import { useProjectStore } from '../../stores/useProjectStore'
import type { Memory } from '../../types'
import { groupNotes, noteProjectId } from '../../lib/notesList'
import { labelPastel } from '../../lib/pastel'
import { CardStack } from '../ui/CardStack'
import { NoteRow } from './NoteRow'

interface Props {
  notes: Memory[]
  onOpen: (note: Memory) => void
}

export function NoteGroups({ notes, onOpen }: Props) {
  const projects = useProjectStore(s => s.allProjects)
  const fetchProjects = useProjectStore(s => s.fetchProjects)
  useEffect(() => {
    if (projects.length === 0) void fetchProjects()
  }, [projects.length, fetchProjects])

  const projectOf = (n: Memory) => {
    const id = noteProjectId(n)
    return id ? projects.find(p => p.id === id) ?? null : null
  }

  const renderNoteList = (items: Memory[]) => (
    <div className="glass-card px-4 divide-y" style={{ background: 'var(--raised)', borderColor: 'var(--edge)' }}>
      {items.map(n => {
        const proj = projectOf(n)
        const colour = proj ? labelPastel([], proj.type ?? undefined, proj.title).bg : null
        return (
          <div key={n.id} style={{ borderColor: 'var(--edge)' }}>
            <NoteRow note={n} projectTitle={proj?.title ?? null} projectColor={colour} onOpen={onOpen} />
          </div>
        )
      })}
    </div>
  )

  const groups = groupNotes(notes)
  const [latest, ...archived] = groups

  if (!latest) return null

  return (
    <div className="space-y-6">
      <section key={latest.key}>
        <h2 className="eyebrow mb-2" style={{ color: 'var(--brand-text-muted)' }}>{latest.label}</h2>
        {renderNoteList(latest.notes)}
      </section>

      {archived.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          {archived.map(g => {
            const previewTitles = g.notes
              .slice(0, 3)
              .map(n => n.title?.trim() || n.body.slice(0, 40))
              .filter(Boolean)
              .join(' · ')

            return (
              <section key={g.key} className="min-w-0">
                <CardStack
                  eyebrow="Archive"
                  title={g.label}
                  subtitle={previewTitles}
                  count={g.notes.length}
                  accent="ink"
                  footerHint="Open"
                >
                  {renderNoteList(g.notes)}
                </CardStack>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
