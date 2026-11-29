/**
 * This week's spotlight: one idea, put in the light for a week as a building
 * block. Their own words, a photo if a note under it has one. Never "you
 * haven't touched this": an idea is not owed any work. Tap opens it.
 * Renders nothing when there is no idea or the call fails.
 */

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useProjectPastel } from '../../hooks/useProjectPastel'

interface Spotlight { id: string; title: string; description: string; image: string | null }

export function SpotlightCard() {
  const [spot, setSpot] = useState<Spotlight | null>(null)
  const navigate = useNavigate()
  const pastel = useProjectPastel({ title: spot?.title ?? '' }, spot?.image ?? null)

  useEffect(() => {
    let live = true
    fetch('/api/utilities?resource=spotlight')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (live && d?.spotlight?.id) setSpot(d.spotlight as Spotlight) })
      .catch(() => {})
    return () => { live = false }
  }, [])

  if (!spot) return null

  return (
    <section className="my-4">
      <h2 className="section-header" style={{ margin: '0 0 10px' }}>this week&rsquo;s <span>idea</span></h2>
      <button
        type="button"
        onClick={() => navigate(`/projects/${spot.id}`)}
        className="pastel-panel on-pastel w-full text-left flex gap-3 items-stretch"
        style={{ background: pastel.bg, marginBottom: 0 }}
        aria-label={`This week: ${spot.title}`}
      >
        {spot.image && (
          <img src={spot.image} alt="" loading="lazy" className="w-24 h-28 rounded-xl object-cover shrink-0" />
        )}
        <span className="min-w-0 flex flex-col">
          <span className="font-display text-[24px] leading-tight block" style={{ fontWeight: 600 }}>{spot.title}</span>
          {spot.description && spot.description.trim().toLowerCase() !== spot.title.trim().toLowerCase() && (
            <span className="block text-[15px] leading-snug mt-1 line-clamp-3">{spot.description}</span>
          )}
          <span className="mt-auto pt-2 text-[15px] font-bold">Open it →</span>
        </span>
      </button>
    </section>
  )
}
