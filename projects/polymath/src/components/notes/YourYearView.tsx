/**
 * "Your year": the single unified reflection room — what your ideas became
 * (each thing made this year beside the words it started as), the note from a year ago
 * today (when there is one), the 52-week YearLedger days-worked grid, monthly
 * postcard, your Portrait ("How you've changed" and
 * "What you keep coming back to"). The notes themselves live on the Notes
 * tab; they are not listed a second time here.
 */

import { useEffect, useState } from 'react'
import { YearAgo } from '../home/YearAgo'
import { YearLedger } from '../you/YearLedger'
import { YourPortrait } from './YourPortrait'
import { api } from '../../lib/apiClient'
import { useProjectStore } from '../../stores/useProjectStore'

export function YourYearView() {
  const projects = useProjectStore(s => s.allProjects)
  const fetchProjects = useProjectStore(s => s.fetchProjects)
  const [postcard, setPostcard] = useState<{ monthLabel: string; lines: string[] } | null>(null)


  useEffect(() => {
    if (projects.length === 0) void fetchProjects()
  }, [projects.length, fetchProjects])

  useEffect(() => {
    let cancelled = false
    const now = new Date()
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const cacheKey = `monthly-postcard:${monthKey}`
    try {
      const cached = sessionStorage.getItem(cacheKey)
      if (cached) {
        setPostcard(JSON.parse(cached))
        return
      }
    } catch { /* ignore storage errors */ }

    api.get(`utilities?resource=monthly-postcard&month=${monthKey}`, { timeout: 20_000 })
      .then((d: unknown) => {
        if (cancelled) return
        const pc = (d as { postcard?: { monthLabel: string; lines: string[] } | null })?.postcard ?? null
        if (pc) {
          setPostcard(pc)
          try { sessionStorage.setItem(cacheKey, JSON.stringify(pc)) } catch { /* ignore */ }
        }
      })
      .catch(() => {})

    return () => { cancelled = true }
  }, [])

  return (
    <div className="space-y-8">
      <YearAgo />

      <YearLedger />

      {postcard && (
        <section aria-label="Monthly postcard" className="space-y-2">
          <h2 className="type-lead">{postcard.monthLabel}</h2>
          <div className="space-y-2">
            {postcard.lines.map((line, i) => (
              <p
                key={i}
                className="text-[15px] leading-relaxed"
                style={{ fontFamily: 'var(--brand-font-reading)', color: 'var(--txt)' }}
              >
                {line}
              </p>
            ))}
          </div>
        </section>
      )}

      <YourPortrait />
    </div>
  )
}
