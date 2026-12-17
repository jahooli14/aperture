/**
 * Where a made thing started: the first words they said that led to it.
 * Pure + tested.
 *
 * Why (13 Dec 2026, owner): the look-back should inspire, not make anyone
 * boastful. A painting on its own is a thing you made; a painting beside
 * the stray note it grew from shows how making happens, and that the next
 * stray thought might become something too. So the Made tab and Your year
 * show where each thing started. No counts, no ranking.
 *
 * The start is the earliest of: a note filed under the project (their own,
 * never an answer to the app), or the project's description when it is
 * their words (an app-suggested project's description is the app's prose).
 */

import { noteDate, noteProjectId } from './notesList'
import { APP_AUTHORED_TAGS } from './internalTags'
import type { Memory } from '../types'

export interface Start { quote: string; at: string }

type NoteLike = Pick<Memory, 'body' | 'created_at' | 'audiopen_created_at' | 'source_reference' | 'triage' | 'tags'>
interface ProjectLike { id: string; description?: string | null; created_at?: string | null; metadata?: unknown }

const MAX_QUOTE = 140

/** The first sentence, cut on a word under MAX_QUOTE. Pure. */
export function firstWords(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim()
  const end = t.search(/[.!?](\s|$)/)
  const sentence = end > 0 ? t.slice(0, end + 1) : t
  if (sentence.length <= MAX_QUOTE) return sentence
  const cut = sentence.slice(0, MAX_QUOTE)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : MAX_QUOTE).replace(/[,;:\s]+$/, '')}…`
}

function appSuggested(p: ProjectLike): boolean {
  const md = p.metadata as Record<string, unknown> | null | undefined
  return !!(md && (md.from_idea || md.from_suggestion || md.shaped_from_intersection))
}

/**
 * `firstMade` (YYYY-MM-DD, the first piece's day): words dated after the
 * first piece aren't where it started. Abstract Art's paintings go back to
 * 2019 and its description was typed in November 2026, so the tab read
 * "Started as “Ongoing visual archive…” · 29 November" above seven years of
 * work. Then there's no start, and the first piece speaks for itself.
 */
export function whereItStarted(project: ProjectLike, notes: NoteLike[], firstMade?: string | null): Start | null {
  const options: { text: string; at: number; iso: string }[] = []
  for (const n of notes) {
    if (noteProjectId(n) !== project.id) continue
    if ((n.tags ?? []).some(t => APP_AUTHORED_TAGS.includes(t))) continue
    const body = (n.body ?? '').trim()
    const d = noteDate(n)
    if (body.length < 12 || Number.isNaN(d.getTime())) continue
    options.push({ text: body, at: d.getTime(), iso: d.toISOString() })
  }
  const desc = (project.description ?? '').trim()
  const made = project.created_at ? Date.parse(project.created_at) : NaN
  if (desc.length >= 12 && !appSuggested(project) && Number.isFinite(made)) {
    options.push({ text: desc, at: made, iso: new Date(made).toISOString() })
  }
  if (!options.length) return null
  const first = options.sort((a, b) => a.at - b.at)[0]
  // A day's grace: a note said the evening the first piece was made counts.
  const made1 = firstMade ? Date.parse(`${firstMade}T00:00:00Z`) : NaN
  if (Number.isFinite(made1) && first.at > made1 + 86_400_000 * 2) return null
  return { quote: firstWords(first.text), at: first.iso }
}

/** "March 2026", or "3 March" this year. Pure. */
export function startedWhen(iso: string, now = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.getUTCFullYear() === now.getUTCFullYear()
    ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })
    : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}
