/**
 * The header of a project page: its photo (or a small print motif), title,
 * one quiet status line, and the "⋯" menu that holds cover, graveyard
 * and delete. Flat, 1px ink edge, no offset shadows (Ink & Pastel).
 */

import { useState, type ReactNode } from 'react'
import { Loader2, MoreVertical } from 'lucide-react'
import { CoverImg } from './CoverImg'
import { InlineEdit } from './InlineEdit'
import { inferProjectMedium, RisographMotif } from './projectMedium'
import { regenerateProjectCover, resetProjectCoverToAI } from '../../hooks/useProjectCover'
import { useToast } from '../ui/toast'
import { isRetired } from '../../utils/projectStatus'
import type { Project } from '../../types'

const MENU_ITEM = 'w-full px-4 py-3 text-left text-[15px] font-semibold rounded-xl min-h-[44px] transition-colors hover:bg-[var(--raised-2)]'

export function ProjectHero({ project, pastel, heroPhoto, overview, statusLine, waiting, onWaitIsOver, onRename, onGraveyard, onDelete, onCoverChanged }: {
  project: Project
  pastel: { bg: string; ink: string }
  heroPhoto: string | null
  /** What it is, two lines, under the title. */
  overview?: ReactNode
  statusLine: string
  waiting: string | null
  onWaitIsOver: () => void
  onRename: (title: string) => Promise<void>
  onGraveyard: () => void
  onDelete: () => void
  onCoverChanged: () => Promise<void>
}) {
  const [showMenu, setShowMenu] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const { addToast } = useToast()
  const medium = inferProjectMedium(project)

  const changeCover = async () => {
    if (regenerating) return
    setShowMenu(false)
    setRegenerating(true)
    const fromPhoto = (project.metadata as { cover_source?: string } | undefined)?.cover_source === 'output'
    try {
      const url = fromPhoto ? await resetProjectCoverToAI(project.id) : await regenerateProjectCover(project.id)
      if (url) {
        await onCoverChanged()
        addToast({ title: 'New cover', variant: 'success' })
      } else {
        addToast({ title: 'Could not change the cover', variant: 'destructive' })
      }
    } catch (error) {
      addToast({
        title: 'Could not change the cover',
        description: error instanceof Error ? error.message : 'Try again in a moment.',
        variant: 'destructive',
      })
    } finally {
      setRegenerating(false)
    }
  }

  return (
    <div className="relative">
      <div className="on-pastel rounded-[18px] relative" style={{ background: pastel.bg, border: '1px solid #11152a' }}>
        {heroPhoto ? (
          <div className="relative border-b border-[#11152a] overflow-hidden rounded-t-[16.5px]">
            <CoverImg src={heroPhoto} frame={16 / 9} priority />
            {regenerating && (
              <div className="absolute inset-0 bg-[#11152a]/55 flex items-center justify-center gap-2 text-[#f7f3ea] text-[13px] font-semibold">
                <Loader2 className="h-4 w-4 animate-spin" />
                Generating cover…
              </div>
            )}
          </div>
        ) : (
          <div
            className="px-4 py-3 pr-16 flex items-center border-b border-[#11152a]/20 rounded-t-[16.5px]"
            style={{ background: 'rgba(255, 255, 255, 0.28)' }}
          >
            <RisographMotif kind={medium.kind} />
          </div>
        )}

        <div className="p-4">
          <h1 className="page-hero text-[28px] leading-tight break-words pr-10" style={{ color: pastel.ink }}>
            <InlineEdit value={project.title} label="the project name" onSave={onRename} />
          </h1>
          {overview && <div className="mt-2">{overview}</div>}
          {statusLine && (
            <p className="text-[13px] font-semibold mt-2" style={{ color: '#1d2243' }}>{statusLine}</p>
          )}
          {waiting && (
            <button
              type="button"
              onClick={onWaitIsOver}
              className="mt-2 min-h-[44px] text-[15px] font-semibold underline underline-offset-4"
              style={{ color: pastel.ink }}
            >
              It’s here, I can start
            </button>
          )}
        </div>
      </div>

      {/* Kept outside .on-pastel so Dark Ink theme variables stay readable */}
      <div className="absolute right-3 top-3">
        <div className="relative">
          <button
            onClick={() => setShowMenu(!showMenu)}
            className="relative z-20 w-11 h-11 rounded-xl flex items-center justify-center"
            style={{ background: '#f7f3ea', color: '#11152a', border: '1px solid #11152a' }}
            aria-label="More options"
          >
            <MoreVertical className="h-5 w-5" />
          </button>

          {showMenu && (
            <>
              <div className="fixed inset-0 z-50" onClick={() => setShowMenu(false)} />
              <div
                className="absolute right-0 top-full mt-2 w-52 max-w-[calc(100vw-2rem)] p-2 z-[60] rounded-2xl"
                style={{
                  background: 'var(--raised)',
                  color: 'var(--brand-text-primary)',
                  border: '1.5px solid var(--edge-bold)',
                  boxShadow: 'var(--shadow-offset)',
                }}
              >
                <button
                  onClick={() => { void changeCover() }}
                  disabled={regenerating}
                  className={`${MENU_ITEM} disabled:opacity-50`}
                  style={{ color: 'var(--brand-text-primary)' }}
                >
                  {regenerating ? 'Changing cover…' : 'New cover'}
                </button>
                {!isRetired(project.status) && (
                  <button
                    onClick={() => { setShowMenu(false); onGraveyard() }}
                    className={MENU_ITEM}
                    style={{ color: 'var(--brand-text-primary)' }}
                  >
                    Send to graveyard
                  </button>
                )}
                <button
                  onClick={() => { setShowMenu(false); onDelete() }}
                  className={MENU_ITEM}
                  style={{ color: 'rgb(var(--color-error-rgb))' }}
                >
                  Delete
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
