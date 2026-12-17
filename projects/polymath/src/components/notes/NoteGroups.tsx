/**
 * Notes under "This week" / month headings. The newest group renders
 * directly; older months are one quiet line each ("November 2026 · 3")
 * that opens in place, so the page stays short without a second screen.
 */

import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useProjectStore } from '../../stores/useProjectStore'
import type { Memory } from '../../types'
import { groupNotes, noteProjectId } from '../../lib/notesList'
import { labelPastel } from '../../lib/pastel'
import { NoteRow } from './NoteRow'

interface Props {
  notes: Memory[]
  onOpen: (note: Memory) => void
}

export function NoteGroups({ notes, onOpen }: Props) {
  const projects = useProjectStore(s => s.allProjects)
  const [open, setOpen] = useState<string | null>(null)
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
        <section>
          <h2 className="eyebrow mb-2" style={{ color: 'var(--brand-text-muted)' }}>Earlier</h2>
          <div className="space-y-2">
            {archived.map(g => {
              const isOpen = open === g.key
              return (
                <div key={g.key}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : g.key)}
                    className="w-full min-h-[48px] flex items-center justify-between gap-3 px-1 text-left"
                  >
                    <span className="text-[15px] font-semibold" style={{ color: 'var(--txt)' }}>{g.label}</span>
                    <span className="flex items-center gap-2 text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>
                      {g.notes.length}
                      <ChevronDown className="h-4 w-4 transition-transform" style={{ transform: isOpen ? 'rotate(180deg)' : undefined }} aria-hidden="true" />
                    </span>
                  </button>
                  {isOpen && renderNoteList(g.notes)}
                </div>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
