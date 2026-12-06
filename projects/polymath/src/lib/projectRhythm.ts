/**
 * Honest friction / rhythm — how a project actually gets worked on.
 *
 *   dip_in    -- low friction: 20 minutes, a few pages, one small tweak.
 *   timebox   -- needs setup & a real 1h+ window: canvas, decks, tools out.
 *   slow_burn -- collects over time or waits on the world: never stalled.
 *
 * Stored explicitly as `metadata.rhythm`, or inferred gently from title,
 * description, tags, and `waitingLine`. Pure; tested.
 */

import type { Project } from '../types'
import { waitingLine } from './projectStage'

export type ProjectRhythm = 'dip_in' | 'timebox' | 'slow_burn'

export const RHYTHMS: { id: ProjectRhythm; label: string; short: string; hint: string }[] = [
  {
    id: 'dip_in',
    label: 'Dip in · 20m',
    short: 'Dip in · 20m',
    hint: 'Low friction — a few pages or one small tweak at a time',
  },
  {
    id: 'timebox',
    label: 'Needs setup · 1h+',
    short: '1h+ · setup',
    hint: 'Needs a real window — canvas, decks, or tools out',
  },
  {
    id: 'slow_burn',
    label: 'Slow burn',
    short: 'Slow burn',
    hint: 'Collects over time or waits on the world — never stalled',
  },
]

type RhythmInput = Pick<Project, 'title' | 'metadata'> & {
  description?: string | null
}

const SLOW_BURN_RE = /\b(petrol|holiday|collect|waiting|slow burn|location)\b/i
const TIMEBOX_RE = /\b(paint|painting|canvas|abstract|dj|mix|decks|wood|woodwork|carve|lathe|pottery|ceramics)\b/i

export function projectRhythm(project: RhythmInput): ProjectRhythm {
  const m = (project.metadata as Record<string, unknown> | null | undefined) ?? {}
  const explicit = m.rhythm
  if (explicit === 'dip_in' || explicit === 'timebox' || explicit === 'slow_burn') {
    return explicit
  }

  const titleAndDesc = `${project.title ?? ''} ${project.description ?? ''}`
  if (waitingLine(project) || SLOW_BURN_RE.test(titleAndDesc)) {
    return 'slow_burn'
  }

  const tags = Array.isArray(m.tags) ? m.tags.filter((t): t is string => typeof t === 'string').join(' ') : ''
  if (TIMEBOX_RE.test(`${titleAndDesc} ${tags}`)) {
    return 'timebox'
  }

  return 'dip_in'
}

export function rhythmMeta(rhythm: ProjectRhythm) {
  return RHYTHMS.find(r => r.id === rhythm) ?? RHYTHMS[0]
}
