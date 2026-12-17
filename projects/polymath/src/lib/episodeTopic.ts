/**
 * What an episode can be about, from their own world: projects first (what
 * they're making now, then the build list, then the rest), then their notes,
 * newest first. Pure, so it's tested.
 */

import type { Memory, Project } from '../types'
import { APP_AUTHORED_TAGS } from './internalTags'
import { isGraveyard } from '../utils/projectStatus'
import { projectStage } from './projectStage'

export interface TopicChoice {
  kind: 'project' | 'note'
  id: string
  title: string
  /** The note's words, for the episode's subject. */
  text: string
  when: string | null
}

const STAGE_ORDER: Record<string, number> = { active: 0, build: 1, idea: 2, done: 3 }
const day = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null

export function topicChoices(projects: Project[], notes: Memory[], query = '', now = Date.now()): TopicChoice[] {
  const q = query.trim().toLowerCase()
  const has = (...s: (string | null | undefined)[]) => !q || s.some(x => (x ?? '').toLowerCase().includes(q))

  const proj = projects
    .filter(p => !isGraveyard(p.status) && has(p.title, p.description))
    .map(p => ({ p, rank: STAGE_ORDER[projectStage(p)] ?? 4 }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, q ? 12 : 6)
    .map(({ p }): TopicChoice => ({ kind: 'project', id: p.id, title: p.title, text: p.description ?? '', when: null }))

  const note = notes
    .filter(n => !(n.tags ?? []).some(t => APP_AUTHORED_TAGS.includes(t)))
    .filter(n => (n.body ?? '').trim().length > 10 && has(n.title, n.body))
    .filter(n => !n.created_at || new Date(n.created_at).getTime() <= now)
    .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
    .slice(0, q ? 20 : 8)
    .map((n): TopicChoice => ({
      kind: 'note', id: n.id,
      title: n.title?.trim() || n.body.trim().slice(0, 60),
      text: n.body.trim(), when: day(n.created_at),
    }))

  return [...proj, ...note]
}

/** A note as the episode's subject, in their words, within the 300-char cap. */
export function noteTopicPrompt(text: string): string {
  const lead = 'About this note of mine: '
  const room = 300 - lead.length - 2
  const words = text.replace(/\s+/g, ' ').trim()
  const clipped = words.length <= room ? words : words.slice(0, room).replace(/\s+\S*$/, '') + '…'
  return `${lead}“${clipped}”`
}
