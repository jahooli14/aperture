/**
 * Pure helpers for a project's space (ProjectSpace.tsx): which stage a
 * project is at, and how its notes, photos, links and made pieces are laid
 * out. Server side: api/_lib/project-space.ts.
 */

import type { ProjectOutput } from './projectOutputsOps'
import { sameWords } from './projectBrief'
import { sameSitting } from './lastUpdate'

/** A photo added from the project page with no words of its own (mirrors api/_lib/project-space-ops.ts). */
export const PHOTO_ONLY_BODY = '(photo)'

export interface SpaceLink { url: string; title?: string; domain: string }

export interface SpaceNote {
  id: string
  text: string
  at: string
  images: string[]
  links: SpaceLink[]
  voice: boolean
  /** Saved by Update. The newest one already shows as "where you are". */
  update?: true
}

export interface SpaceData {
  notes: SpaceNote[]
  made: ProjectOutput[]
  made_available: boolean
}

export type Stage = 'idea' | 'build' | 'active' | 'done'
const STAGES: readonly Stage[] = ['idea', 'build', 'active', 'done']

/**
 * metadata.stage when it's set; otherwise worked out from status, the same
 * way the four stages were first sorted (idea = parked, active = live).
 */
export function stageOf(project: { status?: string | null; is_priority?: boolean | null; state?: string | null; metadata?: object | null }): Stage {
  const raw = (project.metadata as { stage?: unknown } | null | undefined)?.stage
  if (typeof raw === 'string' && (STAGES as readonly string[]).includes(raw)) return raw as Stage
  if (project.status === 'completed') return 'done'
  if (project.is_priority || project.state === 'live') return 'active'
  if (project.status === 'dormant') return 'idea'
  return 'build'
}

/** Ideas and build-list items lead with the owner's own material; active and done keep it under the brief. */
export function materialLeads(stage: Stage): boolean {
  return stage === 'idea' || stage === 'build'
}

export type Photo =
  | { kind: 'note'; key: string; url: string; at: string; note: SpaceNote }
  | { kind: 'made'; key: string; url: string | null; at: string; item: ProjectOutput }

export type Entry =
  | { kind: 'note'; key: string; at: string; note: SpaceNote }
  | { kind: 'link'; key: string; at: string; link: SpaceLink; words: string; noteId: string }

/** Every photo on the project, note photos and made pieces together, newest first. */
export function photosOf(data: SpaceData): Photo[] {
  const fromNotes: Photo[] = data.notes.flatMap(note =>
    note.images.map((url, i) => ({ kind: 'note' as const, key: `${note.id}:${i}`, url, at: note.at, note })))
  const fromMade: Photo[] = data.made.map(item => ({
    kind: 'made' as const, key: `made:${item.id}`, url: item.url, item,
    // The day it was made, not the day it was added: a backfilled painting sits where it belongs.
    at: item.made_on.length === 10 ? `${item.made_on}T12:00:00.000Z` : item.made_on,
  }))
  return [...fromNotes, ...fromMade].sort((a, b) => b.at.localeCompare(a.at))
}

/**
 * Notes and links in one list, newest first. A note saved for a link is the
 * link's card (its words ride on it); a note with words and links shows the
 * words once and each link once. A photo with no words is only in the grid.
 */
export function entriesOf(data: SpaceData): Entry[] {
  const out: Entry[] = []
  for (const note of data.notes) {
    const linkNote = note.links.length === 1 && note.text.length <= 280
    if (note.text && !linkNote) out.push({ kind: 'note', key: note.id, at: note.at, note })
    note.links.forEach((link, i) => out.push({
      kind: 'link', key: `${note.id}:link:${i}`, at: note.at, link, words: linkNote ? note.text : '', noteId: note.id,
    }))
  }
  return out.sort((a, b) => b.at.localeCompare(a.at))
}

/** "12 Nov", or "12 Nov 2024" for another year. */
export function shortDate(iso: string, now = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const sameYear = d.getFullYear() === now.getFullYear()
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })
}

/**
 * The body to save when a note's words are edited on the project page. The
 * page shows the words with links taken out, so the links are put back on
 * their own lines; a photo with no words keeps the photo-only marker.
 */
export function editedBody(note: Pick<SpaceNote, 'images' | 'links'>, words: string): string {
  const text = words.trim()
  const links = note.links.map(l => l.url)
  const body = [text, ...links].filter(Boolean).join('\n')
  if (body) return body
  return note.images.length ? PHOTO_ONLY_BODY : ''
}

/** What's left after one photo is taken off a note: null when nothing would be. */
export function withoutPhoto(note: Pick<SpaceNote, 'text' | 'images' | 'links'>, url: string): { images: string[]; body: string } | null {
  const images = note.images.filter(u => u !== url)
  const body = editedBody({ images, links: note.links }, note.text)
  return body ? { images, body } : null
}

/**
 * The space without the newest Update's note, or any copy of it. On an
 * active project that Update already shows at the top as "where you are"
 * (ProjectBrief), in the words they said; the space showed it again,
 * reworded by processing. A save that went through twice (12 Dec: two
 * notes 9s apart) left a second copy, so near-identical Update notes from
 * around the same time go too, and so does what they said just before it in
 * the same sitting, which the brief shows above it.
 */
export function withoutLatestUpdate(data: SpaceData): SpaceData {
  const latest = data.notes.filter(n => n.update).sort((a, b) => b.at.localeCompare(a.at))[0]
  if (!latest) return data
  const near = (n: SpaceNote) => Math.abs(Date.parse(n.at) - Date.parse(latest.at)) < 60 * 60 * 1000
  // What they said in the same sitting shows above it in the brief too (sameSitting).
  const sitting = new Set(sameSitting(data.notes, latest.at, latest.text).map(n => n.at))
  return { ...data, notes: data.notes.filter(n => n !== latest && !sitting.has(n.at) && !(n.update && near(n) && sameWords(n.text, latest.text))) }
}
