/**
 * What someone says about a project, read against its one next move.
 *
 * Shared by the move box's "say" and by Update (project-update.ts), so the
 * card and the reply can't disagree. If they've done the move it is logged as
 * done BEFORE the next move is written, so the writer sees it in the log and
 * moves on instead of repeating it.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { logMoveDone, readSaid } from './move-said.js'
import type { NextMove } from './next-move.js'
import { writeMoveFromSaid } from './move-from-said.js'
import { loadMoveContext, saveMove, clearMove, type MoveContext } from './next-move-store.js'

export const MAX_SAID_CHARS = 2000

/** Mirrors OWN_MOVE_FROM in src/lib/ownMove.ts: the moves they are shown. */
const SHOWN_FROM = new Set(['closeout', 'reshape', 'answer', 'user'])

/** Reads `said` against the move on the card. Mutates `ctx.input` so the
 *  writer sees what was said and what was done. */
export async function applySaidToMove(
  supabase: SupabaseClient, userId: string, projectId: string, ctx: MoveContext, said: string,
): Promise<{ loggedDone: string | null; projectDone: boolean }> {
  ctx.input.said = said.slice(0, MAX_SAID_CHARS)
  let loggedDone: string | null = null
  let projectDone = false
  if (ctx.current?.kind === 'move') {
    // A two-boolean read, not writing. Lite agreed with Flash on 6 of 6 hand-made
    // cases (done, not done, partly, whole project done) at a third of the
    // wait (0.6s vs 1.6s): the person is waiting on this, so the faster tier.
    const verdict = await readSaid(ctx.current.text, said, prompt => generateText(prompt, {
      model: MODELS.DEFAULT_CHAT, responseFormat: 'json', temperature: 0, maxTokens: 80, thinkingLevel: 'low',
    }))
    // Only a move they were shown goes in the done log; a hidden app-written
    // one was never theirs to do.
    if (verdict.moveDone && SHOWN_FROM.has(ctx.current.from)) {
      loggedDone = await logMoveDone(supabase, userId, projectId, ctx.current.text)
      if (loggedDone) ctx.input.did = [...ctx.input.did, loggedDone]
    }
    projectDone = verdict.projectDone
  }
  return { loggedDone, projectDone }
}

/** For Update: read what they said against the move (logged done if it
 *  was), then keep a next move only if they named one (move-from-said.ts).
 *  Named nothing → the old move is cleared and the card shows their words.
 *  A fork still waiting for an answer is left alone. */
export async function moveFromUpdate(
  supabase: SupabaseClient, userId: string, projectId: string, said: string,
): Promise<{ move: NextMove | null; logged: string | null; projectDone: boolean } | null> {
  const ctx = await loadMoveContext(supabase, userId, projectId)
  if (!ctx || ctx.current?.kind === 'fork') return null
  try {
    const { loggedDone, projectDone } = await applySaidToMove(supabase, userId, projectId, ctx, said)
    const move = await writeMoveFromSaid(ctx.input)
    if (move) await saveMove(supabase, userId, projectId, move)
    else if (ctx.current) await clearMove(supabase, userId, projectId)
    return { move, logged: loggedDone, projectDone }
  } catch (e) {
    console.warn('[project-update] could not move the move on:', e instanceof Error ? e.message : e)
    return null
  }
}
