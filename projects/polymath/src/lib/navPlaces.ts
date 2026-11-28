/**
 * Where you are, in words.
 *
 * The header shows one word for the page you're on (a pill that opens the
 * switcher sheet). On a deeper page the pill turns into a back link to its
 * parent. Pure, so it can be tested without a router.
 */

export type PlaceId = 'today' | 'projects' | 'notes' | 'taste'

export interface Place {
  id: PlaceId
  label: string
  path: string
  /** Tint for the switcher block (a CSS variable from ink-pastel.css). */
  colour: string
  blurb: string
}

export const PLACES: Place[] = [
  { id: 'today', label: 'Today', path: '/', colour: 'var(--butter)', blurb: 'One thing to carry' },
  { id: 'projects', label: 'Projects', path: '/projects', colour: 'var(--mint)', blurb: 'What you make' },
  { id: 'notes', label: 'Notes', path: '/memories', colour: 'var(--lilac)', blurb: 'Notes, made, your year' },
  { id: 'taste', label: 'Taste', path: '/lists', colour: 'var(--lime)', blurb: 'Lists and reading' },
]

export interface HeaderState {
  /** Hide the whole header (reader, onboarding, login). */
  hidden: boolean
  /** The word in the pill. */
  label: string
  /** Set on deeper pages: tapping goes here instead of opening the sheet. */
  backTo: string | null
  /** The top-level place this page belongs to, if any. */
  place: PlaceId | null
}

const HIDDEN = [/^\/onboarding/, /^\/login/, /^\/share-target/, /^\/reading\/[^/]+/]

export function headerFor(pathname: string): HeaderState {
  if (HIDDEN.some(r => r.test(pathname))) return { hidden: true, label: '', backTo: null, place: null }

  const top = (id: PlaceId): HeaderState => ({
    hidden: false,
    label: PLACES.find(p => p.id === id)!.label,
    backTo: null,
    place: id,
  })
  const deeper = (label: string, backTo: string, place: PlaceId | null): HeaderState => ({
    hidden: false, label, backTo, place,
  })

  if (pathname === '/') return top('today')
  if (pathname === '/projects') return top('projects')
  if (pathname === '/memories') return top('notes')
  if (pathname === '/lists') return top('taste')

  if (pathname.startsWith('/projects/')) return deeper('Projects', '/projects', 'projects')
  if (pathname.startsWith('/lists/') || pathname === '/favourites' || pathname === '/reading' || pathname === '/rss') {
    return deeper('Taste', '/lists', 'taste')
  }
  if (pathname === '/made') return deeper('Notes', '/memories', 'notes')
  if (pathname === '/you') return deeper('Settings', '/settings', null)
  if (pathname === '/bedtime') return deeper('Today', '/', 'today')

  if (pathname === '/settings') return { hidden: false, label: 'Settings', backTo: null, place: null }
  if (pathname === '/search') return { hidden: false, label: 'Search', backTo: null, place: null }
  return { hidden: false, label: 'Today', backTo: '/', place: null }
}
