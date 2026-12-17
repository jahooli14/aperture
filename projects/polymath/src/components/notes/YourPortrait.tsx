/**
 * The two portrait parts of "Your year": how you've changed, and the few lines
 * your notes keep returning to (rows, tap one to see what it rests on).
 */

import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/apiClient'

interface PortraitLineRow { kind: string; id: string; title: string; at?: string }
interface PortraitLine { name: string; rows: PortraitLineRow[]; first?: string; last?: string }
interface PortraitPayload { portrait?: { lines?: PortraitLine[]; shifts?: string[] } | null }

const PORTRAIT_KIND: Record<string, string> = {
  project: 'Project',
  memory: 'Note',
  fragment: 'Note',
  list_item: 'List',
  answer: 'Your answer',
  article: 'Article',
}

function formatPortraitMonth(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

const READING = { fontFamily: 'var(--brand-font-reading)' } as const

export function YourPortrait() {
  const [lines, setLines] = useState<PortraitLine[] | null>(null)
  const [shifts, setShifts] = useState<string[]>([])
  const [failed, setFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [openLine, setOpenLine] = useState<number | null>(null)

  const apply = useCallback((d: unknown) => {
    const p = (d as PortraitPayload)?.portrait
    setLines(p?.lines ?? [])
    setShifts(Array.isArray(p?.shifts) ? p.shifts : [])
    setFailed(false)
  }, [])

  useEffect(() => {
    let cancelled = false
    api.get('utilities?resource=portrait', { timeout: 60_000 })
      .then((d: unknown) => { if (!cancelled) apply(d) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [apply])

  const refresh = useCallback(async () => {
    if (refreshing) return
    setRefreshing(true)
    setFailed(false)
    try {
      apply(await api.post('utilities?resource=portrait', {}, { timeout: 60_000 }))
    } catch {
      setFailed(true)
    } finally {
      setRefreshing(false)
    }
  }, [refreshing, apply])

  return (
    <>
      {shifts.length > 0 && (
        <section aria-label="How you've changed" className="space-y-3">
          <h2 className="type-lead">How you’ve changed</h2>
          <div className="space-y-3 pl-4" style={{ borderLeft: '3px solid var(--butter)' }}>
            {shifts.map((shift, i) => (
              <p key={i} className="text-[15px] leading-relaxed" style={{ ...READING, color: 'var(--txt)' }}>{shift}</p>
            ))}
          </div>
        </section>
      )}

      {!(lines?.length === 0 && !failed) && (
        <section aria-label="What you keep coming back to" className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="type-lead">What you keep coming back to</h2>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={refreshing}
              className="text-[13px] min-h-[44px] px-1 flex-shrink-0"
              style={{ color: 'var(--brand-text-muted)' }}
              aria-label="Refresh portrait"
            >
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>

          {failed && (
            <p className="text-[15px] py-3" style={{ ...READING, color: 'var(--brand-text-secondary)' }}>
              Couldn’t load this just now.{' '}
              <button type="button" className="underline" onClick={() => void refresh()} disabled={refreshing}>
                Try again
              </button>
            </p>
          )}

          {!failed && lines === null && (
            <p className="text-[15px] py-3" style={{ ...READING, color: 'var(--brand-text-muted)' }}>Reading your notes…</p>
          )}

          {lines && lines.length > 0 && (
            <ul style={{ borderTop: '1px solid var(--edge)' }}>
              {lines.map((l, i) => {
                const isOpen = openLine === i
                return (
                  <li key={l.name} style={{ borderBottom: '1px solid var(--edge)' }}>
                    <button
                      type="button"
                      className="w-full text-left py-3 min-h-[56px] flex items-start justify-between gap-4"
                      onClick={() => setOpenLine(isOpen ? null : i)}
                      aria-expanded={isOpen}
                    >
                      <span className="min-w-0">
                        <span className="block type-lead" style={{ color: 'var(--txt)' }}>{l.name}</span>
                        <span className="block text-[13px] mt-0.5" style={{ color: 'var(--brand-text-muted)' }}>
                          {l.rows.length} {l.rows.length === 1 ? 'note' : 'notes'}
                          {l.first ? ` · since ${formatPortraitMonth(l.first)}` : ''}
                        </span>
                      </span>
                      <span className="text-[15px] flex-shrink-0 mt-0.5" style={{ color: 'var(--brand-text-muted)' }} aria-hidden>
                        {isOpen ? '↑' : '→'}
                      </span>
                    </button>
                    {isOpen && (
                      <ul className="pb-4 space-y-2">
                        {l.rows.map(r => (
                          <li key={r.id} className="text-[15px] leading-relaxed" style={{ ...READING, color: 'var(--brand-text-secondary)' }}>
                            {r.title}
                            <span className="text-[13px]" style={{ color: 'var(--brand-text-muted)', fontFamily: 'inherit' }}>
                              {' · '}{PORTRAIT_KIND[r.kind] ?? r.kind}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}
    </>
  )
}
