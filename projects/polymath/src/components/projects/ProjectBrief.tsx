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
import { Flag, Flame, Headphones, Leaf, Loader2, Mic, Plus, Sparkles, X } from 'lucide-react'
import { api } from '../../lib/apiClient'
import { readStoredMove, useMoveStore } from '../../stores/useMoveStore'
import { splitDoneWhen } from '../../lib/moveText'
import { daysQuiet, isLiveStatus, UP_TO_SPEED_AFTER_DAYS, type UpToSpeed } from '../../lib/projectThemes'
import { noticedFor, pickWhere, type Dated } from '../../lib/projectBrief'
import { MoveTweak } from '../home/MoveTweak'
import { ROW_ASK } from '../../lib/rowLine'
import { UpdateBox } from './UpdateBox'
import { lastUpdateAt } from '../../lib/lastUpdate'
import { editLastUpdate } from './useUpdateSave'
import { ProjectDossierSheet, type DossierSheetMode, type ProjectDossier } from './ProjectDossierSheet'
import type { StudioMode } from './StudioPanel'
import type { Project } from '../../types'

const muted = { color: 'var(--brand-text-muted)' }

interface StudioSpark {
  prompt: string
  minutes: number
  material: string
}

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
  onUpdate,
  onAddMade,
  oneOff,
  hideMove,
  tint,
  unit,
  studioMode = 'studio',
  onStudioModeChange,
}: {
  project: Project
  /** The project's own pastel: used as a subtle accent. */
  tint?: string
  updates: Dated[]
  /** Opens the sheet: only to answer a fork now. */
  onUpdate: () => void
  onAddMade?: () => void
  oneOff: boolean
  /** Threads are leading (ongoing, worked lately) or it can't be started yet. */
  hideMove?: boolean
  /** Contextual unit for Drop button (e.g. "mix", "sketch", "chapter"). */
  unit?: string | null
  studioMode?: StudioMode
  onStudioModeChange?: (next: StudioMode) => void
}) {
  const live = project.status !== 'completed' && !isGraveyard(project.status)
  const { data: summary, loading } = useUpToSpeed(project)

  const stored = readStoredMove(project.metadata, project.last_closeout_text)
  const move = stored?.kind === 'move' ? splitDoneWhen(stored.text) : null
  const fork = stored?.kind === 'fork' ? stored.text : null
  const showMove = !hideMove

  const moveBusy = useMoveStore(s => s.moveBusy)
  const [tweaking, setTweaking] = useState(false)
  const [composerOpen, setComposerOpen] = useState(false)
  const [savingMode, setSavingMode] = useState(false)
  const [spark, setSpark] = useState<StudioSpark | null>(null)
  const [sparkLoading, setSparkLoading] = useState(false)
  const [sparkError, setSparkError] = useState<string | null>(null)
  const [dossierSheet, setDossierSheet] = useState<DossierSheetMode | null>(null)
  const [localDossier, setLocalDossier] = useState<ProjectDossier | null>(() => readClientDossier(project.metadata))

  useEffect(() => {
    setComposerOpen(false)
    setSpark(null)
    setSparkError(null)
    setTweaking(false)
    setDossierSheet(null)
    setLocalDossier(readClientDossier(project.metadata))
  }, [project.id, project.metadata])

  // Puts any stored move of theirs in the move store; never writes one.
  useEffect(() => {
    if (!live || stored || hideMove) return
    void useMoveStore.getState().loadMove(project.id)
  }, [project.id, live, stored, hideMove])

  if (!live) return null

  const where = pickWhere({
    summary: summary?.where ? { text: summary.where.text, at: summary.basis_at } : null,
    // The Update's own note dates it; last_active moves on every touch.
    closeout: { text: project.last_closeout_text ?? null, at: lastUpdateAt(updates, project.last_closeout_text, project.last_active ?? null) },
  })
  const noticed = where?.own ? noticedFor(project.metadata, project.last_closeout_text) : null
  // What's next: their own move, else the next thing they set up to tick off.
  const parts = (project.metadata as { parts?: { label?: unknown; done?: unknown }[] } | null | undefined)?.parts
  const nextPart = Array.isArray(parts) ? parts.find(p => p && !p.done && typeof p.label === 'string')?.label as string | undefined : undefined
  const nextText = showMove && move ? move.move : (!oneOff ? nextPart ?? null : null)

  const bare = !where && !nextText && !fork && !loading
  const showComposer = bare || composerOpen

  const switchMode = async (next: StudioMode) => {
    if (!onStudioModeChange || next === studioMode || savingMode) return
    setSavingMode(true)
    onStudioModeChange(next)
    try {
      await api.post('utilities?resource=studio-mode', { project_id: project.id, mode: next })
    } catch {
      onStudioModeChange(studioMode)
    } finally {
      setSavingMode(false)
    }
  }

  const requestSpark = async () => {
    if (sparkLoading) return
    setSparkLoading(true)
    setSparkError(null)
    try {
      const res = await api.post('utilities?resource=studio-spark', { project_id: project.id }, { timeout: 15_000 }) as { spark?: StudioSpark }
      if (res?.spark) setSpark(res.spark)
    } catch (e) {
      setSparkError(e instanceof Error ? e.message : "Couldn't get a warm-up right now.")
    } finally {
      setSparkLoading(false)
    }
  }

  return (
    <section
      aria-label="Studio desk"
      className="update-focus rounded-2xl p-4 space-y-3.5"
      style={{ background: 'var(--raised)', border: '1.5px solid var(--edge-bold)' }}
    >
      {/* Top bar: Honest Creative Mode switch */}
      {onStudioModeChange && (
        <div className="flex items-center justify-between gap-2">
          <div
            className="inline-flex rounded-xl p-0.5"
            style={{ background: 'var(--brand-bg)', border: '1px solid var(--edge)' }}
            role="tablist"
            aria-label="Studio mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={studioMode === 'studio'}
              disabled={savingMode}
              onClick={() => { void switchMode('studio') }}
              className={`min-h-[34px] px-2.5 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors ${studioMode === 'studio' ? 'on-pastel' : ''}`}
              style={studioMode === 'studio'
                ? { background: 'var(--butter)', color: '#11152a', border: '1px solid #11152a' }
                : { color: 'var(--brand-text-secondary)' }}
            >
              <Flame size={12} aria-hidden="true" /> In the Studio
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={studioMode === 'composting'}
              disabled={savingMode}
              onClick={() => { void switchMode('composting') }}
              className={`min-h-[34px] px-2.5 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors ${studioMode === 'composting' ? 'on-pastel' : ''}`}
              style={studioMode === 'composting'
                ? { background: 'var(--mint)', color: '#11152a', border: '1px solid #11152a' }
                : { color: 'var(--brand-text-secondary)' }}
            >
              <Leaf size={12} aria-hidden="true" /> Composting
            </button>
          </div>
          {studioMode === 'composting' && (
            <span className="text-[12px]" style={muted}>Gathering quietly</span>
          )}
        </div>
      )}

      {/* Hosts' Question Back — waiting after your last walk episode */}
      {localDossier?.host_question && (
        <div
          className="on-pastel rounded-xl p-3.5 space-y-2"
          style={{ background: 'var(--butter)', color: '#11152a', border: '1px solid #11152a' }}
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
            Reply in 15s (updates your project) →
          </button>
        </div>
      )}

      {/* How Theseus sees this — your Creative Compass with 1-tap steer */}
      {localDossier?.vision && (
        <div className="space-y-2 pb-3 border-b" style={{ borderColor: 'var(--edge)' }}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-mono uppercase tracking-wider" style={muted}>How Theseus sees this</p>
            <button
              type="button"
              onClick={() => setDossierSheet('steer')}
              className="text-[12px] font-semibold underline underline-offset-2 min-h-[32px]"
              style={{ color: 'var(--brand-text-secondary)' }}
            >
              Not quite — steer it
            </button>
          </div>
          <p className="text-[15px] leading-snug font-medium" style={{ color: 'var(--txt)' }}>
            {localDossier.vision}
          </p>
          {localDossier.tension && (
            <p className="text-[13px] leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
              <span className="font-semibold" style={{ color: 'var(--txt)' }}>Live tension:</span> {localDossier.tension}
            </p>
          )}
          {(localDossier.taste_anchors.length > 0 || localDossier.anti_goals.length > 0) && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {localDossier.taste_anchors.map(anchor => (
                <span
                  key={`dna-${anchor}`}
                  className="text-[11px] font-medium px-2 py-0.5 rounded-md"
                  style={{ background: 'var(--brand-bg)', color: 'var(--brand-text-secondary)', border: '1px solid var(--edge)' }}
                >
                  {anchor}
                </span>
              ))}
              {localDossier.anti_goals.map(anti => (
                <span
                  key={`anti-${anti}`}
                  className="text-[11px] font-medium px-2 py-0.5 rounded-md"
                  style={{ background: 'var(--brand-bg)', color: 'var(--brand-text-muted)', border: '1px dashed var(--edge-bold)' }}
                >
                  Not: {anti}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {loading && !where && (
        <p className="flex items-center gap-2 text-[14px]" style={{ color: 'var(--brand-text-secondary)' }}>
          <Loader2 size={14} className="animate-spin" /> Reading your notes on this…
        </p>
      )}

      {where && (
        <div className="space-y-1">
          {where.own ? (
            <LastUpdate projectId={project.id} text={where.text} day={dayLabel(where.at)} />
          ) : (
            <>
              <p className="text-[12px]" style={muted}>Where you are, from your {summary?.where?.from ?? 'notes'}</p>
              <p className="text-[15px] leading-snug line-clamp-3" style={{ color: 'var(--brand-text-secondary)' }}>{where.text}</p>
            </>
          )}
          {noticed && <p className="text-[13px] leading-snug pt-1" style={{ color: 'var(--brand-text-primary)' }}>{noticed}</p>}
        </div>
      )}

      {(nextText || fork || (showMove && moveBusy)) && (
        <div
          className="pl-3.5 py-1 space-y-1"
          style={{ borderLeft: `3px solid ${tint ?? 'var(--butter)'}` }}
        >
          <p className="eyebrow">{fork ? 'First, decide' : 'Next'}</p>
          {nextText || fork ? (
            <p className="type-lead">{nextText ?? fork}</p>
          ) : (
            <p className="flex items-center gap-2 text-[14px]" style={{ color: 'var(--brand-text-secondary)' }}>
              <Loader2 size={14} className="animate-spin" /> Working out where to start…
            </p>
          )}
          {showMove && move?.doneWhen && (
            <p className="flex items-start gap-2 text-[13px] leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
              <Flag size={13} className="mt-0.5 flex-shrink-0" style={{ color: 'rgb(var(--brand-primary-rgb))' }} />
              {move.doneWhen}
            </p>
          )}
          {showMove && move && (
            <>
              <button onClick={() => setTweaking(t => !t)} className="text-[12px] min-h-[36px] underline underline-offset-2" style={{ color: 'var(--brand-text-muted)' }}>
                {tweaking ? 'Keep this one' : 'Not this — change it'}
              </button>
              {tweaking && <MoveTweak projectId={project.id} onClose={() => setTweaking(false)} />}
            </>
          )}
        </div>
      )}

      {sparkError && (
        <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>{sparkError}</p>
      )}

      {spark && (
        <div
          className="on-pastel rounded-xl p-3.5 space-y-2"
          style={{ background: 'var(--peach)', color: '#11152a', border: '1px solid #11152a' }}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider">
            <span>{spark.minutes}-min warm-up · {spark.material}</span>
            <button
              type="button"
              aria-label="Dismiss warm-up"
              onClick={() => setSpark(null)}
              className="p-1 -m-1 opacity-70 hover:opacity-100"
            >
              <X size={13} />
            </button>
          </div>
          <p className="text-[15px] font-medium leading-snug">{spark.prompt}</p>
          {onAddMade && (
            <button
              type="button"
              onClick={onAddMade}
              className="text-[13px] font-bold underline underline-offset-4 min-h-[36px]"
            >
              Did it — drop it onto the timeline →
            </button>
          )}
        </div>
      )}

      {/* Contextual Quick-Add Bar */}
      <div className="pt-2.5 border-t" style={{ borderColor: 'var(--edge)' }}>
        {fork && showMove ? (
          <button onClick={onUpdate} className="neon-button w-full py-3 rounded-xl text-[15px] font-semibold">
            Answer it
          </button>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setComposerOpen(o => !o)}
                aria-expanded={showComposer}
                className={`min-h-[42px] px-3.5 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors ${showComposer ? 'on-pastel' : ''}`}
                style={showComposer
                  ? { background: 'var(--peach)', color: '#11152a', border: '1px solid #11152a' }
                  : { background: 'var(--brand-bg)', color: 'var(--brand-text-primary)', border: '1px solid var(--edge-bold)' }}
              >
                <Mic size={14} aria-hidden="true" />
                {showComposer && !bare ? 'Close update' : 'Log update'}
              </button>

              {onAddMade && (
                <button
                  type="button"
                  onClick={onAddMade}
                  className="on-pastel min-h-[42px] px-3.5 rounded-xl text-[13px] font-bold inline-flex items-center gap-1.5"
                  style={{ background: 'var(--lilac)', color: '#11152a', border: '1px solid #11152a' }}
                >
                  <Plus size={14} aria-hidden="true" /> Drop {unit ? `a ${unit}` : 'a piece'}
                </button>
              )}

              <button
                type="button"
                onClick={() => { void requestSpark() }}
                disabled={sparkLoading}
                className="min-h-[42px] px-3 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5"
                style={{ background: 'var(--brand-bg)', color: 'var(--brand-text-secondary)', border: '1px solid var(--edge)' }}
              >
                {sparkLoading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} aria-hidden="true" />}
                {spark ? 'Another spark' : '5-min spark'}
              </button>

              {!localDossier?.vision && (
                <button
                  type="button"
                  onClick={() => setDossierSheet('brief')}
                  className="min-h-[42px] px-3 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5"
                  style={{ background: 'var(--brand-bg)', color: 'var(--brand-text-secondary)', border: '1px solid var(--edge)' }}
                >
                  <Headphones size={13} aria-hidden="true" />
                  Brief the hosts
                </button>
              )}
            </div>

            {showComposer && (
              <div className="pt-2 border-t" style={{ borderColor: 'var(--edge)' }}>
                <UpdateBox project={project} onAddMade={onAddMade} label={where || nextText ? undefined : ROW_ASK} />
              </div>
            )}
          </div>
        )}
      </div>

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

/** Their last Update, in their words. Tap to fix it in place. */
function LastUpdate({ projectId, text, day }: { projectId: string; text: string; day: string | null }) {
  const [editing, setEditing] = useState(false)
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
        <p className="text-[13px] flex items-center gap-3" style={muted}>
          <span>Your last update{day ? `, ${day}` : ''}</span>
          <button onClick={() => setEditing(true)} className="min-h-[40px] underline underline-offset-2">Edit</button>
        </p>
        <button onClick={() => setEditing(true)} className="block w-full text-left text-[15px] leading-snug line-clamp-4" style={{ color: 'var(--brand-text-secondary)' }} aria-label="Edit your last update">
          “{text}”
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
