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

function SpecimenWatermark({ id }: { id: PlaceId }) {
  const shared = 'pointer-events-none absolute -right-3 -top-3 text-[rgba(17,21,42,0.08)]'
  if (id === 'today') {
    return (
      <svg width="112" height="112" viewBox="0 0 112 112" fill="none" aria-hidden="true" className={shared}>
        <circle cx="56" cy="56" r="22" stroke="currentColor" strokeWidth="2.5" />
        <path d="M56 10v16M56 86v16M10 56h16M86 56h16M23.5 23.5l11.3 11.3M77.2 77.2l11.3 11.3M88.5 23.5L77.2 34.8M34.8 77.2L23.5 88.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    )
  }
  if (id === 'projects') {
    return (
      <svg width="116" height="96" viewBox="0 0 116 96" fill="none" aria-hidden="true" className={shared}>
        <circle cx="44" cy="48" r="28" stroke="currentColor" strokeWidth="2.5" />
        <circle cx="72" cy="48" r="28" stroke="currentColor" strokeWidth="2.5" />
      </svg>
    )
  }
  if (id === 'notes') {
    return (
      <svg width="112" height="108" viewBox="0 0 112 108" fill="none" aria-hidden="true" className={shared}>
        <path d="M26 16v76M14 30h84M14 48h84M14 66h84M14 84h84" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    )
  }
  return (
    <svg width="112" height="112" viewBox="0 0 112 112" fill="none" aria-hidden="true" className={shared}>
      <circle cx="56" cy="56" r="40" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="56" cy="56" r="27" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="56" cy="56" r="14" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="56" cy="56" r="4" fill="currentColor" />
    </svg>
  )
}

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
      style={{ background: 'var(--brand-bg)', color: 'var(--txt)', paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div className="mx-auto w-full max-w-2xl px-[18px] pt-4 pb-[max(2rem,env(safe-area-inset-bottom))] flex flex-col flex-1">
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

        <div className="flex items-center gap-2.5 mb-3">
          <img
            src="/favicon.svg"
            alt=""
            aria-hidden="true"
            className="w-7 h-7 rounded-lg flex-shrink-0"
            style={{ border: '1px solid var(--edge-bold)' }}
          />
          <p className="font-display text-[28px] leading-none" style={{ fontWeight: 600, color: 'var(--txt)' }}>Theseus</p>
        </div>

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
                className="nav-block relative overflow-hidden text-left transition-transform active:translate-x-[1px] active:translate-y-[1px]"
                style={{
                  background: place.colour,
                  border: '1.5px solid #11152a',
                  boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.28)',
                  color: '#11152a',
                  outline: here ? '3px solid var(--txt)' : 'none',
                  outlineOffset: '2px',
                }}
              >
                <SpecimenWatermark id={place.id} />
                <div className="relative z-10 flex items-center justify-between w-full">
                  <Icon className="h-6 w-6" aria-hidden />
                  <span className="font-mono text-[15px] font-bold leading-none" aria-hidden="true">→</span>
                </div>
                <span className="relative z-10 mt-auto">
                  <span className="block font-display text-[26px] leading-tight">{place.label}</span>
                  <span className="block text-[13px] leading-snug mt-0.5">{blurbFor(place.id, place.blurb)}</span>
                </span>
              </button>
            )
          })}
        </div>

        <button
          type="button"
          onClick={record}
          className="nav-record mt-2.5 transition-transform active:translate-x-[1px] active:translate-y-[1px]"
          style={{
            background: 'var(--peach)',
            color: '#11152a',
            border: '1.5px solid #11152a',
            boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.28)',
          }}
        >
          <Mic className="h-5 w-5" aria-hidden /> Record a thought
        </button>
        <p className="text-center text-[13px] mt-4" style={{ color: 'var(--brand-text-muted)' }}>
          Search and settings stay top right.
        </p>
      </div>
    </div>
  )
}
