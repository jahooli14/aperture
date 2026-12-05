/**
 * The owner's four stages (Nov 2026): every project is an idea, on the build
 * list, active, or done. Stored as `metadata.stage`; the server-side reader
 * is `readStage` in api/_lib/project-state.ts.
 *
 * - idea:   a building block. Never nagged, never decays, no next move.
 * - build:  something they mean to make. Quiet, ready to pick up.
 * - active: what they're making now. The full treatment.
 * - done:   finished. Stays in the Venn.
 *
 * Projects sorted before this existed (or made since without a stage) still
 * land somewhere, worked out from status and state. Pure.
 */

import type { Project, ProjectStatus } from '../types'

export type Stage = 'idea' | 'build' | 'active' | 'done'

export const STAGES: { id: Stage; label: string }[] = [
  { id: 'idea', label: 'Idea' },
  { id: 'build', label: 'Build list' },
  { id: 'active', label: 'Active' },
  { id: 'done', label: 'Done' },
]

type StageInput = Pick<Project, 'status'> & Partial<Pick<Project, 'state' | 'is_priority' | 'metadata'>>

export function storedStage(metadata: unknown): Stage | null {
  const s = (metadata as { stage?: unknown } | null | undefined)?.stage
  return s === 'idea' || s === 'build' || s === 'active' || s === 'done' ? s : null
}

/**
 * Finishing ("Finished it") and going live are also set by older routes that
 * don't touch `metadata.stage`, so those two win over what's stored: a
 * finished project is done and the live one is active. A stored "active"
 * stays active when another project is on Today: several things can be
 * Making now (Dec 2026); only one is on Today.
 */
export function projectStage(p: StageInput): Stage {
  if (p.status === 'completed') return 'done'
  if (p.state === 'live') return 'active'
  const stored = storedStage(p.metadata)
  if (p.status === 'active' && isOngoing(p) && stored !== 'idea' && stored !== 'build') return 'active'
  if (stored === 'active') return p.status === 'active' ? 'active' : 'build'
  if (stored) return stored
  if (p.status === 'abandoned' || p.status === 'graveyard' || p.status === 'archived' || p.state === 'harvested') return 'idea'
  return 'build'
}

/** What moving a project to a stage writes alongside `metadata.stage`. */
export function stageWrite(stage: Stage): { status: ProjectStatus; state: NonNullable<Project['state']> } {
  switch (stage) {
    case 'idea': return { status: 'dormant', state: 'mull' }
    case 'build': return { status: 'active', state: 'mull' }
    case 'active': return { status: 'active', state: 'live' }
    case 'done': return { status: 'completed', state: 'harvested' }
  }
}

/** A project filed straight as an idea: a name and their words, nothing planned. */
export function newIdeaInput(title: string, words: string) {
  return {
    title: title.trim(),
    description: words.trim(),
    status: stageWrite('idea').status,
    metadata: { stage: 'idea' as const, is_shaped: false },
  }
}

const meta = (p: Partial<Pick<Project, 'metadata'>>) => (p.metadata ?? {}) as Record<string, unknown>

export function isUpNext(p: Partial<Pick<Project, 'metadata'>>): boolean {
  return meta(p).up_next === true
}

export function isOngoing(p: Partial<Pick<Project, 'metadata'>>): boolean {
  const m = meta(p)
  return m.ongoing === true || m.shape === 'ongoing'
}

/** What a build-list project is waiting on, in their words, if anything. */
export function waitingLine(p: Partial<Pick<Project, 'metadata'>>): string | null {
  const m = meta(p)
  const own = typeof m.waiting === 'string' ? m.waiting.trim() : ''
  if (own) return own
  const season = m.season as { waiting?: unknown } | undefined
  const fromSeason = typeof season?.waiting === 'string' ? season.waiting.trim() : ''
  return fromSeason || null
}

/** A line of their own words for an idea card: what they said it is. */
export function ideaLine(p: Pick<Project, 'description'>): string | null {
  const d = (p.description ?? '').trim()
  return d || null
}

const time = (iso?: string | null) => (iso ? new Date(iso).getTime() || 0 : 0)

export interface StageGroups {
  active: Project[]
  build: Project[]
  idea: Project[]
  done: Project[]
}

/**
 * The projects page, in the owner's order. Active: the live one first.
 * Build list: up next first, then the rest, most recently touched first.
 * Ideas: newest first (a calm grid, nothing ranks them by quietness).
 * Done: most recently finished first.
 */
export function groupByStage(projects: Project[]): StageGroups {
  const out: StageGroups = { active: [], build: [], idea: [], done: [] }
  for (const p of projects) out[projectStage(p)].push(p)
  out.active.sort((a, b) => Number(b.state === 'live') - Number(a.state === 'live') || time(b.last_active) - time(a.last_active))
  out.build.sort((a, b) => {
    const aPinned = a.up_next_position != null || isUpNext(a)
    const bPinned = b.up_next_position != null || isUpNext(b)
    if (aPinned !== bPinned) return Number(bPinned) - Number(aPinned)
    if (aPinned && bPinned) {
      const posDiff = (a.up_next_position ?? 99) - (b.up_next_position ?? 99)
      if (posDiff !== 0) return posDiff
    }
    return time(b.last_active) - time(a.last_active)
  })
  out.idea.sort((a, b) => time(b.created_at) - time(a.created_at))
  out.done.sort((a, b) => time(b.updated_at || b.created_at) - time(a.updated_at || a.created_at))
  return out
}

/** Ideas, ongoing projects, and the build list are never nagged: no "quiet", no day counts. */
export function mayNag(p: StageInput & Partial<Pick<Project, 'metadata'>>): boolean {
  if (isOngoing(p)) return false
  const s = projectStage(p)
  return s !== 'idea' && s !== 'build'
}

/** A build-list or ongoing card's quiet line: what it waits on, ongoing, or where it sits. */
export function buildListMeta(p: Partial<Pick<Project, 'metadata'>>): string {
  const waiting = waitingLine(p)
  if (waiting) return `waiting on ${waiting}`
  if (isOngoing(p)) return 'ongoing'
  return isUpNext(p) ? 'up next' : 'on the build list'
}

interface NoteLike {
  image_urls?: string[] | null
  source_reference?: unknown
  triage?: { project_id?: string | null } | null
  created_at?: string
}

/** The project a note is filed under: said on its page first, then triage. */
export function noteProjectId(note: NoteLike): string | null {
  const ref = note.source_reference
  if (typeof ref === 'string') {
    const m = /^project:(.+)$/.exec(ref.trim())
    if (m) return m[1]
  } else if (ref && typeof ref === 'object') {
    const r = ref as { type?: unknown; id?: unknown }
    if (r.type === 'project' && typeof r.id === 'string') return r.id
  }
  return note.triage?.project_id ?? null
}

/** project id -> the newest image on a note filed under it. */
export function thumbnailsByProject(notes: NoteLike[]): Map<string, string> {
  const out = new Map<string, string>()
  const newest = [...notes].sort((a, b) => time(b.created_at) - time(a.created_at))
  for (const n of newest) {
    const img = n.image_urls?.find(u => typeof u === 'string' && u.length > 0)
    if (!img) continue
    const id = noteProjectId(n)
    if (id && !out.has(id)) out.set(id, img)
  }
  return out
}
