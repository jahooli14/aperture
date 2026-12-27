/**
 * What you made, on a project's page: every photo, recording and link,
 * newest first, numbered in the order made. The mirror counts days; this
 * keeps the things. Hidden until 20261117_what_you_made.sql is run.
 */

import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUpDown, Check, Image as ImageIcon, Plus } from 'lucide-react'
import { listOutputs, readCachedOutputs, type ProjectOutput } from '../../lib/projectOutputs'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import { setProjectCoverFromOutput, resetProjectCoverToAI } from '../../hooks/useProjectCover'
import { useProjectStore } from '../../stores/useProjectStore'
import { useToast } from '../ui/toast'
import { AddMadeSheet } from './AddMadeSheet'
import { PieceSheet } from './PieceSheet'
import { MadeTile } from './MadeTile'
import { pieceUnit } from '../../lib/pieceUnit'
import { howItGrew } from '../../lib/howItGrew'
import type { Project } from '../../types'

const SHOWN = 9

/** What one piece of this project is called, if it repeats ("painting", "mix"). */
export function unitOf(project: Project): string | undefined {
  return pieceUnit(project.metadata)
}

function applyOrder(items: ProjectOutput[], order: string[] | undefined): ProjectOutput[] {
  if (!order || order.length === 0) return items
  const rank = new Map(order.map((id, idx) => [id, idx]))
  // Newly added items not yet in `order` stay at the front (newest first),
  // followed by explicitly ordered items in their saved order.
  const fresh = items.filter(i => !rank.has(i.id))
  const ordered = items
    .filter(i => rank.has(i.id))
    .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0))
  return [...fresh, ...ordered]
}

export function MadeShelf({ project, adding, onAddingChange }: { project: Project; adding?: boolean; onAddingChange?: (open: boolean) => void }) {
  const navigate = useNavigate()
  const { isOnline } = useOnlineStatus()
  const { addToast } = useToast()
  const updateProject = useProjectStore(s => s.updateProject)
  const fetchProjects = useProjectStore(s => s.fetchProjects)
  const cachedShelf = readCachedOutputs(project.id)
  const [rawItems, setRawItems] = useState<ProjectOutput[]>(() => cachedShelf?.items ?? [])
  const [available, setAvailable] = useState(() => cachedShelf?.available ?? false)
  const [showAll, setShowAll] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [reordering, setReordering] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const [localOrder, setLocalOrder] = useState<string[] | undefined>(() => {
    const o = (project.metadata as { output_order?: unknown } | undefined)?.output_order
    return Array.isArray(o) ? o.filter((x): x is string => typeof x === 'string') : undefined
  })
  const [localAdding, setLocalAdding] = useState(false)
  const isAdding = adding ?? localAdding
  const setAdding = onAddingChange ?? setLocalAdding
  const unit = unitOf(project)

  const meta = (project.metadata as Record<string, unknown> | undefined) ?? {}
  const coverSource = typeof meta.cover_source === 'string' ? meta.cover_source : null
  const coverOutputId = typeof meta.cover_output_id === 'string' ? meta.cover_output_id : null
  const usingPhotoCover = coverSource === 'output' && !!coverOutputId

  useEffect(() => {
    const o = (project.metadata as { output_order?: unknown } | undefined)?.output_order
    setLocalOrder(Array.isArray(o) ? o.filter((x): x is string => typeof x === 'string') : undefined)
  }, [project.id, project.metadata])

  useEffect(() => {
    let cancelled = false
    const hit = readCachedOutputs(project.id)
    if (hit) { setRawItems(hit.items); setAvailable(hit.available) }
    listOutputs(project.id)
      .then(r => { if (!cancelled) { setRawItems(r.items); setAvailable(r.available) } })
      .catch(() => { /* a failed read shows nothing, not an error card */ })
    return () => { cancelled = true }
  }, [project.id])

  const items = useMemo(() => applyOrder(rawItems, localOrder), [rawItems, localOrder])
  const open = useMemo(() => (openId ? items.find(i => i.id === openId) ?? null : null), [items, openId])

  if (!available) return null

  // New ones change everyone's number, so re-read after any change.
  const reload = () => listOutputs(project.id).then(r => setRawItems(r.items)).catch(() => {})
  const shown = showAll || reordering ? items : items.slice(0, SHOWN)
  const grew = howItGrew(rawItems, null)

  const persistOrder = async (ids: string[]) => {
    try {
      await updateProject(project.id, {
        metadata: { ...meta, output_order: ids },
      })
    } catch {
      addToast({ title: "Couldn't save order", variant: 'destructive' })
    }
  }

  const moveItem = (fromIndex: number, toIndex: number, persist = true) => {
    if (fromIndex === toIndex || toIndex < 0 || toIndex >= items.length) return
    const next = [...items]
    const [moved] = next.splice(fromIndex, 1)
    next.splice(toIndex, 0, moved)
    const ids = next.map(i => i.id)
    setLocalOrder(ids)
    if (persist) void persistOrder(ids)
  }

  const moveById = (fromId: string, toId: string) => {
    if (fromId === toId) return
    const fromIndex = items.findIndex(i => i.id === fromId)
    const toIndex = items.findIndex(i => i.id === toId)
    if (fromIndex === -1 || toIndex === -1) return
    moveItem(fromIndex, toIndex, false)
  }

  const handleSetCover = async (outputId: string) => {
    const url = await setProjectCoverFromOutput(project.id, outputId)
    if (!url) throw new Error('No cover URL returned')
    await fetchProjects()
    addToast({ title: 'Project cover updated', variant: 'success' })
  }

  const handleResetCoverToAI = async () => {
    const url = await resetProjectCoverToAI(project.id)
    if (!url) throw new Error('No AI cover URL returned')
    await fetchProjects()
    addToast({ title: 'Switched back to AI cartoon cover', variant: 'success' })
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="eyebrow">What you made</p>
        {isOnline && (
          <div className="flex items-center gap-3">
            {items.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const next = !reordering
                  setReordering(next)
                  if (next) setShowAll(true)
                }}
                className="flex items-center gap-1 text-[13px] min-h-[40px]"
                style={{ color: reordering ? 'var(--peach)' : 'var(--brand-text-secondary)' }}
              >
                {reordering ? <><Check size={14} /> Done</> : <><ArrowUpDown size={13} /> Reorder</>}
              </button>
            )}
            {!reordering && (
              <button onClick={() => setAdding(true)} className="flex items-center gap-1 text-[13px] min-h-[40px]" style={{ color: 'rgb(var(--brand-primary-rgb))' }}>
                <Plus size={14} /> {unit ? `add a ${unit}` : 'add'}
              </button>
            )}
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <div
          className="flex items-center justify-between gap-3 py-2"
        >
          <p className="text-[13px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
            {project.status === 'completed'
              ? 'Finished. Add a photo of it so it is kept.'
              : <>Photos, recordings or links of what came out of it. {unit ? `Each ${unit} gets a number.` : 'Old ones too: the date comes from the photo.'}</>}
          </p>
          {isOnline && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="text-[13px] font-semibold min-h-[44px] px-2 shrink-0 inline-flex items-center gap-1"
            >
              <Plus size={13} /> Add
            </button>
          )}
        </div>
      ) : (
        <>
          {!reordering && grew && (
            <p className="text-[13px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>{grew}</p>
          )}
          {reordering && (
            <p className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>
              Drag tiles or tap the arrows to change the order. Tap Done when finished.
            </p>
          )}
          <div className="grid grid-cols-3 gap-2">
            {shown.map((item, idx) => (
              <MadeTile
                key={item.id}
                item={item}
                showNumber={items.length > 1}
                isCover={usingPhotoCover && coverOutputId === item.id}
                reordering={reordering}
                isDragging={dragId === item.id}
                canMoveEarlier={idx > 0}
                canMoveLater={idx < items.length - 1}
                onMoveEarlier={() => moveItem(idx, idx - 1)}
                onMoveLater={() => moveItem(idx, idx + 1)}
                onDragStart={() => setDragId(item.id)}
                onDragOver={e => { e.preventDefault(); if (dragId) moveById(dragId, item.id) }}
                onDragEnd={() => {
                  setDragId(null)
                  if (localOrder) void persistOrder(localOrder)
                }}
                onOpen={() => setOpenId(item.id)}
              />
            ))}
          </div>
          {!reordering && items.slice(0, 6).some(i => !i.note?.trim()) && (
            <p className="text-[13px] pt-1" style={{ color: 'var(--brand-text-muted)' }}>
              Tap a piece to add a line about it, or to make it the cover.
            </p>
          )}
        </>
      )}

      <div className="flex flex-wrap items-center gap-4">
        {items.length > shown.length && !reordering && (
          <button className="text-[13px] min-h-[40px]" style={{ color: 'var(--brand-text-secondary)' }} onClick={() => setShowAll(true)}>
            Show all {items.length}
          </button>
        )}
        {usingPhotoCover && isOnline && !reordering && (
          <button
            type="button"
            className="text-[13px] min-h-[40px] inline-flex items-center gap-1"
            style={{ color: 'var(--brand-text-secondary)' }}
            onClick={() => { void handleResetCoverToAI() }}
          >
            <ImageIcon size={13} /> Use illustrated cover
          </button>
        )}
        {items.length > 0 && (
          <button className="text-[13px] min-h-[40px]" style={{ color: 'var(--brand-text-secondary)' }} onClick={() => navigate('/made')}>
            Everything you've made →
          </button>
        )}
      </div>

      {isAdding && (
        <AddMadeSheet projectId={project.id} projectTitle={project.title} unit={unit} onClose={() => setAdding(false)} onAdded={() => { void reload() }} />
      )}
      {open && (
        <PieceSheet
          item={open}
          total={items.length}
          isCover={usingPhotoCover && coverOutputId === open.id}
          usingPhotoCover={usingPhotoCover}
          onSetCover={isOnline ? () => handleSetCover(open.id) : undefined}
          onResetCoverToAI={isOnline ? () => handleResetCoverToAI() : undefined}
          onChanged={() => { void reload() }}
          onRemoved={id => { setRawItems(list => list.filter(i => i.id !== id)); void reload() }}
          onClose={() => setOpenId(null)}
        />
      )}
    </section>
  )
}
