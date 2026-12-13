import { describe, it, expect } from 'vitest'
import { pickWeekendFinish, pickFirstThing, moveLine, MOVE_FRESH_DAYS } from './weekend-finish'
import type { NudgeProject } from './weekend-nudge'

const now = new Date('2026-12-12T10:30:00Z') // a Saturday
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString()
const move = (text: string, days = 3, extra: Record<string, unknown> = {}) => ({ text, kind: 'move', from: 'reshape', written_at: daysAgo(days), ...extra })
const p = (id: string, metadata: Record<string, unknown>, over: Partial<NudgeProject> = {}): NudgeProject => ({
  id, title: id, status: 'active', state: 'on-deck', is_priority: false, last_active: daysAgo(10), metadata, ...over,
})

describe('pickWeekendFinish', () => {
  it('puts Making now first, then up next, then the freshest move', () => {
    const list = [
      p('build', { stage: 'build', next_move: move('Paint it.', 1) }),
      p('pinned', { stage: 'build', up_next: true, next_move: move('Pour it.', 20) }),
      p('mix', { stage: 'active', next_move: move('Record mix 8 in one take. Done when the file is saved.', 30) }),
    ]
    expect(pickWeekendFinish(list, null, now)).toEqual({ project: list[2], move: 'Record mix 8 in one take.' })
    expect(pickWeekendFinish(list, 'mix', now)?.project.id).toBe('pinned')
    expect(pickWeekendFinish(list.slice(0, 1), null, now)?.project.id).toBe('build')
  })

  it('leads with the one they picked on the card, until the pick lapses', () => {
    const list = [
      p('mix', { stage: 'active', next_move: move('Record mix 8.', 1) }),
      p('mike', { stage: 'build', finish_pick: daysAgo(2), next_move: move('Paint Mike\'s piece in one sitting.', 2) }),
      p('stale', { stage: 'build', finish_pick: daysAgo(40), next_move: move('Pour it.', 1) }),
    ]
    expect(pickWeekendFinish(list, null, now)?.project.id).toBe('mike')
    expect(pickWeekendFinish(list, 'mike', now)?.project.id).toBe('mix')
  })

  it('never quotes a move the app wrote alone', () => {
    const list = [p('mix', { stage: 'active', next_move: move('Record mix 8.', 1, { from: 'start' }) })]
    expect(pickWeekendFinish(list, null, now)).toBeNull()
  })

  it('never names the live one, an idea, a finished one, a waiting one, a fork, or a stale move', () => {
    const list = [
      p('live', { stage: 'active', next_move: move('a') }, { state: 'live' }),
      p('idea', { stage: 'idea', next_move: move('a') }),
      p('done', { stage: 'build', next_move: move('a') }, { status: 'completed' }),
      p('duck', { stage: 'build', waiting: 'the wood', next_move: move('Cut the pieces.') }),
      p('fork', { stage: 'build', next_move: move('The pole, or the wires?', 1, { kind: 'fork' }) }),
      p('old', { stage: 'build', next_move: move('a', MOVE_FRESH_DAYS + 1) }),
      p('none', { stage: 'build' }),
    ]
    expect(pickWeekendFinish(list, null, now)).toBeNull()
  })
})

describe('moveLine', () => {
  it('drops the done-when tail and keeps a move without one', () => {
    expect(moveLine('Sand the top. Done when the top looks level.')).toBe('Sand the top.')
    expect(moveLine('Paint Mike’s piece in one sitting.')).toBe('Paint Mike’s piece in one sitting.')
  })
})

describe('pickFirstThing', () => {
  it('names a new first thing on Today, with their move', () => {
    const first = p('tickets', { next_move: move('Lay ten tickets on the table.', 2, { from: 'user' }) }, { state: 'live', created_at: daysAgo(5) })
    expect(pickWeekendFinish([first], null, now)).toBeNull()
    expect(pickFirstThing([first], null, now)).toEqual({ project: first, move: 'Lay ten tickets on the table.' })
  })
  it('never an old project, one with no move of theirs, or last week’s', () => {
    const old = p('old', { next_move: move('Do it.', 2, { from: 'user' }) }, { state: 'live', created_at: daysAgo(60) })
    const bare = p('bare', {}, { state: 'live', created_at: daysAgo(5) })
    const again = p('again', { next_move: move('Do it.', 2, { from: 'user' }) }, { state: 'live', created_at: daysAgo(5) })
    expect(pickFirstThing([old, bare], null, now)).toBeNull()
    expect(pickFirstThing([again], 'again', now)).toBeNull()
  })
})
