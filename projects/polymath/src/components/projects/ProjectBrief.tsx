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
 * - Next move: a one-off's move always; an ongoing project's only when it
 *   doesn't repeat one of your own threads.
 * - One Update box, first (owner, 12 Dec 2026: "I have to scroll through too
 *   much stuff to update"): type, or tap the mic (UpdateBox.tsx). With
 *   nothing of theirs yet it asks Home's row question ("Where did you get
 *   to?"). Their last Update is edited in place: tap it. Under it, one
 *   thing noticed beside earlier updates (update-insight.ts), never a replay.
 */

import { isGraveyard } from '../../utils/projectStatus'
import { useEffect, useState } from 'react'
import { Flag, Loader2 } from 'lucide-react'
import { api } from '../../lib/apiClient'
import { readStoredMove, useMoveStore } from '../../stores/useMoveStore'
import { splitDoneWhen } from '../../lib/moveText'
import { daysQuiet, isLiveStatus, readThemes, UP_TO_SPEED_AFTER_DAYS, type UpToSpeed } from '../../lib/projectThemes'
import { moveRepeatsAThread, noticedFor, pickWhere, sinceLastTime, spokenPart, type Dated } from '../../lib/projectBrief'
import { MoveTweak } from '../home/MoveTweak'
import { ROW_ASK } from '../../lib/rowLine'
import { UpdateBox } from './UpdateBox'
import { lastUpdateAt, sameSitting } from '../../lib/lastUpdate'
import { editLastUpdate } from './useUpdateSave'
import type { Project } from '../../types'

const muted = { color: 'var(--brand-text-muted)' }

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

export function ProjectBrief({ project, updates, onUpdate, onAddMade, oneOff, hideMove, children }: {
  project: Project
  updates: Dated[]
  /** Opens the sheet: only to answer a fork now. */
  onUpdate: () => void
  onAddMade?: () => void
  oneOff: boolean
  /** Threads are leading (ongoing, worked lately) or it can't be started yet. */
  hideMove?: boolean
  /** What the project is (description, end, things to tick off): it joins the card below the Update box. */
  children?: React.ReactNode
}) {
  const live = project.status !== 'completed' && !isGraveyard(project.status)
  const { data: summary, loading } = useUpToSpeed(project)

  const stored = readStoredMove(project.metadata, project.last_closeout_text)
  const move = stored?.kind === 'move' ? splitDoneWhen(stored.text) : null
  const fork = stored?.kind === 'fork' ? stored.text : null
  const threads = readThemes(project.metadata).map(t => t.text)
  const showMove = !hideMove && (oneOff || !moveRepeatsAThread(threads, move?.move ?? null))

  const moveBusy = useMoveStore(s => s.moveBusy)
  const [tweaking, setTweaking] = useState(false)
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
  // "And just to be clear…" a minute after the real update: show both.
  const before = where?.own ? sameSitting(updates, where.at, where.text) : []
  const since = sinceLastTime(updates, where?.at ?? null, where?.own ? where.text : null).slice(0, 3)
  const open = summary?.open ?? []
  const noticed = where?.own ? noticedFor(project.metadata, project.last_closeout_text) : null

  // With nothing to say yet it is just the button, not a box around it.
  const hasContent = (loading && !where) || !!where || open.length > 0 || since.length > 0 || (showMove && !!(move || fork || moveBusy))

  return (
    <section aria-label="Where this project is" className="space-y-4">
      {/* The one thing to do on this page, so it is the one card with weight:
          a hard edge and a hard shadow like Home's card, a paper-white box to write in. */}
      <div className="update-focus rounded-2xl p-4" style={{ background: 'var(--raised)', border: '2px solid var(--ink)', boxShadow: '3px 3px 0 var(--ink)' }}>
        {fork && showMove ? (
          <button onClick={onUpdate} className="neon-button w-full py-3 rounded-xl text-[15px] font-semibold">Answer it</button>
        ) : (
          <UpdateBox project={project} onAddMade={onAddMade} label={hasContent ? undefined : ROW_ASK} />
        )}
      </div>

      {(hasContent || !!children) && <div className="rounded-2xl p-4 space-y-5" style={{ background: 'var(--raised)', border: '1px solid var(--edge-bold)' }}>
      {loading && !where && (
        <p className="flex items-center gap-2 text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>
          <Loader2 size={14} className="animate-spin" /> Reading your notes on this…
        </p>
      )}

      {where && (
        <div className="space-y-1">
          {where.own ? (
            <>
              <LastUpdate projectId={project.id} text={where.text} day={dayLabel(where.at)} />
              {/* Newest first: what they said a moment before sits under it, small. */}
              {before.length > 0 && <p className="text-[13px] pt-1" style={muted}>Just before that, you said:</p>}
              {before.map(b => (
                <p key={b.at} className="text-[13px] leading-snug line-clamp-3" style={muted}>“{b.text}”</p>
              ))}
              {noticed && (
                <p className="text-[15px] leading-snug pt-2" style={{ color: 'var(--brand-text-primary)' }}>
                  <span className="eyebrow block mb-0.5">Since last time</span>
                  {noticed}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="type-lead">{where.text}</p>
              <p className="text-[13px]" style={muted}>From your {summary?.where?.from ?? 'notes'}</p>
            </>
          )}
        </div>
      )}

      {open.length > 0 && (
        <div className="space-y-1.5">
          <p className="eyebrow">Still open</p>
          {open.map(o => (
            <p key={o.text} className="text-[15px] leading-snug" style={{ color: 'var(--brand-text-primary)' }}>{o.text}</p>
          ))}
        </div>
      )}

      {since.length > 0 && (
        <div className="space-y-2">
          <p className="eyebrow">Since then you said</p>
          {since.map(s => (
            <div key={s.at + s.text.slice(0, 20)}>
              <p className="text-[15px] leading-snug line-clamp-3" style={{ color: 'var(--brand-text-secondary)' }}>{spokenPart(s.text)}</p>
              <p className="text-[13px]" style={muted}>{dayLabel(s.at)}</p>
            </div>
          ))}
        </div>
      )}

      {showMove && (move || fork || moveBusy) && (
        <div className="space-y-1.5">
          <p className="eyebrow">{fork ? 'First, decide' : 'Next move'}</p>
          {move || fork ? (
            <p className="type-lead">{move ? move.move : fork}</p>
          ) : (
            <p className="flex items-center gap-2 text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>
              <Loader2 size={14} className="animate-spin" /> Working out where to start…
            </p>
          )}
          {move?.doneWhen && (
            <p className="flex items-start gap-2 text-[13px] leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
              <Flag size={13} className="mt-0.5 flex-shrink-0" style={{ color: 'rgb(var(--brand-primary-rgb))' }} />
              {move.doneWhen}
            </p>
          )}
          {move && (
            <>
              <button onClick={() => setTweaking(t => !t)} className="w-full text-[13px] min-h-[44px]" style={muted}>
                {tweaking ? 'Keep this one' : 'Not this — change it'}
              </button>
              {tweaking && <MoveTweak projectId={project.id} onClose={() => setTweaking(false)} />}
            </>
          )}
        </div>
      )}
      {children && <div className={`space-y-5 ${hasContent ? 'pt-5 border-t' : ''}`} style={{ borderColor: 'var(--edge)' }}>{children}</div>}
      </div>}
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
