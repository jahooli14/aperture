/**
 * The Saturday push's "finish something" pick, for when no season is set.
 *
 * Why (Dec 2026, autopilot): the season's small finishes only work once a
 * season is set, and it never was, so the push could only ever say "this has
 * been waiting". Home's finish-next card (src/lib/finishNext.ts) picks one
 * thing to finish, but only when the app is opened. This puts the same kind
 * of pick on their phone on a Saturday, with the move that gets it done.
 *
 * Narrower than the card on purpose: it only names a project that already
 * has a move written (the push quotes it), so it never says "go do
 * something" with nothing to do. What they picked on the card first
 * (finish-pick.ts), then Making now (their own call), then
 * pinned up next, then the freshest move. Pure; tested.
 */

import { isGraveyarded, readStage } from './project-state.js'
import type { NudgeProject } from './weekend-nudge.js'
import { isFreshPick } from './finish-pick.js'

/** A move older than this was written for a different moment. */
export const MOVE_FRESH_DAYS = 60

interface Move { text?: unknown; kind?: unknown; from?: unknown; written_at?: unknown }

/** Only a move their own words started is ever quoted (8 Dec 2026, same
 *  list as src/lib/ownMove.ts): an app-written one is never shown. */
const OWN_MOVE_FROM = ['closeout', 'reshape', 'answer', 'user']

function moveOf(p: NudgeProject): { text: string; at: number } | null {
  const m = (p.metadata as { next_move?: Move } | null | undefined)?.next_move
  if (!m || typeof m.text !== 'string' || !m.text.trim() || m.kind === 'fork') return null
  if (!OWN_MOVE_FROM.includes(String(m.from ?? ''))) return null
  const at = typeof m.written_at === 'string' ? new Date(m.written_at).getTime() : NaN
  return { text: m.text.trim(), at: Number.isFinite(at) ? at : 0 }
}

/** "Sand the top. Done when the top looks level." → "Sand the top." */
export function moveLine(text: string): string {
  const cut = text.split(/\s*Done when\b/i)[0].trim()
  return cut || text.trim()
}

export function pickWeekendFinish(
  projects: NudgeProject[],
  lastPickedId: string | null,
  now = new Date(),
): { project: NudgeProject; move: string } | null {
  const found: { project: NudgeProject; move: string; rank: number; at: number }[] = []
  for (const p of projects) {
    if (p.status !== 'active' || isGraveyarded(p) || p.state === 'live' || p.is_priority || p.id === lastPickedId) continue
    const stage = readStage(p.metadata)
    if (stage !== 'active' && stage !== 'build') continue
    // Waiting on something (the duck, until the wood comes).
    const waiting = (p.metadata as { waiting?: unknown } | null)?.waiting
    if (typeof waiting === 'string' && waiting.trim()) continue
    const move = moveOf(p)
    if (!move || now.getTime() - move.at > MOVE_FRESH_DAYS * 86_400_000) continue
    const upNext = (p.metadata as { up_next?: unknown } | null)?.up_next === true
    found.push({ project: p, move: moveLine(move.text), rank: isFreshPick(p.metadata, now) ? 3 : stage === 'active' ? 2 : upNext ? 1 : 0, at: move.at })
  }
  found.sort((a, b) => b.rank - a.rank || b.at - a.at)
  return found[0] ? { project: found[0].project, move: found[0].move } : null
}

/** A first thing, under 30 days old, with a move of theirs: the one
 *  Saturday push someone new gets about it, even though it's on Today.
 *  Only when nothing else qualifies. Pure. */
export const FIRST_THING_DAYS = 30
export function pickFirstThing(
  projects: NudgeProject[],
  lastPickedId: string | null,
  now = new Date(),
): { project: NudgeProject; move: string } | null {
  for (const p of projects) {
    if (p.status !== 'active' || isGraveyarded(p) || p.id === lastPickedId) continue
    const made = p.created_at ? Date.parse(p.created_at) : NaN
    if (!Number.isFinite(made) || now.getTime() - made > FIRST_THING_DAYS * 86_400_000) continue
    const move = moveOf(p)
    if (!move) continue
    return { project: p, move: moveLine(move.text) }
  }
  return null
}

export function weekendFinishMessage(title: string, move: string): { title: string; body: string } {
  return { title, body: move }
}
