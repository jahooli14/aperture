/**
 * Saving an Update, shared by the sheet (Home) and the box on the project
 * page. Typed or said, the words go to the same place: the server saves the
 * note, then reads it behind the screen (lib/updateInBackground.ts).
 *
 * Their words are never lost: kept in a draft slot per project while typed,
 * kept there while the save is in flight, and put back in the box if the
 * save fails.
 */

import { useEffect, useRef, useState } from 'react'
import { api } from '../../lib/apiClient'
import { saveUpdateInBackground, type UpdateReply } from '../../lib/updateInBackground'
import { useToast } from '../ui/toast'
import { useProjectStore } from '../../stores/useProjectStore'
import type { ProjectShape } from '../../lib/projectShape'
import type { Project } from '../../types'
import { restoreFailed, withoutSaved } from '../../lib/lastUpdate'

/**
 * What the Update box asks. After a session people dump loose thoughts
 * ("this bit works, the landlord's good, maybe she leaves earlier"), not a
 * report, so a big project asks for that and the server does the sorting;
 * only a quick job is read against its move, so only it asks where they got to.
 */
export function updateWords(shape: ProjectShape): { heading: string; hint: string; example: string } {
  if (shape === 'big') return {
    heading: 'How did it go?',
    hint: 'Say whatever’s on your mind from the session: what worked, what didn’t, any hunches. It sorts it out.',
    example: 'This bit works. The landlord’s good. Maybe she leaves earlier.',
  }
  if (shape === 'ongoing') return {
    heading: 'How did it go?',
    hint: 'What you practised, a piece you finished, or anything that struck you.',
    example: 'Tried the slow blend out of the second record. It works.',
  }
  return {
    heading: 'Where did you get to?',
    hint: 'One sentence on where you got to.',
    example: 'Trimmed chapter two. Or an idea: open on the pay phone.',
  }
}

/** A save older than this with no answer died (the request times out at 60s): its words go back in the box. */
const PENDING_DEAD_MS = 90_000

export function useUpdateSave(project: Project, onAddMade?: () => void, opts: { inPlace?: boolean } = {}) {
  const draftKey = `update-draft:${project.id}`
  // Words being saved live in their own slot, so a page that redraws while the
  // save is in flight doesn't put them back in the box (12 Dec 2026: the box
  // refilled with the update just saved, under the same words as "where you are").
  const pendingKey = `update-pending:${project.id}`
  const [text, setText] = useState(() => {
    try {
      const draft = localStorage.getItem(draftKey) ?? ''
      const pending = JSON.parse(localStorage.getItem(pendingKey) ?? 'null') as { text?: string; at?: number } | null
      // A save that died with the app closed: its words go back above any
      // draft (it used to be dropped whenever a draft was waiting too).
      if (pending?.text && Date.now() - (pending.at ?? 0) > PENDING_DEAD_MS) return restoreFailed(draft, pending.text)
      return draft
    } catch { /* private window */ }
    return ''
  })
  const [saving, setSaving] = useState(false)
  const inFlight = useRef(0)
  // A second tap before the box has emptied must not send it again.
  const lastSent = useRef<{ text: string; at: number } | null>(null)
  const mounted = useRef(true)
  const { addToast, updateToast } = useToast()
  const repeating = !!(project.metadata as { cycle?: unknown } | undefined)?.cycle

  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  // A save the phone gave up on (60s timeout, or the app closed mid-save)
  // often landed anyway: the words then sat in the box AND under "where you
  // are" (13 Dec 2026). Once the project says they're saved, empty the box.
  // Checked when the page opens and when a new save lands, never while they
  // type: a half-typed sentence must never be taken for a saved one.
  const lastSaved = project.last_closeout_text
  const textNow = useRef(text)
  textNow.current = text
  useEffect(() => {
    const left = withoutSaved(textNow.current, lastSaved)
    if (left === textNow.current) return
    setText(left)
    try {
      localStorage.removeItem(pendingKey)
      if (left.trim()) localStorage.setItem(draftKey, left)
      else localStorage.removeItem(draftKey)
    } catch { /* private window */ }
  }, [lastSaved, draftKey, pendingKey])
  useEffect(() => {
    try {
      if (text.trim()) localStorage.setItem(draftKey, text)
      else localStorage.removeItem(draftKey)
    } catch { /* private window */ }
  }, [text, draftKey])

  /** Hands the words to the server and empties the box. False when there's nothing to save. */
  const handOff = (): boolean => {
    const said = text.trim()
    if (!said) return false
    if (lastSent.current && lastSent.current.text === said && Date.now() - lastSent.current.at < 10_000) return false
    lastSent.current = { text: said, at: Date.now() }
    const { id, title } = project
    const keep = (t: string) => { try { localStorage.setItem(pendingKey, JSON.stringify({ text: t, at: Date.now() })) } catch { /* private window */ } }
    inFlight.current++
    setSaving(true)
    const savingToastId = addToast({
      title: `Saving to ${title}…`,
      loading: true,
    })
    void saveUpdateInBackground(said, title, repeating, {
      post: t => (api.post('utilities?resource=project-update', { project_id: id, text: t }, { timeout: 60_000 }) as Promise<UpdateReply>)
        .catch((e: unknown) => {
          // Put the words back where they were typed, above anything typed
          // since (that used to win, and the failed words were lost).
          try {
            localStorage.setItem(draftKey, restoreFailed(localStorage.getItem(draftKey) ?? '', t))
            localStorage.removeItem(pendingKey)
          } catch { /* private window */ }
          if (mounted.current) setText(c => restoreFailed(c, t))
          // A timeout often means it saved anyway: look again, and the box
          // empties itself if it did (withoutSaved, above).
          setTimeout(() => { void Promise.resolve(useProjectStore.getState().fetchProjects(true)).catch(() => {}) }, 5_000)
          throw e
        }),
      keepDraft: keep,
      clearDraft: () => {
        try {
          localStorage.removeItem(pendingKey)
          if (localStorage.getItem(draftKey) === said) localStorage.removeItem(draftKey)
        } catch { /* private window */ }
      },
      shownInPlace: opts.inPlace,
      refresh: () => {
        void Promise.resolve(useProjectStore.getState().fetchProjects(true)).catch(() => {})
        window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: id } }))
      },
      toast: t => {
        // On the project page the brief shows what came back; morph the saving
        // spinner into a brief confirmation toast (or full actionable toast).
        if (opts.inPlace && t.variant === 'success' && !t.offerDone && !t.description?.startsWith('Ticked')) {
          updateToast(savingToastId, {
            title: t.title,
            variant: 'success',
            duration: 2200,
          })
          return
        }
        updateToast(savingToastId, {
          title: t.title,
          description: t.description,
          variant: t.variant,
          action: t.offerDone
            ? { label: 'Mark it done', onClick: () => { void useProjectStore.getState().updateProject(id, { status: 'completed' }) } }
            : t.variant === 'success' && onAddMade ? { label: 'Add a photo', onClick: onAddMade } : undefined,
        })
      },
    }).finally(() => {
      inFlight.current--
      if (mounted.current && inFlight.current === 0) setSaving(false)
    })
    setText('')
    return true
  }

  return { text, setText, handOff, draftKey, saving }
}

/** Correct the last Update's words in place. The note and the line on the card change; nothing is re-read. */
export async function editLastUpdate(projectId: string, text: string, was?: string): Promise<void> {
  // `was` is the words on screen, so the server fixes that note even if a newer Update is still saving.
  await api.post('utilities?resource=project-update', { project_id: projectId, action: 'edit', text, was })
  await Promise.resolve(useProjectStore.getState().fetchProjects(true)).catch(() => {})
  window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId } }))
}
