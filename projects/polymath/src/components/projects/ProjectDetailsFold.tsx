/** The folded "Threads" / "Sparked by" section at the foot of a project page. */

import { ChevronDown, Sprout } from 'lucide-react'
import { ProjectThemes } from './ProjectThemes'
import type { Project, Memory } from '../../types'

export function ProjectDetailsFold({ project, label, showThemes, sparkedBy, open, onToggle }: {
  project: Project
  label: string
  showThemes: boolean
  sparkedBy: Memory[]
  open: boolean
  onToggle: () => void
}) {
  return (
    <section aria-label={label} className="pt-2 border-t" style={{ borderColor: 'var(--edge)' }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full flex items-center justify-between min-h-[44px] text-left"
        style={{ color: 'var(--brand-text-muted)' }}
      >
        <span className="eyebrow">{label}</span>
        <ChevronDown
          className="h-4 w-4 transition-transform duration-200"
          style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div className="pt-2 space-y-4">
          {showThemes && <ProjectThemes project={project} quiet inFold />}

          {/* No list of notes here: they're all in "Your notes, photos and
              links" above (8 Dec 2026, owner: it showed twice). */}
          {sparkedBy.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Sprout className="h-3 w-3" style={{ color: 'var(--brand-text-muted)' }} />
                <span className="eyebrow">Sparked by</span>
              </div>
              {sparkedBy.slice(0, 2).map(m => (
                <p
                  key={m.id}
                  className="text-[13px] italic leading-relaxed line-clamp-2 pl-4"
                  style={{ color: 'var(--brand-text-primary)', fontFamily: 'var(--brand-font-serif)' }}
                >
                  "{m.body || m.title}"
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
