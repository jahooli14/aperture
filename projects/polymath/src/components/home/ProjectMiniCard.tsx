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

import { CoverImg } from '../projects/CoverImg'
import { useNavigate } from 'react-router-dom'
import { ArrowUp } from 'lucide-react'
import { useProjectPastel, projectPhoto } from '../../hooks/useProjectPastel'
import { useProjectCover } from '../../hooks/useProjectCover'
import { blockedReason } from '../../lib/season'
import { haptic } from '../../utils/haptics'
import { useHomeAnswerStore } from '../../stores/useHomeAnswerStore'
import { MediumRisographMotif } from '../ui/MediumRisographMotif'
import type { Project } from '../../types'
import { ROW_AWAY, type RowLine } from '../../lib/rowLine'

export type MiniCardVariant = 'glass' | 'ghost'

interface ProjectMiniCardProps {
  project: Project
  /** Mode-framing sub-line ("from your note last night", "Up next", "3w ago"). */
  meta?: string
  /** Visual weight. Glass = filled (recent). Ghost = outline (soon). */
  variant?: MiniCardVariant
  /** The one next move, for something being made now. Shown under the title. */
  move?: string | null
  /** Making now only: the line under the title opens Update for this project. */
  line?: RowLine | null
  onUpdate?: () => void
}

export function ProjectMiniCard({
  project,
  meta,
  variant = 'glass',
  move,
  line,
  onUpdate,
}: ProjectMiniCardProps) {
  const navigate = useNavigate()
  const showOnHome = useHomeAnswerStore(s => s.showOnHome)
  const noteThumb = projectPhoto(project)
  const coverUrl = useProjectCover(project, noteThumb)
  const pastel = useProjectPastel(project, coverUrl)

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
        <div className="relative z-10 pointer-events-none w-full border-b-[1.5px] border-[#11152a] overflow-hidden shrink-0">
          <CoverImg src={coverUrl} alt={project.title} frame={16 / 9} />
        </div>
      ) : (
        <div className="relative z-10 pointer-events-none w-full aspect-[16/9] border-b-[1.5px] border-[#11152a]/20 overflow-hidden shrink-0">
          <MediumRisographMotif project={project} compact />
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

        {/* What to do next, so the row says it without a tap. */}
        {move && !blocked && !line && (
          <p className="text-[13px] leading-snug line-clamp-3 mt-0.5">{move}</p>
        )}

        {/* Their words, or the one quiet ask. Tap = Update, without leaving Home. */}
        {/* A project away a while shows no line: any wording read as "you didn't". */}
        {line && line.text !== ROW_AWAY && onUpdate && !blocked ? (
          <button
            type="button"
            onClick={() => { haptic.light(); onUpdate() }}
            aria-label={line.kind === 'ask' ? `Update ${project.title}` : `Update ${project.title}: ${line.text}`}
            className={`relative z-20 pointer-events-auto text-left text-[13px] leading-snug line-clamp-3 min-h-[44px] py-1.5 -my-1 ${line.kind === 'ask' ? 'underline underline-offset-2 font-semibold' : ''}`}
          >
            {line.text}
          </button>
        ) : !move && !blocked ? (() => {
          const cycle = (project.metadata as { cycle?: { unit?: string; done?: number } } | null | undefined)?.cycle
          const cycleText = cycle && typeof cycle.done === 'number' && cycle.done > 0 && typeof cycle.unit === 'string'
            ? `${cycle.done} ${cycle.done === 1 ? cycle.unit : /(s|x|z|ch|sh)$/i.test(cycle.unit) ? `${cycle.unit}es` : `${cycle.unit}s`} made`
            : null
          const fallback = cycleText || project.description?.trim() || null
          return fallback ? (
            <p
              className="text-[13px] leading-snug line-clamp-2 mt-0.5"
              style={{ color: isGhost ? 'var(--brand-text-secondary)' : '#343a63' }}
            >
              {fallback}
            </p>
          ) : null
        })() : null}

        {/* Bottom row: the promote arrow, right. */}
        <div className="mt-auto flex items-center justify-end gap-2 pt-2">
          {!blocked && <button
            type="button"
            // Puts this project on the home card, where Update lives.
            onClick={() => { haptic.medium(); showOnHome(project.id); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
            aria-label={`Put ${project.title} on Today`}
            // 44px to hit, 28px to look at.
            className="relative z-20 pointer-events-auto h-11 px-1 -my-2 flex items-center justify-center transition-transform active:scale-95 disabled:opacity-60"
            style={{ color: isGhost ? 'var(--peach-ink)' : '#11152a' }}
          >
            <span className="flex items-center gap-1 text-[13px] font-semibold underline underline-offset-4 whitespace-nowrap">
              <ArrowUp className="h-3.5 w-3.5" aria-hidden />
              Put on Today
            </span>
          </button>}
        </div>
      </div>
    </div>
  )
}
