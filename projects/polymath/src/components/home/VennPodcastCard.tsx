/**
 * VennPodcastCard — quiet entry point on Home for the Venn Podcast Studio.
 * Shows live brewing status (and fires a toast when finished), or the latest
 * ready episode, or a 1-tap invitation to spin up a fresh episode for a walk.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Headphones, Loader2, Radio } from 'lucide-react'
import {
  formatDuration,
  getActiveMakingId,
  listVennEpisodes,
  setActiveMakingId,
  type VennEpisode,
} from '../../lib/vennPodcast'
import { useToast } from '../ui/toast'

export function VennPodcastCard() {
  const { addToast } = useToast()
  const [episodes, setEpisodes] = useState<VennEpisode[] | null>(null)
  const [available, setAvailable] = useState(true)
  const wasMakingRef = useRef<string | null>(getActiveMakingId())

  const refresh = useCallback(async () => {
    try {
      const res = await listVennEpisodes()
      setAvailable(res.available)
      setEpisodes(res.episodes)
      const making = res.episodes.find(e => e.status === 'making')
      if (wasMakingRef.current && !making) {
        const done = res.episodes.find(e => e.id === wasMakingRef.current && e.status === 'ready')
        if (done) {
          addToast({
            title: 'Venn episode ready',
            description: done.title ?? 'Open Podcast Studio to listen.',
            variant: 'success',
          })
        }
      }
      wasMakingRef.current = making ? making.id : null
      setActiveMakingId(making ? making.id : null)
    } catch {
      // Offline / transient — keep quiet
    }
  }, [addToast])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const making = episodes?.find(e => e.status === 'making') ?? null
  const latestReady = episodes?.find(e => e.status === 'ready') ?? null

  useEffect(() => {
    if (!making) return
    const id = window.setInterval(() => { void refresh() }, 5000)
    const onVis = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [making, refresh])

  if (!available) return null

  return (
    <section>
      <div className="section-seam mb-6" aria-hidden />
      <div className="flex items-baseline justify-between mb-2.5">
        <h2 className="section-header" style={{ margin: 0 }}>
          venn <span>podcast</span>
        </h2>
        <Link
          to="/podcast"
          className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.12em] hover:underline"
          style={{ color: 'var(--mut)' }}
        >
          Studio <ArrowRight size={11} />
        </Link>
      </div>

      {making ? (
        <Link
          to="/podcast"
          className="block rounded-[14px] p-4 transition-transform active:translate-x-[1px] active:translate-y-[1px]"
          style={{
            background: '#f7efd8',
            border: '1.5px solid var(--ink)',
            boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.28)',
          }}
        >
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] mb-1" style={{ color: '#343a63' }}>
            <Loader2 size={12} className="animate-spin" />
            <span>Brewing your episode · safe to wander off</span>
          </div>
          <p className="font-display text-[17px] font-bold leading-snug" style={{ color: '#11152a' }}>
            {making.title ?? 'Finding the thread across your Venn…'}
          </p>
        </Link>
      ) : latestReady ? (
        <Link
          to="/podcast"
          className="block rounded-[14px] p-4 space-y-2 transition-transform active:translate-x-[1px] active:translate-y-[1px]"
          style={{
            background: 'var(--raised)',
            border: '1.5px solid var(--ink)',
            boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.26)',
          }}
        >
          <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em]" style={{ color: 'var(--mut)' }}>
            <span className="inline-flex items-center gap-1.5">
              <Headphones size={12} /> Latest episode
            </span>
            {latestReady.seconds ? <span>{formatDuration(latestReady.seconds)}</span> : null}
          </div>
          <p className="font-display text-[18px] font-bold leading-snug" style={{ color: 'var(--txt)' }}>
            {latestReady.title ?? 'From the middle of your Venn'}
          </p>
          {latestReady.threads.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {latestReady.threads.slice(0, 3).map((t, idx) => (
                <span
                  key={`${t}-${idx}`}
                  className="px-2 py-0.5 rounded-full text-[11px] font-medium"
                  style={{
                    background: 'rgba(17, 21, 42, 0.06)',
                    color: 'var(--txt)',
                  }}
                >
                  {t}
                </span>
              ))}
            </div>
          )}
          <div className="pt-1 flex items-center justify-between text-[12px] font-semibold" style={{ color: 'var(--txt)' }}>
            <span>Listen or make a new one</span>
            <ArrowRight size={14} />
          </div>
        </Link>
      ) : (
        <Link
          to="/podcast"
          className="flex items-center justify-between gap-4 rounded-[14px] p-4 transition-transform active:translate-x-[1px] active:translate-y-[1px]"
          style={{
            background: 'var(--raised)',
            border: '1.5px solid var(--ink)',
            boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.26)',
          }}
        >
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em]" style={{ color: 'var(--mut)' }}>
              <Radio size={12} />
              <span>Ana &amp; Cal · On-demand</span>
            </div>
            <p className="font-display text-[17px] font-bold leading-snug" style={{ color: 'var(--txt)' }}>
              Make a podcast from the middle of your Venn
            </p>
            <p className="text-[13px] leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
              4 or 8 min walk episode connecting your projects, notes, and taste.
            </p>
          </div>
          <span
            className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0"
            style={{ background: '#11152a', color: '#fdfaf3' }}
          >
            <ArrowRight size={16} />
          </span>
        </Link>
      )}
    </section>
  )
}
