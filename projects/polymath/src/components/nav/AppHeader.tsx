/**
 * The one header: a pill with the name of the page you're on (tap for the
 * switcher), and search + settings top right. On a deeper page the pill is
 * a back link to its parent. Replaces the old bottom tab bar.
 */

import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, ChevronLeft, Search, Settings } from 'lucide-react'
import { headerFor } from '../../lib/navPlaces'
import { useAuthContext } from '../../contexts/AuthContext'
import { NavSheet } from './NavSheet'

export function AppHeader() {
  const { user } = useAuthContext()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const state = headerFor(pathname)

  if (!user || state.hidden) return null

  return (
    <>
      <header className="app-header">
        <div className="mx-auto w-full max-w-2xl px-[18px] flex items-center justify-between">
          {state.backTo ? (
            <Link to={state.backTo} className="nav-pill" aria-label={`Back to ${state.label}`}>
              <ChevronLeft className="h-4 w-4" aria-hidden /> {state.label}
            </Link>
          ) : (
            <button
              type="button"
              className="nav-pill"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              aria-label={`${state.label}. Go to another page`}
            >
              {state.label} <ChevronDown className="h-4 w-4" aria-hidden />
            </button>
          )}
          <div className="flex gap-2">
            {pathname !== '/search' && (
              <button type="button" className="masthead-action" aria-label="Search" onClick={() => navigate('/search')}>
                <Search className="h-5 w-5" />
              </button>
            )}
            {pathname !== '/settings' && (
              <button type="button" className="masthead-action" aria-label="Settings" onClick={() => navigate('/settings')}>
                <Settings className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>
      </header>
      <NavSheet open={open} onClose={() => setOpen(false)} current={state.place} />
    </>
  )
}
