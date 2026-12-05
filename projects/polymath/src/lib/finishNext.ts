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
 * Picks from the build list only: never an idea, never the live project,
 * never something you keep at (no finish line), never one that's waiting on
 * something. A big project with things to tick off offers its next unticked
 * row instead (one t-shirt of five, one bio of four): each row is a thing
 * finished on its own, and ticking the last one finishes the project.
 * "Not this one" rests a project for `SKIP_DAYS`.
 */

import type { Project } from '../types'
import { projectStage, isUpNext, waitingLine } from './projectStage'
import { projectShape, readParts } from './projectShape'
import { blockedReason } from './season'

export const SKIP_DAYS = 14
const DAY = 86_400_000

type Candidate = Pick<Project, 'id' | 'title' | 'status' | 'metadata'> &
  Partial<Pick<Project, 'state' | 'is_priority' | 'description' | 'created_at' | 'updated_at' | 'last_active'>>

/** Skipped project id → when it was skipped (ms). */
export type Skips = Record<string, number>

function meta(p: Candidate): Record<string, unknown> {
  return (p.metadata as Record<string, unknown> | null | undefined) ?? {}
}

/** Could this be finished in one go? */
export function isFinishable(p: Candidate, now = new Date()): boolean {
  if (p.status !== 'active' || p.state === 'live' || p.is_priority) return false
  if (projectStage(p) !== 'build') return false
  if (waitingLine(p) || blockedReason(p, now)) return false
  const shape = projectShape(p)
  if (shape === 'quick') return true
  if (shape === 'big') return readParts(p.metadata).some(x => !x.done)
  return false
}

export interface FinishTarget<T> {
  project: T
  /** The row to tick, for a big project; null for a one-off. */
  part: { id: string; label: string; last: boolean } | null
}

function targetFor<T extends Candidate>(p: T): FinishTarget<T> {
  const parts = readParts(p.metadata)
  const open = parts.filter(x => !x.done)
  if (projectShape(p) !== 'big' || !open.length) return { project: p, part: null }
  return { project: p, part: { id: open[0].id, label: open[0].label, last: open.length === 1 } }
}

function time(s: string | null | undefined): number {
  const t = s ? new Date(s).getTime() : NaN
  return Number.isNaN(t) ? 0 : t
}

/**
 * Higher first. Pinned "up next" leads; then a project that already has a
 * move or a finish line written (it's clear what done is); then whatever was
 * said or touched most recently, since that's where the wanting still is.
 */
export function finishScore(p: Candidate, now = new Date()): number {
  const m = meta(p)
  let score = 0
  if (isUpNext(p)) score += 100
  if (m.next_move && typeof (m.next_move as { text?: unknown }).text === 'string') score += 20
  if (typeof m.end_goal === 'string' && m.end_goal.trim()) score += 15
  // Rows already ticked: it's under way, and the next one is a known size.
  if (readParts(p.metadata).some(x => x.done)) score += 15
  const touched = Math.max(time(p.last_active), time(p.created_at))
  const days = touched ? (now.getTime() - touched) / DAY : 365
  score += Math.max(0, 30 - days) // up to 30 for something from this month
  return score
}

/** The one to finish next, or null. Skips older than SKIP_DAYS lapse. */
export function pickFinishNext<T extends Candidate>(projects: T[], skips: Skips = {}, now = new Date()): FinishTarget<T> | null {
  const fresh = (id: string) => {
    const at = skips[id]
    return !at || now.getTime() - at > SKIP_DAYS * DAY
  }
  const pool = projects.filter(p => isFinishable(p, now) && fresh(p.id))
  if (!pool.length) return null
  const best = pool
    .map(p => ({ p, s: finishScore(p, now) }))
    .sort((a, b) => b.s - a.s || a.p.title.localeCompare(b.p.title))[0].p
  return targetFor(best)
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
