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

export function useUpdateSave(project: Project, onAddMade?: () => void) {
  const draftKey = `update-draft:${project.id}`
  const [text, setText] = useState(() => { try { return localStorage.getItem(draftKey) ?? '' } catch { return '' } })
  const inFlight = useRef(0)
  // A second tap before the box has emptied must not send it again.
  const lastSent = useRef<{ text: string; at: number } | null>(null)
  const mounted = useRef(true)
  const { addToast } = useToast()
  const repeating = !!(project.metadata as { cycle?: unknown } | undefined)?.cycle

  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    try {
      if (text.trim()) localStorage.setItem(draftKey, text)
      else if (inFlight.current === 0) localStorage.removeItem(draftKey)
    } catch { /* private window */ }
  }, [text, draftKey])

  /** Hands the words to the server and empties the box. False when there's nothing to save. */
  const handOff = (): boolean => {
    const said = text.trim()
    if (!said) return false
    if (lastSent.current && lastSent.current.text === said && Date.now() - lastSent.current.at < 10_000) return false
    lastSent.current = { text: said, at: Date.now() }
    const { id, title } = project
    const keep = (t: string) => { try { localStorage.setItem(draftKey, t) } catch { /* private window */ } }
    inFlight.current++
    void saveUpdateInBackground(said, title, repeating, {
      post: t => (api.post('utilities?resource=project-update', { project_id: id, text: t }, { timeout: 60_000 }) as Promise<UpdateReply>)
        .catch((e: unknown) => {
          // Put the words back where they were typed.
          keep(t)
          if (mounted.current) setText(c => (c.trim() ? c : t))
          throw e
        }),
      keepDraft: keep,
      clearDraft: () => { try { if (!localStorage.getItem(draftKey) || localStorage.getItem(draftKey) === said) localStorage.removeItem(draftKey) } catch { /* private window */ } },
      refresh: () => {
        void Promise.resolve(useProjectStore.getState().fetchProjects(true)).catch(() => {})
        window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: id } }))
      },
      toast: t => addToast({
        title: t.title,
        description: t.description,
        variant: t.variant,
        action: t.offerDone
          ? { label: 'Mark it done', onClick: () => { void useProjectStore.getState().updateProject(id, { status: 'completed' }) } }
          : t.variant === 'success' && onAddMade ? { label: 'Add a photo', onClick: onAddMade } : undefined,
      }),
    }).finally(() => { inFlight.current-- })
    setText('')
    return true
  }

  return { text, setText, handOff, draftKey }
}

/** Correct the last Update's words in place. The note and the line on the card change; nothing is re-read. */
export async function editLastUpdate(projectId: string, text: string): Promise<void> {
  await api.post('utilities?resource=project-update', { project_id: projectId, action: 'edit', text })
  await Promise.resolve(useProjectStore.getState().fetchProjects(true)).catch(() => {})
  window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId } }))
}
