/**
 * The walk episode on the thing to carry: about three minutes, two voices
 * (api/_lib/walk-episode.ts). Made only when you tap "Make a walk episode",
 * never overnight. While it is being made there is a progress bar (it takes
 * about a minute); once it is ready there is a player with the usual
 * controls. Hidden until the database side exists, so it never shows a
 * button that can't work.
 */

import { useEffect, useRef, useState } from 'react'
import { Headphones, Loader2 } from 'lucide-react'
import { api } from '../../lib/apiClient'

interface Episode { available?: boolean; status?: 'none' | 'making' | 'ready' | 'failed'; url?: string | null; seconds?: number | null; carry?: string | null }

const BASE = 'utilities?resource=walk-episode'
/** About how long making one takes, for the progress bar. */
const EXPECTED_SECONDS = 60

/** How far along the bar sits: steady at first, never quite full until done. */
export function progressFor(elapsedSeconds: number): number {
  return Math.min(0.95, 1 - Math.exp(-elapsedSeconds / (EXPECTED_SECONDS * 0.7)))
}

export function WalkEpisode({ sparkId }: { sparkId: string }) {
  const [ep, setEp] = useState<Episode | null>(null)
  const [making, setMaking] = useState(false)
  const [failed, setFailed] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const audio = useRef<HTMLAudioElement | null>(null)
  const activeSparkId = useRef(sparkId)
  activeSparkId.current = sparkId

  useEffect(() => {
    let live = true
    setEp(null); setFailed(false); setMaking(false)
    api.get(`${BASE}&spark_id=${encodeURIComponent(sparkId)}&_t=${Date.now()}`)
      .then((d: Episode | null) => { if (live) setEp(d) })
      .catch(() => {})
    return () => { live = false; audio.current?.pause() }
  }, [sparkId])

  useEffect(() => {
    if (ep?.status !== 'making') return
    let live = true
    const id = window.setInterval(() => {
      api.get(`${BASE}&spark_id=${encodeURIComponent(sparkId)}&_t=${Date.now()}`)
        .then((d: Episode | null) => { if (live && d) setEp(d) })
        .catch(() => {})
    }, 3000)
    return () => { live = false; window.clearInterval(id) }
  }, [ep?.status, sparkId])

  const working = making || ep?.status === 'making'
  useEffect(() => {
    if (!working) { setElapsed(0); return }
    const id = window.setInterval(() => setElapsed(e => e + 1), 1000)
    return () => window.clearInterval(id)
  }, [working])

  if (!ep?.available) return null

  const make = async () => {
    const targetSparkId = sparkId
    setMaking(true); setFailed(false)
    try {
      const d = (await api.post(BASE, { spark_id: targetSparkId }, { timeout: 100_000 })) as Episode | null
      if (activeSparkId.current !== targetSparkId) return
      if ((d?.status === 'ready' && d.url) || d?.status === 'making') setEp(d); else setFailed(true)
    } catch {
      if (activeSparkId.current !== targetSparkId) return
      setFailed(true)
    }
    setMaking(false)
  }

  if (ep.status === 'ready' && ep.url) {
    const mins = ep.seconds ? Math.max(1, Math.round(ep.seconds / 60)) : null
    return (
      <div className="mt-3">
        <p className="eyebrow mb-1.5">Walk episode{mins ? ` · ${mins} min` : ''}</p>
        <audio ref={audio} controls preload="none" src={ep.url} className="w-full h-11" aria-label="Walk episode" />
        {ep.carry && <p className="text-[13px] mt-1.5" style={{ color: 'var(--brand-text-secondary)' }}>To carry: {ep.carry}</p>}
      </div>
    )
  }

  if (working) {
    const pct = Math.round(progressFor(elapsed) * 100)
    return (
      <div className="mt-3" role="status" aria-live="polite">
        <p className="text-[14px] flex items-center gap-2" style={{ color: 'var(--brand-text-secondary)' }}>
          <Loader2 className="h-4 w-4 animate-spin" /> Making your walk episode. About a minute.
        </p>
        <div className="mt-2 h-2 rounded-full overflow-hidden" style={{ background: 'var(--raised-2)' }} aria-hidden>
          <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--peach)', transition: 'width 1s linear' }} />
        </div>
      </div>
    )
  }

  return (
    <div className="mt-3">
      <button type="button" onClick={make} className="quiet-pill min-h-[44px] px-4 inline-flex items-center gap-2 text-[14px] font-medium" style={{ color: 'rgb(var(--brand-primary-rgb))' }}>
        <Headphones className="h-4 w-4" /> Make a walk episode
      </button>
      {(failed || ep.status === 'failed') && <p className="text-[13px] mt-1.5" style={{ color: 'var(--brand-text-muted)' }}>That did not work. Try again.</p>}
    </div>
  )
}
