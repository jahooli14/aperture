/**
 * Everything you've made, across every project: each one's pieces under
 * its name and the words it started as (whereItStarted.ts), the project you
 * made most recently first. No tally: the look-back shows how ideas grew. The "Made" tab on
 * Notes (and what /made opens).
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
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
      {items === null && <p className="text-[15px]" style={{ color: 'var(--brand-text-muted)' }}>Loading…</p>}
      {!available && <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>Not set up yet.</p>}
      {available && items?.length === 0 && (
        <div
          className="rounded-[14px] p-5 space-y-4"
          style={{
            background: 'var(--raised)',
            border: '1.5px solid var(--edge-bold)',
            boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.25)',
          }}
        >
          <div>
            <p className="eyebrow mb-1" style={{ color: 'var(--mut)' }}>What your ideas became</p>
            <h3 className="font-display text-[20px] font-bold" style={{ color: 'var(--txt)' }}>
              Nothing here yet
            </h3>
            <p className="text-[14px] mt-1 leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
              When something comes out of a project, keep a photo, a recording or a link of it here, next to the thought it started as.
            </p>
          </div>
          {candidateProjects.length > 0 ? (
            <div className="space-y-2">
              <p className="eyebrow" style={{ color: 'var(--mut)' }}>
                Pick a project to add to:
              </p>
              <div className="flex flex-wrap gap-2">
                {candidateProjects.slice(0, 6).map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setAddingFor(p)}
                    className="quiet-pill inline-flex items-center gap-1.5"
                    data-on={projectStage(p) === 'active' ? 'true' : 'false'}
                  >
                    <Plus size={12} /> {p.title}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('openVoiceCapture'))}
              className="quiet-pill inline-flex items-center gap-1.5"
            >
              <Plus size={12} /> Start a project first
            </button>
          )}
        </div>
      )}

      {available && (items?.length ?? 0) > 0 && (
        <div className="mb-5">
          <div className="flex items-center justify-between gap-2">
            <p className="eyebrow" style={{ color: 'var(--mut)' }}>What your ideas became</p>
            {candidateProjects.length > 0 && (
              <button
                type="button"
                onClick={() => setPickingProject(v => !v)}
                className="quiet-pill inline-flex items-center gap-1.5"
                data-on="true"
              >
                <Plus size={13} /> Add something you made
              </button>
            )}
          </div>
          {pickingProject && (
            <div className="flex flex-wrap gap-2 mt-3">
              {candidateProjects.slice(0, 8).map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => { setPickingProject(false); setAddingFor(p) }}
                  className="quiet-pill"
                >
                  {p.title}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="space-y-8">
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
