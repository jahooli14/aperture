/**
 * Reading what the move-writer needs from the database, and saving what it
 * wrote. The writing itself is next-move.ts (pure, tested); this is the
 * plumbing, kept apart so the prompt can be tested without a database.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { readStage } from './project-state.js'
import { madeSummary } from './made.js'
import {
  stageFor, readMove, readFeedback,
  type MoveInput, type NextMove, type MoveFeedback,
} from './next-move.js'

export interface MoveContext {
  input: MoveInput
  metadata: Record<string, unknown>
  current: NextMove | null
}

interface Overrides {
  note?: string | null
  did?: string[]
  said?: string | null
  answering?: string | null
  /** Treat the project as this far from its last session (close passes 0). */
  daysAway?: number
}

export async function loadMoveContext(
  supabase: SupabaseClient,
  userId: string,
  projectId: string,
  overrides: Overrides = {},
): Promise<MoveContext | null> {
  const [projectRes, sessionsRes, fragmentsRes, madeRes, triagedRes, pinnedRes, pinnedObjRes] = await Promise.all([
    supabase
      .from('projects')
      .select('title, description, metadata, last_closeout_text, last_session_ended_at, created_at')
      .eq('id', projectId).eq('user_id', userId).single(),
    supabase
      .from('sessions')
      .select('closeout_text, ended_at')
      .eq('project_id', projectId).eq('user_id', userId)
      .not('ended_at', 'is', null)
      .order('ended_at', { ascending: false })
      .limit(6),
    supabase
      .from('fragments')
      .select('text')
      .eq('project_id', projectId).eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(6),
    // What they made. Without it the writer told the petrol stations book
    // "nothing has been made yet" with four photos on its shelf.
    supabase
      .from('project_outputs')
      .select('kind, title, note, link_meta, made_on, created_at')
      .eq('project_id', projectId).eq('user_id', userId)
      .limit(500),
    // The newest note filed under it (an Update is one). Sessions are gone,
    // so without this the book, Updated two days ago, read as seven weeks
    // away (last session 17 Oct).
    supabase
      .from('memories').select('created_at')
      .eq('user_id', userId).filter('triage->>project_id', 'eq', projectId)
      .order('created_at', { ascending: false }).limit(1),
    supabase
      .from('memories').select('created_at')
      .eq('user_id', userId).filter('source_reference', 'eq', JSON.stringify(`project:${projectId}`))
      .order('created_at', { ascending: false }).limit(1),
    supabase
      .from('memories').select('created_at')
      .eq('user_id', userId)
      .filter('source_reference->>type', 'eq', 'project')
      .filter('source_reference->>id', 'eq', projectId)
      .order('created_at', { ascending: false }).limit(1),
  ])
  if (projectRes.error || !projectRes.data) {
    console.error('[next-move] project load failed:', projectRes.error?.message)
    return null
  }
  if (sessionsRes.error) console.warn('[next-move] sessions load failed:', sessionsRes.error.message)
  if (fragmentsRes.error) console.warn('[next-move] fragments load failed:', fragmentsRes.error.message)
  // Before the made-things migration the table is missing: carry on without it.
  const made = (madeRes.error ? [] : madeRes.data ?? []) as Parameters<typeof madeSummary>[0]

  const project = projectRes.data
  const metadata: Record<string, unknown> = (project.metadata as Record<string, unknown>) ?? {}
  const tasks: any[] = Array.isArray(metadata.tasks) ? (metadata.tasks as any[]) : []
  const done = tasks
    .filter(t => t?.done && typeof t.text === 'string')
    .sort((a, b) => String(b.completed_at ?? '').localeCompare(String(a.completed_at ?? '')))
  const sessions = sessionsRes.data ?? []
  const note = overrides.note !== undefined ? overrides.note : (project.last_closeout_text ?? null)
  const pastNotes = sessions
    .map(s => s.closeout_text as string | null)
    .filter((t): t is string => !!t && t.trim() !== (note ?? '').trim())
    .slice(0, 4)

  // A piece made counts as work, so a project with a photo from last week
  // isn't treated as a month away.
  const lastNote = [...(triagedRes.data ?? []), ...(pinnedRes.data ?? []), ...(pinnedObjRes.data ?? [])]
    .map(r => String((r as { created_at: string }).created_at)).sort().pop() ?? null
  const lastWorked = [project.last_session_ended_at || project.created_at, latestMade(made), lastNote]
    .filter((d): d is string => !!d).sort().pop() ?? null
  const daysAway = overrides.daysAway ?? (lastWorked
    ? Math.floor((Date.now() - new Date(lastWorked).getTime()) / 86_400_000)
    : 0)
  const current = readMove(metadata)
  const endGoal = typeof metadata.end_goal === 'string' && metadata.end_goal.trim() ? metadata.end_goal.trim() : null

  const input: MoveInput = {
    title: project.title,
    description: project.description ?? null,
    endGoal,
    stage: stageFor({
      sessionsEver: sessions.length, doneCount: done.length, daysAway, madeCount: made.length,
      makingNow: readStage(metadata) === 'active',
    }),
    daysAway,
    note: note?.trim() || null,
    did: overrides.did ?? [],
    lastMove: current?.kind === 'move' ? current.text : null,
    log: done.slice(0, 8).map(t => t.text as string),
    pastNotes,
    heading: tasks
      .filter(t => t && !t.done && typeof t.text === 'string')
      .sort((a, b) => (typeof a.order === 'number' ? a.order : 0) - (typeof b.order === 'number' ? b.order : 0))
      .slice(0, 5)
      .map(t => t.text as string),
    captures: (fragmentsRes.data ?? []).map(f => f.text as string).filter(Boolean),
    made: madeSummary(made) || null,
    feedback: readFeedback(metadata),
    said: overrides.said ?? null,
    answering: overrides.answering ?? null,
  }
  return { input, metadata, current }
}

/** The day of the newest piece (made_on, else when it was added). Pure. */
export function latestMade(items: { made_on?: string | null; created_at: string }[]): string | null {
  return items.map(i => i.made_on || i.created_at.slice(0, 10)).sort().pop() ?? null
}

/**
 * One write. Reads metadata fresh first, so a move saved on the back of a
 * slow model call can't wipe a task list that changed in the meantime.
 */
export async function saveMove(
  supabase: SupabaseClient,
  userId: string,
  projectId: string,
  move: NextMove,
  feedback?: MoveFeedback[],
): Promise<void> {
  const { data, error } = await supabase
    .from('projects').select('metadata').eq('id', projectId).eq('user_id', userId).single()
  if (error) {
    console.error('[next-move] could not re-read the project before saving:', error.message)
    return
  }
  const metadata = (data?.metadata as Record<string, unknown>) ?? {}
  const { error: saveErr } = await supabase
    .from('projects')
    .update({ metadata: { ...metadata, next_move: move, ...(feedback ? { move_feedback: feedback } : {}) } })
    .eq('id', projectId).eq('user_id', userId)
  if (saveErr) console.error('[next-move] save failed:', saveErr.message)
}

/** Drops the stored move: after an Update that named no next step, an old
 *  move left on the card would be the app talking over their words. */
export async function clearMove(supabase: SupabaseClient, userId: string, projectId: string, feedback?: MoveFeedback[]): Promise<void> {
  const { data, error } = await supabase
    .from('projects').select('metadata').eq('id', projectId).eq('user_id', userId).single()
  if (error) return
  const { next_move: _gone, ...rest } = (data?.metadata as Record<string, unknown>) ?? {}
  const metadata = feedback ? { ...rest, move_feedback: feedback } : rest
  const { error: saveErr } = await supabase.from('projects').update({ metadata }).eq('id', projectId).eq('user_id', userId)
  if (saveErr) console.error('[next-move] clear failed:', saveErr.message)
}
