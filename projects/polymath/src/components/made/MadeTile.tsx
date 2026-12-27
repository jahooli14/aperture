/** One piece on a shelf: the photo, the link's artwork, or a plain tile for a recording. */

import { useEffect, useState } from 'react'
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
  const rawArt = item.kind === 'image' ? item.url : item.link_meta?.image
  const [imgBroken, setImgBroken] = useState(false)
  useEffect(() => { setImgBroken(false) }, [rawArt])
  const art = rawArt && !imgBroken ? rawArt : null
  const name = item.title || (item.kind !== 'image' ? pieceName(item) : '')

  const fallbackMedia = item.kind === 'audio' ? (
    <span
      className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3"
      style={{ background: 'var(--lilac)', color: 'var(--ink)' }}
    >
      <span className="flex items-end gap-1 h-6" aria-hidden="true">
        {[10, 20, 14, 24, 16, 12].map((h, idx) => (
          <span
            key={idx}
            className="w-1 rounded-full"
            style={{ height: `${h}px`, background: 'var(--ink)' }}
          />
        ))}
      </span>
      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-[0.06em]">
        <Music size={12} strokeWidth={2.25} /> Audio
      </span>
    </span>
  ) : (
    <span
      className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 p-3"
      style={{ background: 'var(--sky)', color: 'var(--ink)' }}
    >
      <Link2 size={20} strokeWidth={2.25} />
      <span className="font-mono text-[11px] font-bold uppercase tracking-[0.06em]">Link</span>
    </span>
  )

  if (reordering) {
    return (
      <div
        draggable
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        className="relative aspect-square rounded-xl overflow-hidden text-left select-none cursor-grab active:cursor-grabbing transition-opacity"
        style={{
          background: 'var(--raised)',
          opacity: isDragging ? 0.45 : 1,
          border: '1.5px solid var(--edge-bold)',
          boxShadow: 'var(--shadow-offset)',
        }}
        aria-label={`Reorder ${pieceName(item)}`}
      >
        {art ? (
          <img src={art} alt="" loading="lazy" decoding="async" onError={() => setImgBroken(true)} className="absolute inset-0 w-full h-full object-cover pointer-events-none" />
        ) : (
          fallbackMedia
        )}
        {isCover && (
          <span
            className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
            style={{ background: 'var(--butter)', color: 'var(--ink)', border: '1.5px solid var(--ink)' }}
          >
            <Star size={11} fill="currentColor" /> Cover
          </span>
        )}
        <div
          className="absolute inset-x-0 bottom-0 p-1.5 flex items-center justify-between gap-1"
          style={{ background: 'rgba(17, 21, 42, 0.86)' }}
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
    <button
      type="button"
      onClick={onOpen}
      className="relative aspect-square rounded-xl overflow-hidden text-left transition-transform duration-150 hover:-translate-y-[1px] active:translate-x-[1px] active:translate-y-[1px]"
      style={{
        background: 'var(--raised)',
        border: '1.5px solid var(--edge-bold)',
        boxShadow: 'var(--shadow-offset)',
      }}
      aria-label={pieceName(item)}
    >
      {art ? (
        <img src={art} alt="" loading="lazy" decoding="async" onError={() => setImgBroken(true)} className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        fallbackMedia
      )}
      {isCover && (
        <span
          className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
          style={{ background: 'var(--butter)', color: 'var(--ink)', border: '1.5px solid var(--ink)' }}
        >
          <Star size={11} fill="currentColor" /> Cover
        </span>
      )}
      {art && item.kind === 'link' && (
        <span
          className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full inline-flex items-center justify-center"
          style={{ background: 'var(--sky)', color: 'var(--ink)', border: '1.5px solid var(--ink)' }}
          aria-hidden="true"
        >
          <Link2 size={12} strokeWidth={2.25} />
        </span>
      )}
      {(name || showNumber) && (
        <span
          className="absolute inset-x-0 bottom-0 px-2 pb-1.5 pt-1.5 text-[11px] font-medium leading-tight truncate"
          style={{ background: 'rgba(17, 21, 42, 0.86)', color: '#f7f3ea' }}
        >
          {[showNumber && item.number ? `No. ${item.number}` : '', name].filter(Boolean).join(' · ')}
        </span>
      )}
    </button>
  )
}
