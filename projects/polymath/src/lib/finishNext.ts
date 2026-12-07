/**
 * Finish next — the one small thing on the home card's second slot that
 * could be done and called finished in a sitting or a weekend.
 *
 * Why (Dec 2026, autopilot): the live project (the novel) is months from
 * done, and nothing had been finished since September while nineteen
 * build-list projects sat untouched. The season's "small finishes"
 * did this job only once a season was set, and it never was. This picks
 * one without any setup. Pure; tested.
 *
 * Picks from "Making now" first (what they chose), then the build list.
 * Never an idea, never the live project, never one that's waiting on
 * something (the duck, until the wood comes). Something you keep at offers
 * its next step, logged with "Did it", never "Finished it". A big project
 * with things to tick off offers its next unticked row instead (one t-shirt of five, one bio of four): each row is a thing
 * finished on its own, and ticking the last one finishes the project.
 * "Not this one" rests a project for `SKIP_DAYS`, or picks another to
 * finish instead: the pick is kept on the project (`metadata.finish_pick`)
 * and leads for `PICK_DAYS`, here, in the nightly finish moves and in the
 * Saturday push (api/_lib/finish-pick.ts).
 */

import type { Project } from '../types'
import { projectStage, isUpNext, waitingLine } from './projectStage'
import { projectShape, readParts } from './projectShape'
import { projectRhythm } from './projectRhythm'
import { blockedReason } from './season'

export const SKIP_DAYS = 14
/** Mirrors api/_lib/finish-pick.ts. */
export const PICK_DAYS = 21
const DAY = 86_400_000

type Candidate = Pick<Project, 'id' | 'title' | 'status' | 'metadata'> &
  Partial<Pick<Project, 'state' | 'is_priority' | 'description' | 'created_at' | 'updated_at' | 'last_active'>>

/** Skipped project id → when it was skipped (ms). */
export type Skips = Record<string, number>

function meta(p: Candidate): Record<string, unknown> {
  return (p.metadata as Record<string, unknown> | null | undefined) ?? {}
}

/** Picked on the card to finish, within the last `PICK_DAYS`? */
export function isFreshPick(p: Pick<Candidate, 'metadata'>, now = new Date()): boolean {
  const at = meta(p as Candidate).finish_pick
  if (typeof at !== 'string') return false
  const t = new Date(at).getTime()
  if (!Number.isFinite(t)) return false
  const age = now.getTime() - t
  return age >= -DAY && age <= PICK_DAYS * DAY
}

/** Metadata with this project picked to finish (now). */
export function withPick(metadata: unknown, now = new Date()): Record<string, unknown> {
  return { ...((metadata as Record<string, unknown> | null) ?? {}), finish_pick: now.toISOString() }
}

/** Metadata with any finish pick removed. */
export function withoutPick(metadata: unknown): Record<string, unknown> {
  const rest = { ...((metadata as Record<string, unknown> | null) ?? {}) }
  delete rest.finish_pick
  return rest
}

/** Could this be finished in one go? */
export function isFinishable(p: Candidate, now = new Date()): boolean {
  if (p.status !== 'active' || p.state === 'live' || p.is_priority) return false
  const stage = projectStage(p)
  if (stage !== 'build' && stage !== 'active') return false
  if (waitingLine(p) || blockedReason(p, now)) return false
  if (projectRhythm(p) === 'slow_burn') return false
  const shape = projectShape(p)
  if (shape === 'quick') return true
  if (shape === 'big') return readParts(p.metadata).some(x => !x.done)
  // Open-ended ongoing projects (like Aperture or Pupils) are never "Small finish".
  // Only repeating-cycle ongoing projects (like DJ mixes with metadata.cycle)
  // qualify, and only once a step is written.
  return Boolean(meta(p).cycle) && hasMove(p)
}

function hasMove(p: Candidate): boolean {
  const m = meta(p).next_move as { text?: unknown; kind?: unknown } | undefined
  return typeof m?.text === 'string' && m.text.trim().length > 0 && m.kind !== 'fork'
}

export interface FinishTarget<T> {
  project: T
  /** The row to tick, for a big project; null otherwise. */
  part: { id: string; label: string; last: boolean } | null
  /** Something you keep at: the card's button logs its next step as done
   *  ("Did it") and never finishes the project. */
  keepAt: boolean
}

function targetFor<T extends Candidate>(p: T): FinishTarget<T> {
  const shape = projectShape(p)
  const open = readParts(p.metadata).filter(x => !x.done)
  if (shape === 'ongoing') return { project: p, part: null, keepAt: true }
  if (shape !== 'big' || !open.length) return { project: p, part: null, keepAt: false }
  return { project: p, part: { id: open[0].id, label: open[0].label, last: open.length === 1 }, keepAt: false }
}

function time(s: string | null | undefined): number {
  const t = s ? new Date(s).getTime() : NaN
  return Number.isNaN(t) ? 0 : t
}

/**
 * Higher first. "Making now" leads, then pinned "up next"; then a project that already has a
 * move or a finish line written (it's clear what done is); then whatever was
 * said or touched most recently, since that's where the wanting still is.
 */
export function finishScore(p: Candidate, now = new Date()): number {
  const m = meta(p)
  let score = 0
  // They picked it on the card ("Pick one to finish instead"): it leads.
  if (isFreshPick(p, now)) score += 300
  if (isUpNext(p)) score += 100
  // They moved it to "Making now" themselves (owner, Dec 2026: "the next
  // thing is my 8th DJ mix"): their call beats anything worked out here.
  if (projectStage(p) === 'active') score += 120
  if (hasMove(p)) score += 20
  if (typeof m.end_goal === 'string' && m.end_goal.trim()) score += 15
  // Rows already ticked: it's under way, and the next one is a known size.
  if (readParts(p.metadata).some(x => x.done)) score += 15
  // A move rewritten lately counts as touched: it was asked for, or said to.
  const moveAt = (m.next_move as { written_at?: string } | undefined)?.written_at
  const touched = Math.max(time(p.last_active), time(p.created_at), time(moveAt))
  const days = touched ? (now.getTime() - touched) / DAY : 365
  score += Math.max(0, 30 - days) // up to 30 for something from this month
  return score
}

/** Ranked finishable candidates (highest score first). Skips older than SKIP_DAYS lapse. */
export function pickFinishCandidates<T extends Candidate>(projects: T[], skips: Skips = {}, now = new Date(), limit = 6): FinishTarget<T>[] {
  const fresh = (id: string) => {
    const at = skips[id]
    return !at || now.getTime() - at > SKIP_DAYS * DAY
  }
  return projects
    .filter(p => isFinishable(p, now) && fresh(p.id))
    .map(p => ({ p, s: finishScore(p, now) }))
    .sort((a, b) => b.s - a.s || a.p.title.localeCompare(b.p.title))
    .slice(0, limit)
    .map(x => targetFor(x.p))
}

/** The one to finish next, or null. Skips older than SKIP_DAYS lapse. */
export function pickFinishNext<T extends Candidate>(projects: T[], skips: Skips = {}, now = new Date()): FinishTarget<T> | null {
  return pickFinishCandidates(projects, skips, now, 1)[0] ?? null
}

/** The line under the title before a move is written: their own finish
 *  line, else their own description. Never invented. */
export function finishLine(p: Candidate): string | null {
  const m = meta(p)
  const end = typeof m.end_goal === 'string' ? m.end_goal.trim() : ''
  if (end) return end
  const d = (p.description ?? '').trim()
  return d ? (d.length > 140 ? `${d.slice(0, 137).trimEnd()}…` : d) : null
}

const SKIP_KEY = 'polymath:finish-next-skips'

export function readSkips(): Skips {
  try {
    const raw = JSON.parse(localStorage.getItem(SKIP_KEY) || '{}')
    return raw && typeof raw === 'object' ? raw as Skips : {}
  } catch {
    return {}
  }
}

export function saveSkip(id: string, now = Date.now()): Skips {
  const next = { ...readSkips(), [id]: now }
  try { localStorage.setItem(SKIP_KEY, JSON.stringify(next)) } catch { /* private window: rests for this visit only */ }
  return next
}

/**
 * Should the card ask for a move that finishes it? Yes when there's none,
 * or the one there was written by the app with nothing from them (the
 * nightly 'start', a fallback, an unanswered fork). A move from their own
 * words, or one already aimed at the finish, stays.
 */
export function wantsFinishMove(move: { kind: string; from?: string } | null): boolean {
  if (!move) return true
  return move.kind === 'fork' || move.from === 'start' || move.from === 'fallback'
}
