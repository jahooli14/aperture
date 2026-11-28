/**
 * This week's spotlight: one idea, put in the light for a week as a building
 * block. Their own words, a photo if a note under it has one. Never "you
 * haven't touched this": an idea is not owed any work. Tap opens it.
 * Renders nothing when there is no idea or the call fails.
 */

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

interface Spotlight { id: string; title: string; description: string; image: string | null }

export function SpotlightCard() {
  const [spot, setSpot] = useState<Spotlight | null>(null)
  const navigate = useNavigate()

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
    <button
      type="button"
      onClick={() => navigate(`/projects/${spot.id}`)}
      className="glass-card-subtle w-full text-left rounded-2xl p-4 my-4 flex gap-3 items-center"
      aria-label={`This week: ${spot.title}`}
    >
      {spot.image && (
        <img src={spot.image} alt="" loading="lazy" className="w-14 h-14 rounded-xl object-cover shrink-0" />
      )}
      <span className="min-w-0">
        <span className="eyebrow block mb-1">this week</span>
        <span className="type-lead block truncate">{spot.title}</span>
        {spot.description && (
          <span className="block text-[13px] leading-snug mt-0.5 line-clamp-2" style={{ color: 'var(--brand-text-muted)' }}>
            {spot.description}
          </span>
        )}
      </span>
    </button>
  )
}
