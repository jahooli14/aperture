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

function todayStampParts(): { day: string; weekday: string; month: string } {
  const now = new Date()
  return {
    day: new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(now),
    weekday: new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(now).toUpperCase(),
    month: new Intl.DateTimeFormat('en-US', { month: 'short' }).format(now).toUpperCase(),
  }
}

export function AppHeader() {
  const { user } = useAuthContext()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const state = headerFor(pathname)

  if (!user || state.hidden) return null

  const isTopTab = !state.backTo && state.place !== null
  const stamp = state.place === 'today' ? todayStampParts() : null

  return (
    <>
      <header className="app-header">
        <div className="mx-auto w-full max-w-2xl px-5 flex items-center justify-between gap-3">
          {state.backTo ? (
            <Link to={state.backTo} className="nav-pill" aria-label={`Back to ${state.label}`}>
              <ChevronLeft className="h-4 w-4" aria-hidden /> {state.label}
            </Link>
          ) : isTopTab ? (
            <div className="min-w-0 flex items-center gap-2.5">
              {stamp && (
                <div
                  className="on-pastel inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[10px] shrink-0"
                  style={{
                    background: 'var(--butter)',
                    color: '#11152a',
                    border: '1.5px solid #11152a',
                    boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.28)',
                  }}
                  aria-label={`${stamp.weekday} ${stamp.month} ${stamp.day}`}
                >
                  <span className="font-display text-[19px] font-extrabold leading-none tabular-nums">
                    {stamp.day}
                  </span>
                  <span
                    className="flex flex-col leading-[1.05] text-[9px] font-bold uppercase tracking-[0.1em]"
                    style={{ fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)' }}
                  >
                    <span>{stamp.weekday}</span>
                    <span>{stamp.month}</span>
                  </span>
                </div>
              )}
              <h1
                className="font-display text-[24px] font-bold tracking-tight text-[var(--txt)] leading-none truncate"
              >
                {state.label}
              </h1>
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
