/**
 * What a Making now card in Home's row says under its title. Pure.
 *
 * Only their own words (owner, 8 Dec 2026): the move an Update left, else
 * the last thing they said at an Update. With neither, the card asks once,
 * quietly, where they got to — one tap opens Update for that project, so
 * every project being made can carry their words, not just the one on Today.
 */

import { showsAsOwn } from './ownMove'
import { splitDoneWhen } from './moveText'
import type { Project } from '../types'

export type RowLine =
  | { kind: 'move'; text: string }
  | { kind: 'said'; text: string }
  | { kind: 'ask'; text: string }

export const ROW_ASK = 'Where did you get to?'

export function rowLine(p: Pick<Project, 'metadata' | 'last_closeout_text'>): RowLine {
  // Same rule as readStoredMove (useMoveStore), kept here so this stays pure.
  const m = (p.metadata as { next_move?: { text?: unknown; kind?: unknown; from?: string; written_at?: string } } | undefined)?.next_move
  const text = typeof m?.text === 'string' ? m.text.trim() : ''
  const said = p.last_closeout_text?.trim()
  if (text && m?.kind !== 'fork' && showsAsOwn({ text, from: m?.from, written_at: m?.written_at }, said)) return { kind: 'move', text: splitDoneWhen(text).move }
  if (said) return { kind: 'said', text: `“${said}”` }
  return { kind: 'ask', text: ROW_ASK }
}
