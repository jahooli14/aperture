/**
 * "Find me something to read": one article, picked from one thing of yours,
 * with a plain reason that quotes it. Save puts it in Saved to read through
 * the normal save flow; Not useful is remembered and handed to the next
 * search. Pulled on tap, never pushed.
 */

import { useEffect, useState } from 'react'
import { Loader2, Search, ExternalLink } from 'lucide-react'

const FIND_PHASES = [
  'Picking a thread from your notes…',
  'Searching the web…',
  'Checking the article…',
]

interface Find { id: string | null; title: string; why: string; url: string; lead: string; host: string }

interface Props {
  onSave: (url: string) => Promise<boolean>
}

async function call(body: Record<string, unknown>): Promise<Response | null> {
  try {
    return await fetch('/api/reading?resource=read-find', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    return null
  }
}

export function FindToRead({ onSave }: Props) {
  const [find, setFind] = useState<Find | null>(null)
  const [busy, setBusy] = useState(false)
  const [none, setNone] = useState(false)
  const [skipped, setSkipped] = useState<string[]>([])
  const [phaseIdx, setPhaseIdx] = useState(0)

  useEffect(() => {
    let cancelled = false
    fetch('/api/reading?resource=read-find')
      .then(r => (r.ok ? r.json() : null))
      .then((data: { find?: Find | null } | null) => {
        if (!cancelled && data?.find) {
          setFind(data.find)
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!busy) {
      setPhaseIdx(0)
      return
    }
    const id = setInterval(() => {
      setPhaseIdx((i) => Math.min(i + 1, FIND_PHASES.length - 1))
    }, 2800)
    return () => clearInterval(id)
  }, [busy])

  const search = async () => {
    setBusy(true)
    setNone(false)
    const res = await call({ avoid: skipped })
    const data = res?.ok ? ((await res.json()) as { find: Find | null }) : null
    setFind(data?.find ?? null)
    setNone(!data?.find)
    setBusy(false)
  }

  const resolve = async (verdict: 'saved' | 'dismissed') => {
    if (!find) return
    if (find.id) void call({ id: find.id, verdict })
    if (verdict === 'saved') {
      if (!(await onSave(find.url))) return
      setFind(null)
    } else {
      const nextAvoid = [...skipped, find.title]
      setSkipped(nextAvoid)
      setFind(null)
      setBusy(true)
      setNone(false)
      const res = await call({ avoid: nextAvoid })
      const data = res?.ok ? ((await res.json()) as { find: Find | null }) : null
      setFind(data?.find ?? null)
      setNone(!data?.find)
      setBusy(false)
    }
  }

  return (
    <section>
      <h2 className="eyebrow mb-2">Something to read</h2>
      {find ? (
        <div className="pastel-panel on-pastel" style={{ background: 'var(--sky)' }}>
          <p className="text-[13px] font-semibold mb-2">{find.lead}</p>
          <a href={find.url} target="_blank" rel="noreferrer" className="card-title block mb-1" style={{ fontSize: 20 }}>
            {find.title} <ExternalLink className="inline h-4 w-4 align-[-2px]" aria-hidden />
          </a>
          <p className="text-[13px] mb-2">{find.host}</p>
          <p className="text-[15px] mb-4">{find.why}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="neon-button min-h-[48px] px-5" onClick={() => void resolve('saved')}>Save to read</button>
            <button type="button" className="quiet-pill min-h-[48px] px-4" onClick={() => void resolve('dismissed')}>Another</button>
          </div>
        </div>
      ) : (
        <>
          <button
            type="button"
            className="glass-card w-full flex items-center gap-3 px-4 min-h-[56px] text-left"
            onClick={() => void search()}
            disabled={busy}
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin flex-shrink-0" aria-hidden /> : <Search className="h-5 w-5 flex-shrink-0" aria-hidden />}
            <span className="type-lead flex-1">{busy ? FIND_PHASES[phaseIdx] : 'Find me something to read'}</span>
            {busy && (
              <span className="flex items-center gap-1" aria-hidden="true">
                <span className="w-1.5 h-1.5 rounded-full bg-current animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-current animate-bounce" style={{ animationDelay: '140ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-current animate-bounce" style={{ animationDelay: '280ms' }} />
              </span>
            )}
          </button>
          {none && !busy && (
            <p className="text-[13px] mt-2" style={{ color: 'var(--brand-text-muted)' }}>
              Nothing good enough this time. Add a few notes or shelf items, or try again.
            </p>
          )}
        </>
      )}
    </section>
  )
}
