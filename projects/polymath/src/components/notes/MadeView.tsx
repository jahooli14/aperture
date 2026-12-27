/**
 * Everything you've made, across every project: each one's pieces under
 * its name and the words it started as (whereItStarted.ts), the project you
 * made most recently first. No tally: the look-back shows how ideas grew. The "Made" tab on
 * Notes (and what /made opens).
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Link2, Music } from 'lucide-react'
import { listOutputs, readCachedOutputs, type ProjectOutput } from '../../lib/projectOutputs'
import { pieceName } from '../../lib/projectOutputsOps'
import { useProjectStore } from '../../stores/useProjectStore'
import { PieceSheet } from '../made/PieceSheet'
import { AddMadeSheet } from '../made/AddMadeSheet'
import { MakeFirstBitSheet } from '../made/MakeFirstBitSheet'
import { unitOf } from '../made/MadeShelf'
import { projectStage } from '../../lib/projectStage'
import { projectShape } from '../../lib/projectShape'
import { MadeGroup, wordless } from '../made/MadeGroup'
import type { LedgerData } from '../made/Ledger'
import { api } from '../../lib/apiClient'
import type { Memory, Project } from '../../types'

const FIRST_THING_PROMPT =
  'Capture one small thing you noticed today — a photo, a 30-second voice note, or three sentences.'

function monthBucket(madeOn: string): { key: string; label: string } {
  const m = madeOn.match(/^(\d{4})-(\d{2})/)
  if (!m) return { key: '0000-00', label: 'UNDATED' }
  const key = `${m[1]}-${m[2]}`
  const d = new Date(`${key}-15T12:00:00Z`)
  const label = Number.isNaN(d.getTime())
    ? key
    : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).toUpperCase()
  return { key, label }
}

function shortDate(madeOn: string): string {
  const d = new Date(`${madeOn}T12:00:00Z`)
  if (Number.isNaN(d.getTime())) return madeOn
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

function proofCaption(item: ProjectOutput): string {
  const title = item.title?.trim()
  if (title) return title
  const firstLine = item.note?.split(/\r?\n/).map(line => line.trim()).find(Boolean)
  if (firstLine) return firstLine
  return pieceName(item)
}

function linkHost(item: ProjectOutput): string {
  if (item.link_meta?.site) return item.link_meta.site
  if (!item.link) return 'Link'
  try {
    return new URL(item.link).hostname.replace(/^www\./, '')
  } catch {
    return item.link
  }
}

export function MadeView({ notes = [] }: { notes?: Memory[] }) {
  const projects = useProjectStore(s => s.allProjects)
  const fetchProjects = useProjectStore(s => s.fetchProjects)
  const initialCache = useMemo(() => readCachedOutputs(), [])
  const [items, setItems] = useState<ProjectOutput[] | null>(() => initialCache?.items ?? null)
  const [available, setAvailable] = useState(() => initialCache?.available ?? true)
  const [brokenArtIds, setBrokenArtIds] = useState<Set<string>>(() => new Set())
  const [viewMode, setViewMode] = useState<'sheet' | 'project'>('sheet')
  const [openId, setOpenId] = useState<string | null>(null)
  const open = useMemo(() => (openId && items ? items.find(i => i.id === openId) ?? null : null), [items, openId])
  const [addingFor, setAddingFor] = useState<Project | null>(null)
  const [pickingProject, setPickingProject] = useState(false)
  const [makingFirst, setMakingFirst] = useState(false)
  const [ledgers, setLedgers] = useState<Record<string, LedgerData>>({})
  // "Add a few words": which project's bare pieces are being walked through.
  const wordsRun = useRef<string | null>(null)
  const nextId = useRef<string | null>(null)

  const candidateProjects = useMemo(() => {
    const order: Record<string, number> = { active: 0, build: 1, idea: 2, done: 3 }
    return [...projects]
      .filter(p => p.status !== 'graveyard')
      .sort((a, b) => (order[projectStage(a)] ?? 9) - (order[projectStage(b)] ?? 9))
  }, [projects])

  const load = () => listOutputs().then(r => { setItems(r.items); setAvailable(r.available) }).catch(() => setItems([]))
  useEffect(() => {
    void load()
    if (projects.length === 0) void fetchProjects()
    // Quiet and optional: no ledger is fine, so a failure shows nothing.
    api.get('utilities?resource=ledger', { timeout: 40_000 })
      .then(r => setLedgers(((r as { ledgers?: Record<string, LedgerData> }).ledgers) ?? {}))
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const monthGroups = useMemo(() => {
    const sorted = [...(items ?? [])].sort(
      (a, b) => b.made_on.localeCompare(a.made_on) || b.created_at.localeCompare(a.created_at)
    )
    const buckets = new Map<string, { label: string; list: ProjectOutput[] }>()
    for (const item of sorted) {
      const { key, label } = monthBucket(item.made_on)
      const existing = buckets.get(key)
      if (existing) existing.list.push(item)
      else buckets.set(key, { label, list: [item] })
    }
    return [...buckets.entries()]
  }, [items])

  const groups = useMemo(() => {
    const by = new Map<string, ProjectOutput[]>()
    for (const i of items ?? []) by.set(i.project_id, [...(by.get(i.project_id) ?? []), i])
    // Newest first inside every group, so the order never flips between
    // shelves (hand-over gate, 17 Dec: chapters read oldest first, mixes newest).
    const newestFirst = (l: ProjectOutput[]) => [...l].sort((a, b) => b.made_on.localeCompare(a.made_on))
    return [...by.entries()].map(([id, l]) => [id, newestFirst(l)] as [string, ProjectOutput[]])
      .sort((a, b) => b[1][0].made_on.localeCompare(a[1][0].made_on))
  }, [items])
  // Something big still half made: no bigger offers anywhere until it's done.
  const bigUnderway = projects.some(p => projectStage(p) === 'active' && projectShape(p) === 'big')
  const titleOf = (id: string) => projects.find(p => p.id === id)?.title ?? 'A project'

  return (
    <div>
      {items === null && (
        <div className="space-y-4" aria-hidden="true">
          <div className="h-4 w-32 rounded" style={{ background: 'var(--raised)' }} />
          <div className="grid grid-cols-2 gap-3.5">
            {[0, 1, 2, 3].map(i => (
              <div
                key={i}
                className="aspect-[4/5] rounded-2xl"
                style={{ background: 'var(--raised)', border: '1.5px solid var(--edge)' }}
              />
            ))}
          </div>
        </div>
      )}
      {!available && <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>Not set up yet.</p>}
      {available && items?.length === 0 && (
        <div className="py-8 space-y-4">
          <p className="type-lead">Nothing made yet.</p>
          <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>
            Keep a photo, a recording or a link of what comes out of a project, next to the thought it started as.
          </p>
          {candidateProjects.length > 0 ? (
            <div className="flex flex-wrap gap-x-5">
              {candidateProjects.slice(0, 4).map(p => (
                <button key={p.id} type="button" onClick={() => setAddingFor(p)} className="min-h-[44px] text-[15px] font-semibold underline underline-offset-4">
                  Add to {p.title}
                </button>
              ))}
            </div>
          ) : (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setMakingFirst(true)}
                className="riso-btn px-4 min-h-[44px] text-[15px]"
              >
                Make your first small thing
              </button>
            </div>
          )}
        </div>
      )}

      {available && (items?.length ?? 0) > 0 && (
        <div className="mb-6 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="How to view things you made"
              className="inline-flex items-center p-1 rounded-xl"
              style={{
                background: 'var(--raised)',
                border: '1.5px solid var(--edge-bold)',
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'sheet'}
                onClick={() => setViewMode('sheet')}
                className="px-3 min-h-[36px] rounded-lg text-[13px] font-semibold transition-colors"
                style={
                  viewMode === 'sheet'
                    ? { background: 'var(--txt)', color: 'var(--brand-bg)' }
                    : { color: 'var(--brand-text-secondary)' }
                }
              >
                Contact sheet
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'project'}
                onClick={() => setViewMode('project')}
                className="px-3 min-h-[36px] rounded-lg text-[13px] font-semibold transition-colors"
                style={
                  viewMode === 'project'
                    ? { background: 'var(--txt)', color: 'var(--brand-bg)' }
                    : { color: 'var(--brand-text-secondary)' }
                }
              >
                By project
              </button>
            </div>

            {candidateProjects.length > 0 && (
              <button
                type="button"
                onClick={() => setPickingProject(v => !v)}
                aria-expanded={pickingProject}
                className="min-h-[44px] text-[13px] font-semibold"
                style={{ color: 'var(--brand-text-secondary)' }}
              >
                {pickingProject ? 'Cancel' : 'Add a piece'}
              </button>
            )}
          </div>
          {pickingProject && candidateProjects.length > 0 && (
            <div className="flex flex-wrap gap-x-5 justify-end">
              {candidateProjects.slice(0, 8).map(p => (
                <button key={p.id} type="button" onClick={() => { setPickingProject(false); setAddingFor(p) }} className="min-h-[44px] text-[15px] font-medium underline underline-offset-4">
                  {p.title}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {available && (items?.length ?? 0) > 0 && viewMode === 'sheet' && (
        <div className="space-y-8">
          {monthGroups.map(([monthKey, { label, list }], groupIdx) => (
            <section key={monthKey} className="space-y-3.5">
              <div className="flex items-center gap-3">
                <h2
                  className="font-mono text-[11px] font-bold uppercase tracking-[0.1em] shrink-0"
                  style={{ color: 'var(--brand-text-muted)' }}
                >
                  {label}
                </h2>
                <span className="h-[1px] flex-1" style={{ background: 'var(--edge)' }} aria-hidden="true" />
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                {list.map((item, itemIdx) => {
                  const rawArt = item.kind === 'image' ? item.url : item.link_meta?.image
                  const art = rawArt && !brokenArtIds.has(item.id) ? rawArt : null
                  const isEarly = groupIdx === 0 && itemIdx < 6
                  const caption = proofCaption(item)
                  const projectTitle = titleOf(item.project_id)

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setOpenId(item.id)}
                      className="flex flex-col rounded-2xl overflow-hidden text-left transition-transform duration-150 hover:-translate-y-[1px] active:translate-x-[2px] active:translate-y-[2px]"
                      style={{
                        background: 'var(--raised)',
                        border: '1.5px solid var(--edge-bold)',
                        boxShadow: 'var(--shadow-offset)',
                      }}
                      aria-label={`${caption} — ${projectTitle}`}
                    >
                      <div
                        className="relative w-full aspect-[4/3] overflow-hidden"
                        style={{
                          background: 'var(--raised-2)',
                          borderBottom: '1.5px solid var(--edge)',
                        }}
                      >
                        {art ? (
                          <>
                            <img
                              src={art}
                              alt=""
                              loading={isEarly ? 'eager' : 'lazy'}
                              decoding="async"
                              onError={() => {
                                setBrokenArtIds(prev => {
                                  if (prev.has(item.id)) return prev
                                  const next = new Set(prev)
                                  next.add(item.id)
                                  return next
                                })
                              }}
                              className="w-full h-full object-cover"
                            />
                            {item.kind === 'link' && (
                              <span
                                className="absolute top-2 right-2 px-2 py-0.5 rounded-full font-mono text-[11px] font-bold inline-flex items-center gap-1"
                                style={{
                                  background: 'var(--sky)',
                                  color: 'var(--ink)',
                                  border: '1.5px solid var(--ink)',
                                }}
                                aria-hidden="true"
                              >
                                <Link2 size={11} strokeWidth={2.25} /> Link
                              </span>
                            )}
                          </>
                        ) : item.kind === 'audio' ? (
                          <div
                            className="w-full h-full flex flex-col items-center justify-center gap-2.5 p-3"
                            style={{ background: 'var(--lilac)', color: 'var(--ink)' }}
                          >
                            <span className="flex items-end gap-1.5 h-8" aria-hidden="true">
                              {[12, 26, 18, 32, 22, 14, 28, 16].map((h, idx) => (
                                <span
                                  key={idx}
                                  className="w-1.5 rounded-full"
                                  style={{ height: `${h}px`, background: 'var(--ink)' }}
                                />
                              ))}
                            </span>
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono text-[11px] font-bold uppercase tracking-[0.06em]"
                              style={{ background: 'var(--paper)', color: 'var(--ink)', border: '1.5px solid var(--ink)' }}
                            >
                              <Music size={11} strokeWidth={2.25} /> Audio
                            </span>
                          </div>
                        ) : (
                          <div
                            className="w-full h-full flex flex-col items-center justify-center gap-2 p-3 text-center"
                            style={{ background: 'var(--sky)', color: 'var(--ink)' }}
                          >
                            <span
                              className="w-9 h-9 rounded-full inline-flex items-center justify-center"
                              style={{ background: 'var(--paper)', color: 'var(--ink)', border: '1.5px solid var(--ink)' }}
                              aria-hidden="true"
                            >
                              <Link2 size={16} strokeWidth={2.25} />
                            </span>
                            <span className="font-mono text-[11px] font-bold truncate max-w-full px-1">
                              {linkHost(item)}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="p-3 flex flex-col justify-between gap-2 flex-1 w-full">
                        <span
                          className="block text-[13px] font-semibold leading-snug line-clamp-2"
                          style={{ color: 'var(--txt)' }}
                        >
                          {caption}
                        </span>
                        <span className="flex items-baseline justify-between gap-2 pt-0.5 w-full">
                          <span
                            className="font-mono text-[11px] uppercase tracking-[0.04em] truncate"
                            style={{ color: 'var(--brand-text-muted)' }}
                          >
                            {projectTitle}
                          </span>
                          <span
                            className="font-mono text-[11px] shrink-0"
                            style={{ color: 'var(--brand-text-muted)' }}
                          >
                            {shortDate(item.made_on)}
                          </span>
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {available && (items?.length ?? 0) > 0 && viewMode === 'project' && (
        <div className="space-y-12">
          {groups.map(([projectId, list]) => (
            <MadeGroup
              key={projectId}
              projectId={projectId}
              project={projects.find(p => p.id === projectId)}
              list={list}
              notes={notes}
              ledger={ledgers[projectId]}
              bigUnderway={bigUnderway}
              onOpen={setOpenId}
              onAddWords={() => {
                const first = wordless(list, titleOf(projectId))[0]
                if (!first) return
                wordsRun.current = projectId
                setOpenId(first.id)
              }}
            />
          ))}
        </div>
      )}
      {open && (
        <PieceSheet
          key={open.id}
          item={open}
          saveLabel={wordsRun.current === open.project_id && wordless((items ?? []).filter(i => i.project_id === open.project_id && i.id !== open.id), titleOf(open.project_id)).length > 0 ? 'Save, next one' : 'Save'}
          total={(items ?? []).filter(i => i.project_id === open.project_id).length}
          projectTitle={titleOf(open.project_id)}
          onChanged={updated => {
            void load()
            // In a words run, saving with words moves on to the next bare piece.
            if (wordsRun.current === updated.project_id && wordless([updated], titleOf(updated.project_id)).length === 0) {
              const list = (items ?? []).filter(i => i.project_id === updated.project_id && i.id !== updated.id)
              nextId.current = wordless(list, titleOf(updated.project_id))[0]?.id ?? null
            }
          }}
          onRemoved={() => { void load() }}
          onClose={() => {
            const next = nextId.current
            nextId.current = null
            if (!next) wordsRun.current = null
            setOpenId(next)
          }}
        />
      )}
      {addingFor && (
        <AddMadeSheet
          projectId={addingFor.id}
          projectTitle={addingFor.title}
          unit={unitOf(addingFor)}
          onClose={() => setAddingFor(null)}
          onAdded={() => { setAddingFor(null); void load() }}
        />
      )}
      <MakeFirstBitSheet
        open={makingFirst}
        onClose={() => setMakingFirst(false)}
        prompt={FIRST_THING_PROMPT}
        suggestedTitle="Small things noticed"
        onCreated={() => {
          setMakingFirst(false)
          void load()
          void fetchProjects()
        }}
      />
    </div>
  )
}
