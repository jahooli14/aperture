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
import { useProjectPastel, projectPhoto } from '../../hooks/useProjectPastel'
import { useProjectCover } from '../../hooks/useProjectCover'
import { blockedReason } from '../../lib/season'
import { haptic } from '../../utils/haptics'
import { useHomeAnswerStore } from '../../stores/useHomeAnswerStore'
import type { Project } from '../../types'

export type MiniCardVariant = 'glass' | 'ghost'

interface ProjectMiniCardProps {
  project: Project
  /** Mode-framing sub-line ("from your note last night", "Up next", "3w ago"). */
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
  const noteThumb = projectPhoto(project)
  const coverUrl = useProjectCover(project, noteThumb)
  const pastel = useProjectPastel(project, coverUrl)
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
    ? { background: 'transparent', border: '1.5px solid var(--edge)' }
    : { background: pastel.bg, border: '1.5px solid #11152a', boxShadow: '2px 2px 0 #11152a' }

  const open = () => { haptic.light(); navigate(`/projects/${project.id}`) }

  return (
    <div
      className={`group relative w-full h-full text-left active:scale-[0.99] overflow-hidden flex flex-col ${isGhost ? '' : 'on-pastel'}`}
      style={{
        ...surface,
        borderRadius: '14px',
        minHeight: '188px',
      }}
    >
      <button
        type="button"
        onClick={open}
        aria-label={`Open ${project.title}`}
        className="absolute inset-0 z-0 rounded-[14px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#11152a]"
      />
      {coverUrl ? (
        <div className="relative z-10 pointer-events-none w-full h-24 border-b-[1.5px] border-[#11152a] overflow-hidden bg-[#11152a] shrink-0">
          <img
            src={coverUrl}
            alt={project.title}
            loading="lazy"
            className="h-24 w-full object-cover"
          />
        </div>
      ) : (
        <div className="relative z-10 pointer-events-none w-full h-24 border-b-[1.5px] border-[#11152a] overflow-hidden bg-[#171e36] shrink-0">
          <svg
            viewBox="0 0 260 96"
            preserveAspectRatio="none"
            className="w-full h-full block"
            aria-hidden="true"
          >
            <rect width="260" height="96" fill="#171e36" />
            <circle cx="212" cy="48" r="44" fill="#f7c9a3" opacity="0.82" />
            <circle cx="152" cy="72" r="32" fill="#bde8cf" opacity="0.72" />
            <circle cx="104" cy="32" r="18" fill="#d4c6f0" opacity="0.52" />
            <path
              d="M0 64 Q 65 38, 130 60 T 260 48"
              fill="none"
              stroke="#f4efe4"
              strokeWidth="1.75"
              opacity="0.65"
            />
          </svg>
        </div>
      )}
      <div className="relative z-10 pointer-events-none flex flex-col gap-1.5 flex-1 p-3.5">
        {/* Title — canonical .card-title (serif, full primary). */}
        <h4 className="card-title line-clamp-2 text-[17px] leading-snug">
          {project.title}
        </h4>

        {/* Mode framing sub-line — uppercase tracked caps, single tone. */}
        {shownMeta && (
          <span
            className="text-[11px] uppercase tracking-[0.14em] font-semibold mt-0.5"
            style={{ color: 'var(--brand-text-muted)' }}
          >
            {shownMeta}
          </span>
        )}

        {/* Bottom row: the project's first label on the left, promote arrow right. */}
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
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
            onClick={() => { haptic.medium(); showOnHome(project.id); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
            aria-label={`Put ${project.title} on the home card`}
            // 44px to hit, 28px to look at.
            className="relative z-20 pointer-events-auto h-11 w-11 -m-2 flex items-center justify-center transition-transform active:scale-95 disabled:opacity-60"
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
