/**
 * What "this project is dead" actually means in storage, in one place.
 *
 * There are two independent fields and only one obvious-looking guard.
 * `state: 'harvested'` is set by completion or by drift-decay silently
 * letting a stalled project go (drift-runner.ts). But burying a project
 * by hand ("send to graveyard", projects.ts) sets `status: 'abandoned'`
 * and leaves `state` at `'mull'` -- the two fields track different
 * events and neither implies the other.
 *
 * Six call sites across the codebase used to guard against a dead
 * project with `.neq('state', 'harvested')` alone: composite-generator's
 * stalled-project pool, fragments' best-project-match for a new memory,
 * retro-parser's title match, slot-seed's backfill, drift-runner's own
 * candidate pool, and the mull channel's project subjects and required
 * connectors. Every one of them let a project the user had explicitly
 * buried through, because none of them looked at `status`. A project
 * that's dead by either signal is dead everywhere this matters.
 */
export function isGraveyarded(project: { state?: string | null; status?: string | null }): boolean {
  return project.state === 'harvested' || project.status === 'abandoned'
}

/**
 * Finished, not dead. Completing a project sets `state = 'harvested'` (to
 * release every pointer that could still surface it as today's answer), so
 * `isGraveyarded` reads a finished project as buried. For the mull channel
 * that is wrong: what someone finished is the best evidence they have, and
 * its notes should stay quotable.
 */
export function isFinished(project: { status?: string | null }): boolean {
  return project.status === 'completed'
}

/**
 * Out of the mull corpus: buried, but not merely finished. A project the
 * owner has sorted into a stage (idea / build / active / done) is always in:
 * ideas are building blocks for the Venn, whatever an old drift-decay or a
 * stale status says about them.
 */
export function isOutOfCorpus(project: { state?: string | null; status?: string | null; metadata?: unknown }): boolean {
  if (readStage(project.metadata) !== null) return false
  return isGraveyarded(project) && !isFinished(project)
}

/**
 * The owner's own sort (Nov 2026): every project is an idea, on the build
 * list, active, or done. Ideas are building blocks that feed the Venn and are
 * never nagged; the build list waits quietly. Neither goes quiet in a way
 * that means "dead", so drift-decay must never harvest a project the owner
 * has sorted. Before this, decay had pushed half their ideas out of the
 * takes (harvested = out of the corpus). Pure.
 */
export type Stage = 'idea' | 'build' | 'active' | 'done'
export function readStage(metadata: unknown): Stage | null {
  const s = (metadata as { stage?: unknown } | null | undefined)?.stage
  return s === 'idea' || s === 'build' || s === 'active' || s === 'done' ? s : null
}
export function driftMayHarvest(project: { metadata?: unknown }): boolean {
  return readStage(project.metadata) === null
}
