/**
 * Clean top header:
 * - On top-level tabs (Today, Projects, Notes, Taste): page title + date (on Today)
 *   on the left, compact Index switcher + Search + Settings on the right.
 * - On deeper pages: `< Back` pill link (`state.backTo`) + Search/Settings.
 */

import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ChevronLeft, LayoutGrid, Search, Settings } from 'lucide-react'
import { headerFor } from '../../lib/navPlaces'
import { useAuthContext } from '../../contexts/AuthContext'
import { NavSheet } from './NavSheet'

export type TheseusTheme = 'paper' | 'ink'
export const THEME_STORAGE_KEY = 'theseus-theme'

export function getStoredTheme(): TheseusTheme {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'ink' ? 'ink' : 'paper'
    }
  } catch {
    // Ignore storage access errors
  }
  return 'paper'
}

export function applyTheseusTheme(theme: TheseusTheme): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme
  }
}

export function setTheseusTheme(theme: TheseusTheme): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(THEME_STORAGE_KEY, theme)
    }
  } catch {
    // Ignore storage access errors
  }
  applyTheseusTheme(theme)
}

// Initialize theme immediately on module load so first paint matches preference.
applyTheseusTheme(getStoredTheme())

function formatTodayLabel(): string {
  const now = new Date()
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(now).toUpperCase()
  const monthDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(now).toUpperCase()
  return `${weekday} · ${monthDay}`
}

export function AppHeader() {
  const { user } = useAuthContext()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const state = headerFor(pathname)

  if (!user || state.hidden) return null

  const isTopTab = !state.backTo && state.place !== null

  return (
    <>
      <header className="app-header">
        <div className="mx-auto w-full max-w-2xl px-5 flex items-center justify-between gap-3">
          {state.backTo ? (
            <Link to={state.backTo} className="nav-pill" aria-label={`Back to ${state.label}`}>
              <ChevronLeft className="h-4 w-4" aria-hidden /> {state.label}
            </Link>
          ) : isTopTab ? (
            <div className="min-w-0 flex items-baseline gap-2.5">
              <h1
                className="font-display text-[22px] font-bold tracking-tight text-[var(--txt)] leading-none truncate"
              >
                {state.label}
              </h1>
              {state.place === 'today' && (
                <span
                  className="mono-meta whitespace-nowrap"
                  style={{ color: 'var(--mut)' }}
                >
                  {formatTodayLabel()}
                </span>
              )}
            </div>
          ) : (
            <h1 className="font-display text-[22px] font-bold tracking-tight text-[var(--txt)] leading-none truncate">
              {state.label}
            </h1>
          )}

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              className="masthead-action px-2.5 gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-wider"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              aria-label="Open page index"
            >
              <LayoutGrid className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Index</span>
            </button>
            {pathname !== '/search' && (
              <button
                type="button"
                className="masthead-action"
                aria-label="Search"
                onClick={() => navigate('/search')}
              >
                <Search className="h-5 w-5" aria-hidden />
              </button>
            )}
            {pathname !== '/settings' && (
              <button
                type="button"
                className="masthead-action"
                aria-label="Settings"
                onClick={() => navigate('/settings')}
              >
                <Settings className="h-5 w-5" aria-hidden />
              </button>
            )}
          </div>
        </div>
      </header>
      <NavSheet open={open} onClose={() => setOpen(false)} current={state.place} />
    </>
  )
}
