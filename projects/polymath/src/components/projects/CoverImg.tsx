/**
 * A project cover in a fixed frame, without chopping it. Covers came out
 * square while every frame is wide, so object-cover cut off the top and
 * bottom of the picture. When the picture's own shape is far from the
 * frame's, it is shown whole on its own edge colour instead.
 */
import { useState, type CSSProperties } from 'react'
import { fitsFrame } from '../../lib/coverFit'

const COVER_PAPER = '#f3e2c6'

function edgeColour(img: HTMLImageElement): string {
  try {
    const c = document.createElement('canvas')
    c.width = 1
    c.height = 1
    const ctx = c.getContext('2d')
    if (!ctx) return COVER_PAPER
    ctx.drawImage(img, 0, 0, 1, 1, 0, 0, 1, 1)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    return `rgb(${r}, ${g}, ${b})`
  } catch {
    return COVER_PAPER
  }
}

export function CoverImg({ src, frame, alt = '', className = '', style, priority }: {
  src: string
  /** The frame's width / height, e.g. 16 / 9. */
  frame: number
  alt?: string
  className?: string
  style?: CSSProperties
  priority?: boolean
}) {
  const [whole, setWhole] = useState<{ src: string; bg: string } | null>(null)
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null)
  const showWhole = whole?.src === src
  const isBroken = brokenSrc === src
  return (
    <div
      className={`relative w-full overflow-hidden ${className}`}
      style={{ aspectRatio: String(frame), background: showWhole ? whole.bg : COVER_PAPER, ...style }}
    >
      {!isBroken && (
        <img
          src={src}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          {...(priority ? { fetchpriority: 'high' } : {})}
          crossOrigin="anonymous"
          onLoad={e => {
            const img = e.currentTarget
            if (fitsFrame(img.naturalWidth, img.naturalHeight, frame)) setWhole(null)
            else setWhole({ src, bg: edgeColour(img) })
          }}
          onError={() => setBrokenSrc(src)}
          className={`absolute inset-0 w-full h-full block ${showWhole ? 'object-contain' : 'object-cover'}`}
        />
      )}
    </div>
  )
}
