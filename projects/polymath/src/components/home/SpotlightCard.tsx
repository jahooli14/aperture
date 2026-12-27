/**
 * This week's spotlight: one idea, put in the light for a week as a building
 * block. Photo-forward H1 tactile card with a crisp → clickable affordance.
 * Renders nothing when there is no idea or the call fails.
 */

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useProjectPastel } from '../../hooks/useProjectPastel'
import { api } from '../../lib/apiClient'

interface Spotlight {
  id: string
  title: string
  description: string
  image: string | null
  collision?: string | null
  withProject?: string | null
}

function normalizeSpotlightText(value: string): string {
  return value.trim().replace(/[.!?\s]+$/g, '').toLowerCase()
}

export function SpotlightCard() {
  const [spot, setSpot] = useState<Spotlight | null>(null)
  const navigate = useNavigate()
  const pastel = useProjectPastel({ title: spot?.title ?? '' }, spot?.image ?? null)

  useEffect(() => {
    let live = true
    api.get('utilities?resource=spotlight')
      .then(d => { if (live && d?.spotlight?.id) setSpot(d.spotlight as Spotlight) })
      .catch(() => {})
    return () => { live = false }
  }, [])

  if (!spot) return null

  const showDescription = Boolean(
    spot.description && normalizeSpotlightText(spot.description) !== normalizeSpotlightText(spot.title),
  )
  const hasCollision = Boolean(spot.collision?.trim())
  const pillLabel = hasCollision
    ? (spot.withProject?.trim() ? `BUILDING BLOCK × ${spot.withProject.trim().toUpperCase()}` : 'VENN COLLISION')
    : 'building block'

  return (
    <section className="my-2">
      <h2 className="section-header" style={{ margin: '0 0 10px' }}>this week&rsquo;s <span>idea</span></h2>
      <button
        type="button"
        onClick={() => navigate(`/projects/${spot.id}`)}
        className="on-pastel w-full text-left rounded-[16px] border-[1.5px] border-[#11152a] overflow-hidden transition-transform active:translate-x-[1px] active:translate-y-[1px]"
        style={{
          background: pastel.bg,
          boxShadow: '3px 3px 0 #11152a',
        }}
        aria-label={`This week: ${spot.title}`}
      >
        {spot.image && (
          <div className="w-full h-36 border-b-[1.5px] border-[#11152a] overflow-hidden bg-[#11152a]">
            <img
              src={spot.image}
              alt=""
              loading="lazy"
              decoding="async"
              onError={e => {
                const parent = e.currentTarget.parentElement
                if (parent) parent.style.display = 'none'
              }}
              className="w-full h-full object-cover"
            />
          </div>
        )}
        <div className="p-4 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            {hasCollision ? (
              <span className="inline-block font-mono text-[11px] font-medium uppercase tracking-[0.11em] text-[#11152a] bg-white/60 border border-[#11152a]/40 rounded-full px-2.5 py-0.5 mb-2 max-w-full truncate">
                {pillLabel}
              </span>
            ) : (
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#343a63] block mb-1">
                {pillLabel}
              </span>
            )}
            <span className="font-display text-[22px] leading-tight block text-[#11152a]" style={{ fontWeight: 600 }}>
              {spot.title}
            </span>
            {showDescription && (
              <span className="block text-[14px] leading-snug mt-1.5 line-clamp-3 text-[#1d2243]">
                {spot.description}
              </span>
            )}
            {hasCollision && (
              <p className="mull-text font-serif text-[15px] leading-[1.45] mt-2 text-[#11152a]">
                {spot.collision}
              </p>
            )}
          </div>
          <span
            aria-hidden="true"
            className="w-8 h-8 rounded-full border-[1.5px] border-[#11152a] bg-white/55 flex items-center justify-center text-[14px] font-bold text-[#11152a] shrink-0 mt-1"
          >
            →
          </span>
        </div>
      </button>
    </section>
  )
}
