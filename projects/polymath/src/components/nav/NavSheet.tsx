/**
 * The switcher: a full-screen sheet of four colour blocks, plus Record,
 * Search and Settings. Opens from the page-name pill in the header.
 */

import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sun, LayoutPanelTop, FileText, Heart, Mic, Search, Settings, X } from 'lucide-react'
import { PLACES, type PlaceId } from '../../lib/navPlaces'
import { useProjectStore } from '../../stores/useProjectStore'

const ICONS = { today: Sun, projects: LayoutPanelTop, notes: FileText, taste: Heart } as const

interface NavSheetProps {
  open: boolean
  onClose: () => void
  current: PlaceId | null
}

export function NavSheet({ open, onClose, current }: NavSheetProps) {
  const navigate = useNavigate()
  const projects = useProjectStore(s => s.projects)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open) return null

  const live = projects.find(p => p.state === 'live')
  const others = Math.max(0, projects.filter(p => p.status !== 'completed').length - (live ? 1 : 0))
  const blurbFor = (id: PlaceId, fallback: string): string => {
    if (id === 'today') return current === 'today' ? 'You are here' : 'One thing to carry'
    if (id === 'projects' && live) return others > 0 ? `${live.title} + ${others} more` : live.title
    return fallback
  }

  const go = (path: string) => { onClose(); navigate(path) }
  const record = () => {
    onClose()
    window.setTimeout(() => window.dispatchEvent(new Event('openVoiceCapture')), 60)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Go to"
      className="fixed inset-0 z-[26000] flex flex-col overflow-y-auto"
      style={{ background: 'var(--ink)', paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div className="mx-auto w-full max-w-2xl px-[18px] pt-4 pb-8 flex flex-col flex-1">
        <div className="flex items-center justify-between mb-4">
          <button type="button" onClick={onClose} className="nav-pill" aria-label="Close">
            <X className="h-4 w-4" aria-hidden /> Close
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={() => go('/search')} className="masthead-action" aria-label="Search">
              <Search className="h-5 w-5" />
            </button>
            <button type="button" onClick={() => go('/settings')} className="masthead-action" aria-label="Settings">
              <Settings className="h-5 w-5" />
            </button>
          </div>
        </div>

        <p className="font-display text-[28px] mb-3" style={{ fontWeight: 600 }}>Theseus</p>

        <div className="grid grid-cols-2 gap-2.5">
          {PLACES.map(place => {
            const Icon = ICONS[place.id]
            const here = place.id === current
            return (
              <button
                key={place.id}
                type="button"
                onClick={() => go(place.path)}
                aria-current={here ? 'page' : undefined}
                className="nav-block text-left"
                style={{
                  background: place.colour,
                  outline: here ? '3px solid var(--txt)' : 'none',
                  outlineOffset: '2px',
                }}
              >
                <Icon className="h-6 w-6" aria-hidden />
                <span className="mt-auto">
                  <span className="block font-display text-[26px] leading-tight">{place.label}</span>
                  <span className="block text-[13px] leading-snug mt-0.5">{blurbFor(place.id, place.blurb)}</span>
                </span>
              </button>
            )
          })}
        </div>

        <button type="button" onClick={record} className="nav-record mt-2.5">
          <Mic className="h-5 w-5" aria-hidden /> Record a thought
        </button>
        <p className="text-center text-[13px] mt-4" style={{ color: 'var(--brand-text-muted)' }}>
          Search and settings stay top right.
        </p>
      </div>
    </div>
  )
}
