/**
 * The one line of the move prompt that says where they are. Pure.
 *
 * Kept apart from next-move.ts (at its size limit) because this is where
 * the nightly moves went wrong (Dec 2026). With no note, the "going" line
 * read "They just stopped a session" -- not true overnight -- and the model
 * leaned on the only move-shaped line in the evidence: the stale move it
 * was replacing. The petrol stations book, rewritten at 01:10 on 8 Dec
 * because two new photos had landed, came back as the same "look at the
 * first two photos" two times in three.
 */

import type { MoveInput } from './next-move.js'

export function situationFor(input: MoveInput): string {
  if (input.aim === 'finish') {
    return 'They want to call this finished on a free evening. Write the move that finishes it, from wherever the notes say it has got to.'
  }
  if (input.answering) {
    return `They were asked "${input.answering}" and answered (see "what they just said"). Write the first move from that answer.`
  }
  if (input.said) {
    return 'They looked at the move on screen and said what was off with it (see "what they just said"). Write a different move that answers that.'
  }
  if (input.stage === 'returning') {
    return `Nobody has worked on this for about ${Math.round(input.daysAway / 7)} weeks. The old plan is cold. The move meets the work again first: play, read, look at or run the last thing that exists, then say one sentence about what it needs.`
  }
  if (input.stage === 'new') return 'Nothing has been made yet.'
  if (input.note) return 'They just stopped a session. The next move comes out of where they stopped.'
  if (input.made) {
    return 'They make this one piece at a time (see "pieces already made"). Unless something fresher says otherwise, the move makes the next piece: do the making itself, not looking back at what exists.'
  }
  return 'They are working on this now, but left no note on where they stopped. Pick the next real bit of making from what is known.'
}
