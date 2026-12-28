/**
 * The project page's sit-down card. Opening a project should answer three
 * things, each once: where you are, what you've said since, what's next.
 * It used to be four cards (up to speed, threads, updates, next move) that
 * each re-read the same notes, so the same fact showed three times.
 *
 * - Where you are: the newest of your own last Update and the summary of
 *   your notes (only made for a project quiet two weeks). App-written text
 *   is never quoted as yours (isOwnWords).
 * - Still open: from the same summary.
 * - Since last time: notes about this project said after "where you are".
 *   This is what a walk note is for: it's waiting here when you sit down.
 * - Next: their own move, else the next thing they set up to tick off.
 * - One Update box, first (owner, 12 Dec 2026: "I have to scroll through too
 *   much stuff to update"): type, or tap the mic (UpdateBox.tsx). With
 *   nothing of theirs yet it asks Home's row question ("Where did you get
 *   to?"). Their last Update is edited in place: tap it. Under it, one
 *   thing noticed beside earlier updates (update-insight.ts), never a replay.
 */

import { isGraveyard } from '../../utils/projectStatus'
import { useEffect, useState } from 'react'
import { Check, Headphones, Loader2, Plus } from 'lucide-react'
import { api } from '../../lib/apiClient'
import { daysQuiet, isLiveStatus, UP_TO_SPEED_AFTER_DAYS, type UpToSpeed } from '../../lib/projectThemes'
import { noticedFor, pickWhere, type Dated } from '../../lib/projectBrief'
import { showsAsOwn, type StoredMoveLike } from '../../lib/ownMove'
import { splitDoneWhen } from '../../lib/moveText'
import { projectShape, readParts } from '../../lib/projectShape'
import { ROW_ASK } from '../../lib/rowLine'
import { UpdateBox } from './UpdateBox'
import { lastUpdateAt } from '../../lib/lastUpdate'
import { editLastUpdate } from './useUpdateSave'
import { ProjectDossierSheet, type DossierSheetMode, type ProjectDossier } from './ProjectDossierSheet'
import { useProjectStore } from '../../stores/useProjectStore'
import { haptic } from '../../utils/haptics'
import type { StudioMode } from './StudioPanel'
import type { Project } from '../../types'

const muted = { color: 'var(--brand-text-muted)' }

function readClientDossier(metadata: unknown): ProjectDossier | null {
  if (!metadata || typeof metadata !== 'object') return null
  const raw = (metadata as { dossier?: unknown }).dossier
  if (!raw || typeof raw !== 'object') return null
  const d = raw as Record<string, unknown>
  const vision = typeof d.vision === 'string' ? d.vision.trim() : ''
  const tension = typeof d.tension === 'string' ? d.tension.trim() : ''
  const host_question = typeof d.host_question === 'string' && d.host_question.trim() ? d.host_question.trim() : null
  const taste_anchors = Array.isArray(d.taste_anchors) ? d.taste_anchors.filter((x): x is string => typeof x === 'string' && !!x.trim()) : []
  const anti_goals = Array.isArray(d.anti_goals) ? d.anti_goals.filter((x): x is string => typeof x === 'string' && !!x.trim()) : []
  if (!vision && !tension && !host_question && !taste_anchors.length) return null
  return {
    vision,
    tension,
    taste_anchors,
    anti_goals,
    host_question,
    host_question_at: typeof d.host_question_at === 'string' ? d.host_question_at : null,
    updated_at: typeof d.updated_at === 'string' ? d.updated_at : new Date().toISOString(),
  }
}

function dayLabel(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function useUpToSpeed(project: Project): { data: UpToSpeed | null; loading: boolean } {
  const quiet = daysQuiet(project)
  const wanted = isLiveStatus(project.status) && quiet != null && quiet >= UP_TO_SPEED_AFTER_DAYS
  const [data, setData] = useState<UpToSpeed | null>(null)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (!wanted) { setData(null); return }
    let live = true
    setLoading(true)
    api.post('utilities?resource=up-to-speed', { project_id: project.id }, { timeout: 40_000 })
      .then((res: { up_to_speed?: UpToSpeed | null }) => { if (live) setData(res.up_to_speed ?? null) })
      .catch(() => { if (live) setData(null) })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [project.id, wanted])
  return { data, loading }
}

export function ProjectBrief({
  project,
  updates,
  onAddMade,
  hideMove = false,
  unit,
}: {
  project: Project
  /** The project's own pastel: used as a subtle accent. */
  tint?: string
  updates: Dated[]
  /** Kept for caller compatibility. */
  onUpdate: () => void
  onAddMade?: () => void
  oneOff: boolean
  hideMove?: boolean
  /** Contextual unit for Add button (e.g. "mix", "sketch", "chapter"). */
  unit?: string | null
  studioMode?: StudioMode
  onStudioModeChange?: (next: StudioMode) => void
}) {
  const live = project.status !== 'completed' && !isGraveyard(project.status)
  const { data: summary, loading } = useUpToSpeed(project)

  const [dossierSheet, setDossierSheet] = useState<DossierSheetMode | null>(null)
  const [localDossier, setLocalDossier] = useState<ProjectDossier | null>(() => readClientDossier(project.metadata))
  const [tickedPartIds, setTickedPartIds] = useState<Set<string>>(() => new Set())
  const [tickingPartId, setTickingPartId] = useState<string | null>(null)

  useEffect(() => {
    setDossierSheet(null)
    setLocalDossier(readClientDossier(project.metadata))
    setTickedPartIds(new Set())
    setTickingPartId(null)
  }, [project.id, project.metadata])

  if (!live) return null

  const where = pickWhere({
    summary: summary?.where ? { text: summary.where.text, at: summary.basis_at } : null,
    // The Update's own note dates it; last_active moves on every touch.
    closeout: { text: project.last_closeout_text ?? null, at: lastUpdateAt(updates, project.last_closeout_text, project.last_active ?? null) },
  })
  const noticed = where?.own ? noticedFor(project.metadata, project.last_closeout_text) : null

  const rawMove = (project.metadata as { next_move?: StoredMoveLike } | null | undefined)?.next_move ?? null
  const ownMove = !hideMove && rawMove && typeof rawMove.text === 'string' && showsAsOwn(rawMove, project.last_closeout_text)
    ? splitDoneWhen(rawMove.text)
    : null
  const parts = readParts(project.metadata)
  const nextPartItem = !hideMove && !ownMove && projectShape(project) === 'big'
    ? parts.find(p => !p.done && !tickedPartIds.has(p.id)) ?? null
    : null

  const tickNextPart = async (part: { id: string; label: string }) => {
    if (tickingPartId) return
    haptic.light()
    setTickingPartId(part.id)
    setTickedPartIds(prev => new Set(prev).add(part.id))
    try {
      await api.post('utilities?resource=project-parts', {
        project_id: project.id,
        action: 'tick',
        id: part.id,
        done: true,
      }, { timeout: 20_000 })
      void useProjectStore.getState().fetchProjects()
    } catch {
      setTickedPartIds(prev => {
        const next = new Set(prev)
        next.delete(part.id)
        return next
      })
    } finally {
      setTickingPartId(null)
    }
  }

  return (
    <section
      aria-label="Studio desk"
      className="update-focus rounded-2xl p-5 space-y-4"
      style={{
        background: 'var(--raised)',
        border: '1.5px solid var(--edge-bold)',
        boxShadow: 'var(--shadow-offset)',
      }}
    >
      {/* Hosts' Question Back — waiting after your last walk episode */}
      {localDossier?.host_question && (
        <div
          className="on-pastel rounded-xl p-4 space-y-2"
          style={{ background: 'var(--butter)', color: '#11152a', border: '1.5px solid #11152a' }}
        >
          <p className="text-[11px] font-mono font-bold uppercase tracking-wider inline-flex items-center gap-1.5">
            <Headphones size={12} aria-hidden="true" /> Ana &amp; Cal asked
          </p>
          <p className="text-[15px] font-medium leading-snug">“{localDossier.host_question}”</p>
          <button
            type="button"
            onClick={() => setDossierSheet('reply')}
            className="text-[13px] font-bold underline underline-offset-4 min-h-[36px]"
          >
            Reply in 15s →
          </button>
        </div>
      )}

      {/* How Theseus sees this — calm editorial compass (taste DNA & guardrails live inside Steer) */}
      {localDossier?.vision && (
        <div className="space-y-2 pb-4 border-b" style={{ borderColor: 'var(--edge)' }}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-mono uppercase tracking-wider" style={muted}>How Theseus sees this</p>
            <button
              type="button"
              onClick={() => setDossierSheet('steer')}
              className="text-[12px] font-medium underline underline-offset-2 min-h-[32px]"
              style={muted}
            >
              Steer
            </button>
          </div>
          <p className="text-[16px] leading-snug font-medium" style={{ color: 'var(--txt)' }}>
            {localDossier.vision}
          </p>
          {localDossier.tension && (
            <p className="text-[14px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
              {localDossier.tension}
            </p>
          )}
        </div>
      )}

      {loading && !where && (
        <p className="flex items-center gap-2 text-[14px]" style={{ color: 'var(--brand-text-secondary)' }}>
          <Loader2 size={14} className="animate-spin" /> Reading your notes on this…
        </p>
      )}

      {where && (
        <div className="space-y-1.5">
          {where.own ? (
            <LastUpdate projectId={project.id} text={where.text} day={dayLabel(where.at)} />
          ) : (
            <>
              <p className="text-[11px] font-mono uppercase tracking-wider" style={muted}>
                Where you left off
              </p>
              <p className="text-[15px] leading-relaxed line-clamp-3" style={{ color: 'var(--brand-text-secondary)' }}>
                {where.text}
              </p>
            </>
          )}
          {noticed && <p className="text-[13px] leading-snug pt-1" style={{ color: 'var(--brand-text-primary)' }}>{noticed}</p>}
        </div>
      )}

      {/* Up next — only their own-words move, or the next part on their list */}
      {ownMove ? (
        <div
          className="rounded-xl px-3.5 py-2.5 space-y-0.5"
          style={{ background: 'var(--raised-2)', border: '1px solid var(--edge)' }}
        >
          <p className="font-mono text-[11px] uppercase tracking-[0.12em]" style={muted}>Up next</p>
          <p className="text-[15px] font-semibold leading-snug" style={{ color: 'var(--txt)' }}>{ownMove.move}</p>
          {ownMove.doneWhen && (
            <p className="text-[13px] leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>{ownMove.doneWhen}</p>
          )}
        </div>
      ) : nextPartItem ? (
        <div
          className="rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3"
          style={{ background: 'var(--raised-2)', border: '1px solid var(--edge)' }}
        >
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em]" style={muted}>Up next</p>
            <p className="text-[15px] font-semibold leading-snug truncate" style={{ color: 'var(--txt)' }}>
              {nextPartItem.label}
            </p>
          </div>
          <button
            type="button"
            disabled={tickingPartId === nextPartItem.id}
            onClick={() => { void tickNextPart(nextPartItem) }}
            className="shrink-0 min-h-[38px] px-3 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors"
            style={{
              background: 'var(--raised)',
              color: 'var(--txt)',
              border: '1.5px solid var(--edge-bold)',
            }}
          >
            <Check size={13} aria-hidden="true" />
            Tick off
          </button>
        </div>
      ) : null}

      {/* Always-ready Update composer — one sit-down box with zero extra click */}
      <div className={where || ownMove || nextPartItem ? 'pt-3 border-t' : ''} style={{ borderColor: 'var(--edge)' }}>
        <UpdateBox project={project} onAddMade={onAddMade} label={where ? undefined : ROW_ASK} />
      </div>

      {/* Secondary studio footer — separated from the update box so it never reads as its submit button */}
      {onAddMade && (
        <div
          className="pt-3 border-t border-dashed flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--edge)' }}
        >
          <span className="text-[12px]" style={muted}>
            {unit ? `Finished a ${unit}?` : 'Finished something to keep?'}
          </span>
          <button
            type="button"
            onClick={onAddMade}
            className="min-h-[40px] px-3.5 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors hover:bg-[var(--raised-2)] shrink-0"
            style={{
              background: 'var(--brand-bg)',
              color: 'var(--txt)',
              border: '1.5px solid var(--edge-bold)',
            }}
          >
            <Plus size={14} aria-hidden="true" /> Add {unit ? `a ${unit}` : 'piece'}
          </button>
        </div>
      )}

      {dossierSheet && (
        <ProjectDossierSheet
          project={project}
          mode={dossierSheet}
          existing={localDossier}
          onSaved={setLocalDossier}
          onClose={() => setDossierSheet(null)}
        />
      )}
    </section>
  )
}

/** Their last Update, in their words. Tap to read or edit in place. */
function LastUpdate({ projectId, text, day }: { projectId: string; text: string; day: string | null }) {
  const [editing, setEditing] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [draft, setDraft] = useState(text)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (!editing) setDraft(text) }, [text, editing])

  const save = async () => {
    const words = draft.trim()
    if (!words || saving) return
    if (words === text.trim()) { setEditing(false); return }
    setSaving(true)
    setError(null)
    try {
      await editLastUpdate(projectId, words, text)
      setEditing(false)
    } catch {
      setError("Couldn't save that. Your words are still here.")
    } finally {
      setSaving(false)
    }
  }

  if (!editing) {
    return (
      <>
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-mono uppercase tracking-wider" style={muted}>
            Your last update{day ? `, ${day}` : ''}
          </p>
          <button
            type="button"
            aria-label="Edit your last update"
            onClick={() => setEditing(true)}
            className="text-[12px] font-semibold underline underline-offset-2 min-h-[32px]"
            style={muted}
          >
            Edit
          </button>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(e => !e)}
          className="block w-full text-left text-[15px] leading-relaxed"
          style={{ color: 'var(--brand-text-secondary)' }}
          aria-label={expanded ? 'Collapse last update' : 'Expand last update'}
        >
          <span className={expanded ? 'block' : 'line-clamp-3'}>“{text}”</span>
        </button>
      </>
    )
  }
  return (
    <div className="space-y-2">
      <textarea
        value={draft}
        onChange={e => setDraft(e.target.value)}
        rows={Math.min(8, Math.max(3, Math.ceil(draft.length / 40)))}
        aria-label="Your last update"
        autoFocus
        className="field w-full px-3 py-2.5 text-[15px]"
      />
      {error && <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>{error}</p>}
      <div className="flex gap-2">
        <button onClick={() => { void save() }} disabled={saving || !draft.trim()} className="neon-button flex-1 py-2.5 rounded-xl text-[15px] font-semibold flex items-center justify-center gap-2">
          {saving ? <><Loader2 size={14} className="animate-spin" /> Saving…</> : 'Save'}
        </button>
        <button onClick={() => { setDraft(text); setEditing(false); setError(null) }} disabled={saving} className="quiet-pill px-4 min-h-[44px]">Cancel</button>
      </div>
    </div>
  )
}
