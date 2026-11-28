/**
 * This week's spotlight: one idea (metadata.stage = 'idea') put in the light
 * for a week, as a building block. Pure, no IO. The home card shows it and
 * the daily draft leans one candidate on it.
 *
 * Never a nudge: an idea is never "something you haven't touched". The pick
 * is arithmetic on the week number, so nothing is stored and every reader
 * (the card, the bake) agrees on it.
 */

export interface SpotlightCandidate {
  id: string
  title: string
  description?: string | null
  status?: string | null
  state?: string | null
  created_at?: string | null
  metadata?: unknown
}

const WEEK_MS = 7 * 86_400_000
/** Monday 5 January 1970, so weeks turn over on a Monday. */
const MONDAY_ZERO = Date.UTC(1970, 0, 5)

/** Weeks since a Monday, counted straight through year ends (an ISO week
 *  number resets from 52 to 1, which could repeat a pick). */
export function weekIndex(now: Date): number {
  return Math.floor((now.getTime() - MONDAY_ZERO) / WEEK_MS)
}

export function stageOf(p: { metadata?: unknown }): string | null {
  const s = (p.metadata as { stage?: unknown } | null | undefined)?.stage
  return typeof s === 'string' ? s : null
}

/**
 * Who can be in the light: ideas first; with none tagged, dormant projects;
 * with none of those, abandoned ones. Never the live one, never one being
 * built or finished.
 */
export function spotlightPool<T extends SpotlightCandidate>(projects: T[]): T[] {
  const ok = (p: T) => p.state !== 'live' && p.status !== 'completed' && !!p.title?.trim()
  const ideas = projects.filter(p => ok(p) && stageOf(p) === 'idea')
  if (ideas.length) return ideas
  const unsorted = (p: T) => ok(p) && !stageOf(p)
  const dormant = projects.filter(p => unsorted(p) && p.status === 'dormant')
  if (dormant.length) return dormant
  return projects.filter(p => unsorted(p) && p.status === 'abandoned')
}

/**
 * The pick for a week. Ideas with material (notes filed under them, a
 * photo) are preferred when at least two have some. Stable order by when
 * each was made, then the week number walks it: consecutive weeks are
 * consecutive places, so with two or more to choose from the same one never
 * comes twice in a row.
 */
export function pickSpotlight<T extends SpotlightCandidate>(
  projects: T[], now: Date, material: Map<string, number> = new Map(),
): T | null {
  const pool = spotlightPool(projects)
  const rich = pool.filter(p => (material.get(p.id) ?? 0) > 0)
  const from = (rich.length >= 2 ? rich : pool)
    .slice()
    .sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')) || a.id.localeCompare(b.id))
  if (from.length === 0) return null
  return from[((weekIndex(now) % from.length) + from.length) % from.length]
}
