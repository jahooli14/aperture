/**
 * ProjectMiniCard — compact two-up card used in the home's project rows.
 *
 * Two variants drive the home's atmospheric stack:
 *   • glass — recent / active. Filled glass surface.
 *   • ghost — soon / queued. Outline-only. Same anatomy, quieter material —
 *     reads as "further away" without anyone labelling it.
 *
 * Section identity on the home now lives in material, not in headings.
 * The card carries its own framing (title + mode line) — no per-type
 * icon badge; the title and meta line already say what this is without
 * a decorative glyph repeating it.
 */

import { useNavigate } from 'react-router-dom'
import { ArrowUp } from 'lucide-react'
import { useProjectPastel } from '../../hooks/useProjectPastel'
import { blockedReason } from '../../lib/season'
import { haptic } from '../../utils/haptics'
import { useHomeAnswerStore } from '../../stores/useHomeAnswerStore'
import type { Project } from '../../types'

export type MiniCardVariant = 'glass' | 'ghost'

interface ProjectMiniCardProps {
  project: Project
  /** Mode-framing sub-line ("from your note last night", "#1 in queue", "3w ago"). */
  meta?: string
  /** Visual weight. Glass = filled (recent). Ghost = outline (soon). */
  variant?: MiniCardVariant
}

export function ProjectMiniCard({
  project,
  meta,
  variant = 'glass',
}: ProjectMiniCardProps) {
  const navigate = useNavigate()
  const showOnHome = useHomeAnswerStore(s => s.showOnHome)
  const pastel = useProjectPastel(project)
  const primaryLabel = project.metadata?.tags?.[0]

  const isGhost = variant === 'ghost'

  // A small thing that can't be started yet says so, and has no play button:
  // starting it would only lead to a session with nothing to do.
  const blocked = blockedReason(project)
  const shownMeta = blocked
    ? (blocked.waiting ? `waiting for ${blocked.waiting}` : 'not yet')
    : meta

  // Project identity is a flat pastel, sampled from its photo when it has
  // one. Ghost (quieter) cards are an outline on ink instead.
  const surface = isGhost
    ? { background: 'transparent', border: '1px solid var(--edge)' }
    : { background: pastel.bg, border: '1px solid transparent' }

  const open = () => { haptic.light(); navigate(`/projects/${project.id}`) }

  return (
    // A div, not a button. The ▶ below is a real button, and a button
    // inside a button is invalid HTML -- browsers recover from it however
    // they like, and Safari in particular hoists the inner one out of the
    // outer, which is how a play tap silently opened the project page
    // instead of starting a session. role/tabIndex/onKeyDown keep the card
    // reachable from the keyboard exactly as it was.
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() }
      }}
      className={`group relative w-full h-full text-left active:scale-[0.99] overflow-hidden cursor-pointer ${isGhost ? '' : 'on-pastel'}`}
      style={{
        ...surface,
        borderRadius: '14px',
        padding: '14px',
        minHeight: '120px',
      }}
    >
      <div className="relative z-10 flex flex-col gap-1.5 h-full min-h-[92px]">
        {/* Title — canonical .card-title (serif, full primary). Ghost
            variant used to fade to 0.82 opacity which dropped contrast
            below readable on the outline surface; both variants now share
            the same spec. */}
        <h4 className="card-title line-clamp-3 mt-0.5 text-[18px]">
          {project.title}
        </h4>

        {/* Mode framing sub-line — uppercase tracked caps, single tone. */}
        {shownMeta && (
          <span
            className="text-[11px] uppercase tracking-[0.14em] font-semibold mt-1"
            style={{ color: 'var(--brand-text-muted)' }}
          >
            {shownMeta}
          </span>
        )}

        {/* Bottom row: the project's first label on the left (it was dead
            space, and a craft label is what makes the row scannable as
            groups rather than as forty unrelated titles), play glyph right. */}
        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          {primaryLabel ? (
            <span
              className="text-[11px] uppercase tracking-[0.1em] font-semibold px-1.5 py-0.5 rounded-md truncate max-w-[60%]"
              style={{ border: '1px solid currentColor', color: isGhost ? 'var(--brand-text-secondary)' : '#11152a' }}
            >
              {primaryLabel}
            </span>
          ) : (
            <span aria-hidden />
          )}
          {!blocked && <button
            type="button"
            // Puts this project on the home card, where Update lives.
            onClick={(e) => { e.stopPropagation(); haptic.medium(); showOnHome(project.id); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
            aria-label={`Put ${project.title} on the home card`}
            // 44px to hit, 28px to look at.
            className="h-11 w-11 -m-2 flex items-center justify-center transition-transform active:scale-95 disabled:opacity-60"
            style={{ color: isGhost ? 'var(--peach)' : '#11152a' }}
          >
            <span
              className="h-7 w-7 rounded-full flex items-center justify-center"
              style={{ border: '1.5px solid currentColor' }}
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </span>
          </button>}
        </div>
      </div>
    </div>
  )
}
