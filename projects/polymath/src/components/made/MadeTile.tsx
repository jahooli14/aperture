/** One piece on a shelf: the photo, the link's artwork, or a plain tile for a recording. */

import type React from 'react'
import { ChevronLeft, ChevronRight, Link2, Music, Star } from 'lucide-react'
import type { ProjectOutput } from '../../lib/projectOutputs'
import { pieceName } from '../../lib/projectOutputsOps'

export function MadeTile({
  item,
  showNumber,
  onOpen,
  isCover = false,
  reordering = false,
  isDragging = false,
  canMoveEarlier = false,
  canMoveLater = false,
  onMoveEarlier,
  onMoveLater,
  onDragStart,
  onDragOver,
  onDragEnd,
}: {
  item: ProjectOutput
  showNumber: boolean
  onOpen: () => void
  isCover?: boolean
  reordering?: boolean
  isDragging?: boolean
  canMoveEarlier?: boolean
  canMoveLater?: boolean
  onMoveEarlier?: () => void
  onMoveLater?: () => void
  onDragStart?: () => void
  onDragOver?: (e: React.DragEvent) => void
  onDragEnd?: () => void
}) {
  const art = item.kind === 'image' ? item.url : item.link_meta?.image
  const name = item.title || (item.kind !== 'image' ? pieceName(item) : '')

  if (reordering) {
    return (
      <div
        draggable
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        className="relative aspect-square rounded-xl overflow-hidden text-left select-none cursor-grab active:cursor-grabbing transition-opacity"
        style={{
          background: 'var(--glass-surface)',
          opacity: isDragging ? 0.45 : 1,
          border: '1.5px solid var(--edge-bold)',
        }}
        aria-label={`Reorder ${pieceName(item)}`}
      >
        {art ? (
          <img src={art} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover pointer-events-none" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center" style={{ color: 'rgb(var(--brand-primary-rgb))' }}>
            {item.kind === 'audio' ? <Music size={22} /> : <Link2 size={22} />}
          </span>
        )}
        {isCover && (
          <span
            className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-0.5"
            style={{ background: 'rgba(17,21,42,0.85)', color: '#f6e3a0' }}
          >
            <Star size={9} fill="currentColor" /> Cover
          </span>
        )}
        <div
          className="absolute inset-x-0 bottom-0 p-1.5 flex items-center justify-between gap-1"
          style={{ background: 'linear-gradient(transparent, rgba(0,0,0,0.82))' }}
        >
          <button
            type="button"
            disabled={!canMoveEarlier}
            onClick={e => { e.stopPropagation(); onMoveEarlier?.() }}
            aria-label="Move earlier"
            className="w-10 h-10 rounded-full flex items-center justify-center bg-black/70 text-white disabled:opacity-25 active:scale-95"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            disabled={!canMoveLater}
            onClick={e => { e.stopPropagation(); onMoveLater?.() }}
            aria-label="Move later"
            className="w-10 h-10 rounded-full flex items-center justify-center bg-black/70 text-white disabled:opacity-25 active:scale-95"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    )
  }

  return (
    <button onClick={onOpen} className="relative aspect-square rounded-xl overflow-hidden text-left" style={{ background: 'var(--glass-surface)' }} aria-label={pieceName(item)}>
      {art ? (
        <img src={art} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center" style={{ color: 'rgb(var(--brand-primary-rgb))' }}>
          {item.kind === 'audio' ? <Music size={22} /> : <Link2 size={22} />}
        </span>
      )}
      {isCover && (
        <span
          className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-0.5"
          style={{ background: 'rgba(17,21,42,0.85)', color: '#f6e3a0' }}
        >
          <Star size={9} fill="currentColor" /> Cover
        </span>
      )}
      {(name || showNumber) && (
        <span className="absolute inset-x-0 bottom-0 px-2 pb-1.5 pt-5 text-[11px] leading-tight" style={{ background: 'linear-gradient(transparent, rgba(0,0,0,0.75))', color: '#fff' }}>
          {[showNumber && item.number ? `No. ${item.number}` : '', name].filter(Boolean).join(' · ')}
        </span>
      )}
    </button>
  )
}
