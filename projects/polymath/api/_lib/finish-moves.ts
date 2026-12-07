/**
 * Nightly finish moves: the few build-list projects most likely to be
 * offered on Home's "Finish next" card get a move that finishes them in a
 * sitting, written overnight.
 *
 * Why (Dec 2026, autopilot): the card asked for that move when it was
 * shown, so the owner waited up to 25s on a model call, and only 5 of 19
 * build-list projects had any move at all. The Saturday push
 * (weekend-finish.ts) only names a project with a move written, so with so
 * few written it could only ever offer the same one or two.
 *
 * Same rule as the card (`wantsFinishMove`): only replaces a move the app
 * wrote alone ('start', 'fallback', an unanswered fork). A move from their
 * own words, or one already aimed at the finish, stays. A finish move that
 * fails the gates is not saved.
 *
 * The pick is pure and tested; it mirrors src/lib/finishNext.ts narrowly
 * (a quick job only: something you keep at already gets its next step, and a
 * big project shows its next row, not a move).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { isGraveyarded, readStage } from './project-state.js'
import { readSeasonTag, isBlocked } from './season.js'
import { isFreshPick } from './finish-pick.js'

export const NIGHTLY_FINISH_LIMIT = 3
const DAY = 86_400_000
const BIG_WORK = /\b(book|novel|novella|album|ep|film|screenplay|game|app|website)\b/i

export interface FinishRow {
  id: string
  title: string
  description?: string | null
  status?: string | null
  state?: string | null
  is_priority?: boolean | null
  metadata?: unknown
  last_active?: string | null
  created_at?: string | null
}

function meta(p: FinishRow): Record<string, unknown> {
  return (p.metadata as Record<string, unknown> | null | undefined) ?? {}
}

function nonEmpty(v: unknown): boolean {
  return typeof v === 'string' && v.trim().length > 0
}

/** A one-off, worked out the same way the app does (projectShape.ts). */
export function isQuickJob(p: FinishRow): boolean {
  const m = meta(p)
  if (m.shape === 'quick') return true
  if (m.shape === 'big' || m.shape === 'ongoing') return false
  if (m.ongoing === true || m.cycle) return false
  if (Array.isArray(m.parts) && m.parts.length > 0) return false
  if (m.kind === 'ongoing') return false
  if (m.kind === 'one-off') return true
  if (Array.isArray(m.themes) && m.themes.length > 0) return false
  return !BIG_WORK.test(`${p.title} ${p.description ?? ''}`)
}

/** Same as the card: no move, or one the app wrote with nothing from them. */
export function wantsFinishMove(move: unknown): boolean {
  if (!move || typeof move !== 'object') return true
  const m = move as { kind?: unknown; from?: unknown }
  return m.kind === 'fork' || m.from === 'start' || m.from === 'fallback'
}

function time(s: unknown): number {
  const t = typeof s === 'string' ? new Date(s).getTime() : NaN
  return Number.isNaN(t) ? 0 : t
}

/** The card's own order: Making now, pinned up next, a finish line, freshest. */
function score(p: FinishRow, now: Date): number {
  const m = meta(p)
  let s = 0
  // They picked it on the card: their choice leads.
  if (isFreshPick(m, now)) s += 300
  if (m.up_next === true) s += 100
  if (readStage(p.metadata) === 'active') s += 120
  if (nonEmpty(m.end_goal)) s += 15
  const touched = Math.max(time(p.last_active), time(p.created_at))
  const days = touched ? (now.getTime() - touched) / DAY : 365
  return s + Math.max(0, 30 - days)
}

/** Up to `limit` projects that need a finish move written tonight. */
export function pickFinishMoveTargets(projects: FinishRow[], now = new Date(), limit = NIGHTLY_FINISH_LIMIT): FinishRow[] {
  return projects
    .filter(p => {
      if (p.status !== 'active' || isGraveyarded(p) || p.state === 'live' || p.is_priority) return false
      const stage = readStage(p.metadata)
      if (stage !== 'build' && stage !== 'active') return false
      const m = meta(p)
      if (nonEmpty(m.waiting) || isBlocked(readSeasonTag(p.metadata), now)) return false
      return isQuickJob(p)
    })
    .map(p => ({ p, s: score(p, now) }))
    .sort((a, b) => b.s - a.s || a.p.title.localeCompare(b.p.title))
    .slice(0, limit)
    .map(x => x.p)
    .filter(p => wantsFinishMove(meta(p).next_move))
}

export async function ensureFinishMoves(
  supabase: SupabaseClient,
  userId: string,
  now = new Date(),
): Promise<{ considered: number; written: number }> {
  const { data, error } = await supabase
    .from('projects')
    .select('id, title, description, status, state, is_priority, metadata, last_active, created_at')
    .eq('user_id', userId)
    .eq('status', 'active')
  if (error) {
    console.error('[finish-moves] project load failed:', error.message)
    return { considered: 0, written: 0 }
  }
  const targets = pickFinishMoveTargets((data ?? []) as FinishRow[], now)
  const { loadMoveContext, saveMove } = await import('./next-move-store.js')
  const { writeNextMove } = await import('./next-move.js')
  // In parallel: the daily cron has 60s for everything, and these are
  // separate projects (saveMove re-reads each one's metadata before writing).
  const results = await Promise.all(targets.map(async p => {
    const ctx = await loadMoveContext(supabase, userId, p.id)
    if (!ctx) return false
    ctx.input.aim = 'finish'
    const { move } = await writeNextMove(ctx.input, 'finish')
    // A fallback is a first step, not a finish: the card shows the finish line.
    if (move.from === 'fallback') return false
    await saveMove(supabase, userId, p.id, move)
    return true
  }))
  const written = results.filter(Boolean).length
  return { considered: targets.length, written }
}
