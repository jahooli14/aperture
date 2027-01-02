/**
 * Clean top header:
 * - On top-level tabs (Today, Projects, Notes, Taste): page title + date (on Today)
 *   on the left, Search + Settings on the right.
 * - On deeper pages: `< Back` pill link (`state.backTo`) only.
 * - Settings and Search: just their name.
 */

import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ChevronLeft, Headphones, Search, Settings, Sparkles } from 'lucide-react'
import { headerFor } from '../../lib/navPlaces'
import { useAuthContext } from '../../contexts/AuthContext'
import { getActiveMakingId } from '../../lib/vennPodcast'
import { usePodcastPlayerStore } from '../../stores/usePodcastPlayerStore'
import { useEffect, useState } from 'react'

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
  const state = headerFor(pathname)

  // A dot on the headphones while an episode is being made or a ready episode
  // hasn't been listened to yet, so the one way into the podcast also says when
  // something is waiting there.
  const [making, setMaking] = useState(() => !!getActiveMakingId())
  const readyEpisodeIds = usePodcastPlayerStore(s => s.readyEpisodeIds)
  const listenedIds = usePodcastPlayerStore(s => s.listenedIds)
  const hasUnlistened = readyEpisodeIds.some(id => !listenedIds.includes(id))
  useEffect(() => {
    const check = () => setMaking(!!getActiveMakingId())
    check()
    window.addEventListener('venn-making', check)
    window.addEventListener('storage', check)
    const id = window.setInterval(check, 15_000)
    return () => {
      window.removeEventListener('venn-making', check)
      window.removeEventListener('storage', check)
      window.clearInterval(id)
    }
  }, [pathname])

  if (!user || state.hidden) return null

  const isTopTab = !state.backTo && state.place !== null
  const stamp = state.place === 'today' ? todayStampParts() : null

  return (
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
                    boxShadow: 'var(--shadow-offset)',
                  }}
                  aria-label={`${stamp.weekday} ${stamp.month} ${stamp.day}`}
                >
                  <span className="font-display text-[19px] font-extrabold leading-none tabular-nums">
                    {stamp.day}
                  </span>
                  <span
                    className="flex flex-col leading-[1.05] text-[11px] font-bold uppercase tracking-[0.1em]"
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
            {/* Listen lives on Today, where takes become episodes, and
                anywhere while one is being made or waiting unlistened. */}
            {pathname !== '/podcast' && (state.place === 'today' || making || hasUnlistened) && (
              <button
                type="button"
                className="masthead-action"
                aria-label={
                  making
                    ? 'Podcast (an episode is being made)'
                    : hasUnlistened
                      ? 'Podcast (new episode ready)'
                      : 'Podcast'
                }
                title="Podcast"
                onClick={() => navigate('/podcast')}
                style={{ position: 'relative' }}
              >
                <Headphones className="h-5 w-5" aria-hidden />
                {making ? (
                  <span
                    aria-hidden
                    className="absolute top-1 right-1 h-2.5 w-2.5 rounded-full animate-pulse motion-reduce:animate-none"
                    style={{ background: 'var(--peach)', border: '1.5px solid var(--ink)' }}
                  />
                ) : hasUnlistened ? (
                  <span
                    aria-hidden
                    className="absolute top-1 right-1 h-2 w-2 rounded-full"
                    style={{ background: 'var(--peach)', border: '1.5px solid var(--ink)' }}
                  />
                ) : null}
              </button>
            )}
            {/* Search and Settings live on the four tabs only (Dec 2026, calm
                pass): a deeper page has its back link and nothing to compete. */}
            {isTopTab && (
              <button
                type="button"
                className="masthead-action"
                aria-label="Think with Theseus"
                title="Think with Theseus"
                onClick={() => navigate('/think')}
              >
                <Sparkles className="h-5 w-5" aria-hidden />
              </button>
            )}
            {isTopTab && (
              <button
                type="button"
                className="masthead-action"
                aria-label="Search"
                onClick={() => navigate('/search')}
              >
                <Search className="h-5 w-5" aria-hidden />
              </button>
            )}
            {isTopTab && (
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
  )
}
