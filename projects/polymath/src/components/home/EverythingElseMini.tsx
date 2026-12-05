/**
 * EverythingElseMini — one swipeable row combining "still warm" (recently
 * touched) and "the queue" (pinned Up Next), replacing what used to be two
 * separate 2-up grid sections. Still warm first, then queue, so the more
 * immediately relevant projects come first without a swipe.
 *
 * Each card already carries its own category — "2d ago" vs "#1 in queue"
 * in the meta line, glass vs ghost material — so nothing extra (a tag
 * pill, an icon) is needed to tell the two groups apart.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useFocusProjectId, useProjectStore, useRecentNonPriorityProjects, useUpNextMiniProjects } from '../../stores/useProjectStore'
import { pickFinishNext, readSkips } from '../../lib/finishNext'
import { ProjectMiniCard } from './ProjectMiniCard'
import { ProjectIdeasHome } from './ProjectIdeasHome'
import { buildListMeta, mayNag, projectStage } from '../../lib/projectStage'
import type { Project } from '../../types'

function relative(dateStr?: string): string {
  if (!dateStr) return 'not started yet'
  const ms = Date.now() - new Date(dateStr).getTime()
  const days = Math.floor(ms / (1000 * 60 * 60 * 24))
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days}d ago`
  if (days < 30) return `${Math.floor(days / 7)}w ago`
  return `${Math.floor(days / 30)}mo ago`
}

/** Build-list things wait without a day count; ideas never sit in this row. */
const metaFor = (p: Project) => mayNag(p) ? relative(p.last_active || p.updated_at) : buildListMeta(p)

export function EverythingElseMini({
  onExpandedChange,
}: {
  /** Fires when the suggestions deck opens or closes, so the page can
   *  clear what sits below it — same rule the answer card follows. The
   *  deck is a full surface of its own; leaving two more sections under
   *  it is the menu the whole stack exists to avoid. */
  onExpandedChange?: (expanded: boolean) => void
} = {}) {
  // The one on the "Finish next" card above isn't shown twice.
  const all = useProjectStore(s => s.allProjects)
  const focusId = useFocusProjectId()
  const finishing = pickFinishNext((all ?? []).filter(p => p.id !== focusId), readSkips())?.project.id
  const recent = useRecentNonPriorityProjects(3).filter(p => projectStage(p) !== 'idea' && p.id !== finishing).slice(0, 2)
  const upNext = useUpNextMiniProjects().filter(p => projectStage(p) !== 'idea' && p.id !== finishing).slice(0, 2)
  // "Suggest a project" was three taps down — behind the answer card's
  // "or steer it", then "browse the full deck" — which is a long way to
  // bury the harness's most distinctive move. It belongs at the end of
  // this row: you swipe past what already exists, and the last card is
  // the one that offers something that doesn't yet.
  //
  // Which also means this row is never empty, so there's no longer an
  // empty state to hide: a shelf with nothing warm on it is exactly when
  // a suggestion is worth the most.
  const [showIdeas, setShowIdeas] = useState(false)
  useEffect(() => { onExpandedChange?.(showIdeas) }, [showIdeas, onExpandedChange])

  // The suggest card renders before projects load, and with snap-mandatory
  // Chrome keeps whatever card was snapped in view when new ones are added
  // in front of it -- so the row opened scrolled to its end, the first
  // project cut off at the left. Back to the start whenever the cards change.
  const rowRef = useRef<HTMLDivElement>(null)
  const cardKey = [...recent, ...upNext].map(p => p.id).join(',')
  useLayoutEffect(() => {
    if (rowRef.current) rowRef.current.scrollLeft = 0
  }, [cardKey])

  return (
    <div className="space-y-3">
      {/* scroll-pl-5 matters: with `snap-mandatory`, the browser snaps the
          first card's start edge to the SCROLLPORT edge, which ignores
          padding-left — so the row's px-5 got eaten and card one sat flush
          against the screen. scroll-padding moves the snap line itself, and
          matches HomePage's px-5 / sm:px-6 / lg:px-8 gutters.
          items-stretch + h-full on the card (not just the wrapper) is what
          keeps a 2-line title and a 1-line title the same height; without
          it the wrapper stretched but the card inside stayed content-sized. */}
      <div ref={rowRef} className="shelf-fade flex items-stretch gap-3 overflow-x-auto pb-2 -mx-5 px-5 scroll-pl-5 scroll-pr-5 sm:-mx-6 sm:px-6 sm:scroll-pl-6 sm:scroll-pr-6 lg:-mx-8 lg:px-8 lg:scroll-pl-8 lg:scroll-pr-8 snap-x snap-mandatory scrollbar-hide">
        {recent.map(p => (
          <div key={p.id} className="flex-shrink-0 w-[70vw] max-w-[260px] snap-start flex">
            <ProjectMiniCard project={p} variant="glass" meta={metaFor(p)} />
          </div>
        ))}
        {upNext.map(p => (
          <div key={p.id} className="flex-shrink-0 w-[70vw] max-w-[260px] snap-start flex">
            <ProjectMiniCard
              project={p}
              variant="glass"
              meta={p.up_next_position != null ? `#${p.up_next_position} in queue` : 'in queue'}
            />
          </div>
        ))}

        {/* Dashed rather than glass or ghost: the other cards are projects
            that already exist, and this one isn't a project yet. The
            chevron flips with state so it reads as a toggle even mid-scroll,
            not as a stub project card. */}
        <div className="flex-shrink-0 w-[70vw] max-w-[260px] snap-start flex">
          <button
            onClick={() => setShowIdeas(v => !v)}
            aria-expanded={showIdeas}
            className="w-full h-full rounded-2xl px-4 py-4 text-left flex flex-col justify-end gap-2 transition-colors"
            style={{
              border: '1px dashed rgba(var(--brand-primary-rgb), 0.30)',
              background: showIdeas ? 'rgba(var(--brand-primary-rgb), 0.06)' : 'transparent',
            }}
          >
            <ChevronDown
              className="h-4 w-4 transition-transform"
              style={{ transform: showIdeas ? 'rotate(180deg)' : 'none', opacity: 0.6 }}
            />
            <span className="text-[15px] leading-snug font-medium">
              {showIdeas ? 'Hide suggestions' : 'Suggest a project'}
            </span>
            {recent.length + upNext.length === 0 && !showIdeas && (
              <span className="text-[12px] leading-snug" style={{ color: 'var(--mut)' }}>
                Capture a few notes first — I’ll pitch ideas from them.
              </span>
            )}
          </button>
        </div>
      </div>

      {/* onClose mirrors the row's own toggle — the deck can be closer to
          where you're actually reading than the toggle card is once you've
          scrolled the row away. */}
      {showIdeas && <ProjectIdeasHome startExpanded onClose={() => setShowIdeas(false)} />}
    </div>
  )
}
