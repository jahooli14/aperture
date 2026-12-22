import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

const TITLES: [RegExp, string][] = [
  [/^\/$/, 'Today'],
  [/^\/memories/, 'Notes'],
  [/^\/projects\/.+/, 'Project'],
  [/^\/projects/, 'Projects'],
  [/^\/reading\/.+/, 'Reading'],
  [/^\/reading/, 'Reading'],
  [/^\/lists\/.+/, 'List'],
  [/^\/(lists|favourites)/, 'Likes'],
  [/^\/podcast/, 'Podcast'],
  [/^\/search/, 'Search'],
  [/^\/settings/, 'Settings'],
]

/** Keeps the browser tab and task-switcher title in step with the page. */
export function RouteTitle() {
  const { pathname } = useLocation()
  useEffect(() => {
    const hit = TITLES.find(([re]) => re.test(pathname))
    document.title = hit ? `${hit[1]} · Theseus` : 'Theseus'
  }, [pathname])
  return null
}
