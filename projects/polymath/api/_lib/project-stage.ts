/**
 * Moving a project between the owner's four stages (Nov 2026):
 * idea / build / active / done, stored as `metadata.stage`.
 *
 * One route (`projects?resource=stage`, POST { project_id, stage }) writes the
 * stage and the status/state that go with it, so every older reader of
 * status and state (the home card, drift-decay, the corpus) agrees:
 *   idea   -> dormant, mull       (never nagged, never decays)
 *   build  -> active, mull        (quiet, ready to pick up)
 *   active -> active; live only if nothing else is on Today. Several
 *             projects can be Making now (owner, Dec 2026: "I've lost Going
 *             Analogue": making the mix active had evicted the novel to the
 *             build list). Which one is on Today is declare-live's job.
 *   done   -> completed, harvested
 *
 * `stage` is a server-owned metadata key (server-owned-metadata.ts), so a
 * stale client cache can't PATCH it away. The metadata is re-read fresh
 * before writing.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { readStage, type Stage } from './project-state.js'
import { stampFinished } from './finished-at.js'

export interface StageRowUpdate {
  status: 'dormant' | 'active' | 'completed'
  state: 'mull' | 'live' | 'harvested'
  is_priority: boolean
  metadata: Record<string, unknown>
  up_next_position?: null
}

/** Pins or unpins a build-list project (metadata.up_next). Pure. */
export function withUpNext(metadata: Record<string, unknown>, on: boolean): Record<string, unknown> {
  const next = { ...metadata }
  if (on) next.up_next = true
  else delete next.up_next
  return next
}

/** The row update for moving a project to `stage`. Pure. */
export function stageRowUpdate(stage: Stage, metadata: unknown, liveElsewhere = false): StageRowUpdate {
  const base = (metadata && typeof metadata === 'object' ? metadata : {}) as Record<string, unknown>
  const next: Record<string, unknown> = { ...base, stage }
  // "Up next" only means something on the build list.
  if (stage !== 'build') delete next.up_next
  switch (stage) {
    case 'idea': return { status: 'dormant', state: 'mull', is_priority: false, metadata: next }
    case 'build': return { status: 'active', state: 'mull', is_priority: false, metadata: next }
    case 'active': return liveElsewhere
      ? { status: 'active', state: 'mull', is_priority: false, metadata: next, up_next_position: null }
      : { status: 'active', state: 'live', is_priority: true, metadata: next, up_next_position: null }
    case 'done': return { status: 'completed', state: 'harvested', is_priority: false, metadata: next }
  }
}

/** Ideas and finished projects never get a next move written for them. Pure. */
export function mayHaveMove(metadata: unknown): boolean {
  const s = readStage(metadata)
  return s !== 'idea' && s !== 'done'
}

export function parseStage(v: unknown): Stage | null {
  return readStage({ stage: v })
}

type Res = { status: number; body: Record<string, unknown> }

export async function setProjectStage(
  supabase: SupabaseClient,
  userId: string,
  body: { project_id?: unknown; stage?: unknown; up_next?: unknown },
): Promise<Res> {
  const projectId = typeof body.project_id === 'string' ? body.project_id : null
  const stage = parseStage(body.stage)
  if (!projectId || !stage) return { status: 400, body: { error: 'project_id and stage (idea, build, active or done) required' } }

  const { data: current, error: readErr } = await supabase
    .from('projects').select('id, status, metadata').eq('id', projectId).eq('user_id', userId).maybeSingle()
  if (readErr) return { status: 500, body: { error: readErr.message } }
  if (!current) return { status: 404, body: { error: 'Project not found' } }

  // Making now never evicts anything. It only takes Today if Today is empty.
  let liveElsewhere = false
  if (stage === 'active') {
    const { data: others, error: othersErr } = await supabase
      .from('projects').select('id')
      .eq('user_id', userId).neq('id', projectId).or('is_priority.eq.true,state.eq.live').limit(1)
    if (othersErr) return { status: 500, body: { error: othersErr.message } }
    liveElsewhere = (others ?? []).length > 0
  }

  const update = stageRowUpdate(stage, current.metadata, liveElsewhere)
  // Up next / Later inside the build list. `up_next` is server-owned, so a
  // PATCH can't change it (the owner's "Later" kept bouncing back, Dec 2026).
  if (stage === 'build' && typeof body.up_next === 'boolean') {
    update.metadata = withUpNext(update.metadata, body.up_next)
  }
  update.metadata = stampFinished(update.metadata, current.status, update.status) ?? update.metadata
  let { data, error } = await supabase.from('projects').update(update)
    .eq('id', projectId).eq('user_id', userId).select().single()
  if (error && error.code === '42703' && 'up_next_position' in update) {
    // up_next_position not in this database yet (20260511_up_next.sql).
    const { up_next_position: _skip, ...rest } = update
    ;({ data, error } = await supabase.from('projects').update(rest)
      .eq('id', projectId).eq('user_id', userId).select().single())
  }
  if (error) return { status: 500, body: { error: error.message } }
  return { status: 200, body: { project: data } }
}
