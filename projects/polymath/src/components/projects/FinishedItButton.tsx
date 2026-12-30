/**
 * The small-finish footer on a project page: one quiet "Finished it", and
 * when the thing can't be started yet, a plain line saying why with a
 * "Got it" for when it can. One tap each, no ceremony, nothing lit: the
 * big project owns the page's one bright button.
 */

import { isGraveyard } from '../../utils/projectStatus'
import { useMemo, useState } from 'react'
import { ArrowRight, Check, Loader2 } from 'lucide-react'
import { api } from '../../lib/apiClient'
import { useProjectStore } from '../../stores/useProjectStore'
import { useToast } from '../ui/toast'
import { blockedReason, isSmallFinish } from '../../lib/season'
import { projectShape, allPartsDone } from '../../lib/projectShape'
import { isOngoing } from '../../lib/projectStage'
import type { Project } from '../../types'

function niceDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
}

export function FinishedItButton({ project }: { project: Project }) {
  const updateProject = useProjectStore(s => s.updateProject)
  const allProjects = useProjectStore(s => s.allProjects)
  const { addToast } = useToast()
  const [saving, setSaving] = useState(false)
  const [choosingArchive, setChoosingArchive] = useState(false)
  const [note, setNote] = useState('')
  // Any one-off can be finished in a tap: a small finish, or any project that
  // isn't read off long-running "Keep in mind" lines (a coaster, not the book).
  // A quick job can be finished in a tap; a big project once every row is
  // ticked; something you keep at never (it lines up the next one instead).
  const shape = projectShape(project)
  const ongoingTargets = useMemo(
    () => (allProjects ?? []).filter(
      p => p.id !== project.id && p.status !== 'completed' && !isGraveyard(p.status) && isOngoing(p),
    ),
    [allProjects, project.id],
  )
  const ready = shape === 'quick' || (shape === 'big' && allPartsDone(project.metadata))
  if (project.status === 'completed' || isGraveyard(project.status)) return null
  if (!isSmallFinish(project) && !ready) return null
  const blocked = blockedReason(project)

  const finish = async () => {
    setSaving(true)
    try {
      await updateProject(project.id, { status: 'completed' })
      setChoosingArchive(false)
      addToast({ title: 'Done.', description: `${project.title} is on your shelf. Add a photo of it below.`, variant: 'success' })
    } catch {
      addToast({ title: "Couldn't save that", description: 'Try again in a moment.', variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const finishInto = async (target: Project) => {
    setSaving(true)
    try {
      const res = await api.post('utilities?resource=project-outputs', {
        action: 'archive-to',
        from_project_id: project.id,
        to_project_id: target.id,
        note: note.trim() || undefined,
      }) as { copied?: number }
      await useProjectStore.getState().fetchProjects()
      setChoosingArchive(false)
      const movedText = res?.copied
        ? `Moved ${res.copied} ${res.copied === 1 ? 'piece' : 'pieces'} into ${target.title}.`
        : `Archived into ${target.title}.`
      addToast({ title: 'Done.', description: movedText, variant: 'success' })
    } catch {
      addToast({ title: "Couldn't archive into that project", description: 'Try again in a moment.', variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const gotIt = async () => {
    setSaving(true)
    try {
      await api.post('utilities?resource=season', { action: 'unblock', project_id: project.id })
      await useProjectStore.getState().fetchProjects()
    } catch {
      addToast({ title: "Couldn't save that", description: 'Try again in a moment.', variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      {blocked && (
        <div className="flex items-center justify-between gap-3 py-2">
          <p className="text-[15px] leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
            {blocked.waiting ? `Waiting for ${blocked.waiting}.` : `Can start from ${niceDay(blocked.from!)}.`}
          </p>
          <button
            onClick={() => { void gotIt() }}
            disabled={saving}
            className="text-[13px] font-semibold py-2 px-3 -mr-2 whitespace-nowrap flex-shrink-0 disabled:opacity-50"
            style={{ color: 'rgb(var(--brand-primary-rgb))' }}
          >
            Got it
          </button>
        </div>
      )}

      {!choosingArchive ? (
        <button
          onClick={() => {
            if (ongoingTargets.length > 0) {
              setChoosingArchive(true)
            } else {
              void finish()
            }
          }}
          disabled={saving}
          className="w-full min-h-[44px] text-[15px] font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
          style={{ color: 'var(--brand-text-secondary)' }}
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
          {saving ? 'Saving…' : 'Finished it'}
        </button>
      ) : (
        <div className="space-y-3 pt-3 border-t" style={{ borderColor: 'var(--edge)' }}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[15px] font-semibold">
              Finish into an ongoing collection?
            </p>
            <button
              type="button"
              onClick={() => setChoosingArchive(false)}
              className="text-[13px] min-h-[44px] px-2 -mr-2"
              style={{ color: 'var(--brand-text-muted)' }}
            >
              Cancel
            </button>
          </div>
          <p className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>
            Any photos or links under What you made will carry over into the collection.
          </p>
          <input
            type="text"
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="Optional reflection to carry over…"
            disabled={saving}
            className="field w-full px-3 py-2 text-[14px]"
          />
          <div className="flex flex-wrap gap-2">
            {ongoingTargets.map(target => (
              <button
                key={target.id}
                type="button"
                disabled={saving}
                onClick={() => { void finishInto(target) }}
                className="quiet-pill inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                    <span>Saving…</span>
                  </>
                ) : (
                  <>
                    <span>Finish into {target.title}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            ))}
            <button
              type="button"
              disabled={saving}
              onClick={() => { void finish() }}
              className="quiet-pill inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium disabled:opacity-50"
            >
              {saving ? <><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Saving…</> : 'Just mark Done'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
