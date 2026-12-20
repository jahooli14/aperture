/**
 * Notes under "This week" / month headings. The newest group renders
 * directly; older months are one quiet line each ("November 2026 · 3")
 * that opens in place, so the page stays short without a second screen.
 */

import { useEffect, useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useProjectStore } from '../../stores/useProjectStore'
import { useNoteFinds } from '../../hooks/useNoteFinds'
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
  const landed = useNoteFinds()
  const landedSet = useMemo(() => new Set(landed), [landed])
  useEffect(() => {
    if (projects.length === 0) void fetchProjects()
  }, [projects.length, fetchProjects])

  const projectOf = (n: Memory) => {
    const id = noteProjectId(n)
    return id ? projects.find(p => p.id === id) ?? null : null
  }

  const renderNoteList = (items: Memory[]) => (
    <div className="space-y-3 pt-1">
      {items.map(n => {
        const proj = projectOf(n)
        const colour = proj ? labelPastel([], proj.type ?? undefined, proj.title).bg : null
        const hasFind = landedSet.has(n.id)
        return (
          <div key={n.id} className="relative rounded-2xl" style={{ background: 'var(--raised)', border: '1px solid var(--edge-bold)' }}>
            {hasFind && (
              <span
                className="absolute right-3 top-3 w-2 h-2 rounded-full pointer-events-none"
                style={{ background: 'var(--peach)' }}
                title="Something came back on this note"
                aria-label="Something came back on this note"
              />
            )}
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
    <div className="space-y-8">
      <section key={latest.key}>
        <h2 className="eyebrow mb-2">{latest.label}</h2>
        {renderNoteList(latest.notes)}
      </section>

      {archived.length > 0 && (
        <section>
          <h2 className="eyebrow mb-2">Earlier</h2>
          <div className="space-y-3">
            {archived.map(g => {
              const isOpen = open === g.key
              return (
                <div key={g.key}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : g.key)}
                    className="w-full min-h-[52px] flex items-center justify-between gap-3 px-4 text-left rounded-2xl mb-3"
                    style={{ background: 'var(--raised)', border: '1px solid var(--edge-bold)' }}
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
