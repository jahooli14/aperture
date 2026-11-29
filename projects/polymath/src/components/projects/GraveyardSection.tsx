/** Projects sent to the graveyard, folded under Done. Any of them can come back. */

import { useState } from 'react'
import { Sprout } from 'lucide-react'
import type { Project } from '../../types'

export function GraveyardSection({ projects, onOpen, onRevive }: {
  projects: Project[]
  onOpen: (id: string) => void
  onRevive: (project: Project) => void
}) {
  const [expanded, setExpanded] = useState(false)
  if (projects.length === 0) return null
  return (
    <section className="mt-10 pt-5" style={{ borderTop: '1px solid var(--edge)' }}>
      <button onClick={() => setExpanded(e => !e)} className="w-full flex items-center justify-between text-left min-h-[44px]" aria-expanded={expanded}>
        <span className="eyebrow">Graveyard ({projects.length})</span>
        <span className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>{expanded ? 'Hide' : 'Show'}</span>
      </button>
      {expanded && (
        <div className="space-y-2 mt-3">
          <p className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>Projects you sent here. You can bring any of them back.</p>
          {projects.map(p => (
            <div key={p.id} className="glass-card-subtle flex items-center gap-3 p-3.5">
              <button onClick={() => onOpen(p.id)} className="flex-1 min-w-0 text-left card-title line-clamp-1">{p.title}</button>
              <button onClick={() => onRevive(p)} className="quiet-pill min-h-[40px]"><Sprout className="h-3.5 w-3.5" /> Revive</button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
