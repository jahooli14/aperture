/**
 * The walk episode on the take: about three minutes, two voices, made once
 * per take (api/_lib/walk-episode.ts). Asks what state it's in; if it isn't
 * made yet, one tap makes it (about a minute). Hidden until the database
 * side exists, so it never shows a button that can't work.
 */

import { useEffect, useRef, useState } from 'react'
import { Headphones, Pause, Play, Loader2 } from 'lucide-react'

interface Episode { available?: boolean; status?: 'none' | 'making' | 'ready' | 'failed'; url?: string | null; seconds?: number | null; carry?: string | null }

const BASE = '/api/utilities?resource=walk-episode'

export function WalkEpisode({ sparkId }: { sparkId: string }) {
  const [ep, setEp] = useState<Episode | null>(null)
  const [making, setMaking] = useState(false)
  const [failed, setFailed] = useState(false)
  const [playing, setPlaying] = useState(false)
  const audio = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    let live = true
    setEp(null); setFailed(false)
    fetch(`${BASE}&spark_id=${encodeURIComponent(sparkId)}`)
      .then(r => (r.ok ? r.json() : null))
      .then((d: Episode | null) => { if (live) setEp(d) })
      .catch(() => {})
    return () => { live = false; audio.current?.pause() }
  }, [sparkId])

  if (!ep?.available) return null

  const make = async () => {
    setMaking(true); setFailed(false)
    try {
      const r = await fetch(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ spark_id: sparkId }) })
      const d = (r.ok ? await r.json() : null) as Episode | null
      if (d?.status === 'ready' && d.url) setEp(d); else setFailed(true)
    } catch { setFailed(true) }
    setMaking(false)
  }

  const toggle = () => {
    if (!ep.url) return
    if (!audio.current) {
      const el = new Audio(ep.url)
      el.onplay = () => setPlaying(true)
      el.onpause = () => setPlaying(false)
      el.onended = () => setPlaying(false)
      audio.current = el
    }
    if (playing) audio.current.pause(); else void audio.current.play().catch(() => setPlaying(false))
  }

  if (ep.status === 'ready' && ep.url) {
    const mins = ep.seconds ? Math.max(1, Math.round(ep.seconds / 60)) : null
    return (
      <div className="mt-3">
        <button type="button" onClick={toggle} className="quiet-pill min-h-[40px] px-4 inline-flex items-center gap-2 text-[14px] font-medium" style={{ color: 'rgb(var(--brand-primary-rgb))' }} aria-label={playing ? 'Pause the walk episode' : 'Play the walk episode'}>
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {playing ? 'Pause' : 'Listen on your walk'}{mins ? ` · ${mins} min` : ''}
        </button>
        {ep.carry && <p className="text-[13px] mt-1.5" style={{ color: 'var(--brand-text-secondary)' }}>To carry: {ep.carry}</p>}
      </div>
    )
  }

  return (
    <div className="mt-3">
      <button type="button" onClick={make} disabled={making || ep.status === 'making'} className="quiet-pill min-h-[40px] px-4 inline-flex items-center gap-2 text-[14px] font-medium disabled:opacity-60" style={{ color: 'rgb(var(--brand-primary-rgb))' }}>
        {making || ep.status === 'making' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Headphones className="h-4 w-4" />}
        {making || ep.status === 'making' ? 'Making it, about a minute…' : 'Make a walk episode'}
      </button>
      {(failed || ep.status === 'failed') && !making && <p className="text-[13px] mt-1.5" style={{ color: 'var(--brand-text-muted)' }}>That didn't work. Try again.</p>}
    </div>
  )
}
