/**
 * Everything you've made, across every project: each one's pieces under
 * its name and the words it started as (whereItStarted.ts), the project you
 * made most recently first. No tally: the look-back shows how ideas grew. The "Made" tab on
 * Notes (and what /made opens).
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { listOutputs, type ProjectOutput } from '../../lib/projectOutputs'
import { useProjectStore } from '../../stores/useProjectStore'
import { PieceSheet } from '../made/PieceSheet'
import { AddMadeSheet } from '../made/AddMadeSheet'
import { unitOf } from '../made/MadeShelf'
import { projectStage } from '../../lib/projectStage'
import { projectShape } from '../../lib/projectShape'
import { MadeGroup, wordless } from '../made/MadeGroup'
import type { LedgerData } from '../made/Ledger'
import { api } from '../../lib/apiClient'
import type { Memory, Project } from '../../types'

export function MadeView({ notes = [] }: { notes?: Memory[] }) {
  const projects = useProjectStore(s => s.allProjects)
  const fetchProjects = useProjectStore(s => s.fetchProjects)
  const [items, setItems] = useState<ProjectOutput[] | null>(null)
  const [available, setAvailable] = useState(true)
  const [openId, setOpenId] = useState<string | null>(null)
  const open = useMemo(() => (openId && items ? items.find(i => i.id === openId) ?? null : null), [items, openId])
  const [addingFor, setAddingFor] = useState<Project | null>(null)
  const [pickingProject, setPickingProject] = useState(false)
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
      {items === null && <div className="space-y-3" aria-hidden="true"><div className="h-5 w-40 rounded" style={{ background: 'var(--raised)' }} /><div className="grid grid-cols-3 gap-2">{[0,1,2].map(i => <div key={i} className="aspect-square rounded-xl" style={{ background: 'var(--raised)' }} />)}</div></div>}
      {!available && <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>Not set up yet.</p>}
      {available && items?.length === 0 && (
        <div className="py-8 space-y-3">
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
            <button type="button" onClick={() => window.dispatchEvent(new Event('openVoiceCapture'))} className="min-h-[44px] text-[15px] font-semibold underline underline-offset-4">
              Start a project first
            </button>
          )}
        </div>
      )}

      {available && (items?.length ?? 0) > 0 && candidateProjects.length > 0 && (
        <div className="mb-6">
          <div className="flex justify-end">
            <button type="button" onClick={() => setPickingProject(v => !v)} aria-expanded={pickingProject} className="min-h-[44px] text-[13px] font-semibold" style={{ color: 'var(--brand-text-secondary)' }}>
              {pickingProject ? 'Cancel' : 'Add a piece'}
            </button>
          </div>
          {pickingProject && (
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
    </div>
  )
}
