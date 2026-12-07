import { describe, it, expect } from 'vitest'
import { pickFinishNext, isFinishable, finishLine, wantsFinishMove, SKIP_DAYS, PICK_DAYS, withPick, withoutPick, isFreshPick } from './finishNext'

const NOW = new Date('2026-12-05T12:00:00Z')
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString()

let n = 0
function proj(over: Record<string, unknown> = {}, metadata: Record<string, unknown> = {}) {
  n += 1
  return {
    id: `p${n}`, title: `Project ${n}`, status: 'active' as const, state: 'mull' as const,
    is_priority: false, description: '', created_at: daysAgo(200), last_active: daysAgo(200),
    metadata: { stage: 'build', ...metadata },
    ...over,
  }
}

describe('isFinishable', () => {
  it('takes a one-off on the build list', () => {
    expect(isFinishable(proj({ title: 'Painting for Mike' }), NOW)).toBe(true)
  })
  it('never the live project, an idea or a finished one', () => {
    expect(isFinishable(proj({ state: 'live' }), NOW)).toBe(false)
    expect(isFinishable(proj({ status: 'dormant' }, { stage: 'idea' }), NOW)).toBe(false)
    expect(isFinishable(proj({ status: 'completed' }), NOW)).toBe(false)
    expect(isFinishable(proj({}, { shape: 'ongoing' }), NOW)).toBe(false)
  })
  it('never one waiting on something', () => {
    expect(isFinishable(proj({}, { waiting: 'the wood' }), NOW)).toBe(false)
  })
  it('a big project only while it has a row left to tick', () => {
    expect(isFinishable(proj({}, { shape: 'big' }), NOW)).toBe(false)
    expect(isFinishable(proj({}, { parts: [{ id: 'a', label: 'Shirt for Ollie', done: false }] }), NOW)).toBe(true)
    expect(isFinishable(proj({}, { shape: 'big', parts: [{ id: 'a', label: 'x', done: true }] }), NOW)).toBe(false)
  })
})

describe('pickFinishNext', () => {
  it('returns null when nothing fits', () => {
    expect(pickFinishNext([proj({ state: 'live' })], {}, NOW)).toBeNull()
  })

  it('pinned up next leads, then the freshest', () => {
    const old = proj({ title: 'Old' })
    const fresh = proj({ title: 'Fresh', created_at: daysAgo(3), last_active: daysAgo(3) })
    const pinned = proj({ title: 'Pinned' }, { up_next: true })
    expect(pickFinishNext([old, fresh], {}, NOW)?.project.title).toBe('Fresh')
    expect(pickFinishNext([old, fresh, pinned], {}, NOW)?.project.title).toBe('Pinned')
  })

  it('a written finish line beats a bare idea of the same age', () => {
    const bare = proj({ title: 'Bare' })
    const clear = proj({ title: 'Clear' }, { end_goal: 'A dry coaster, sent to Graham' })
    expect(pickFinishNext([bare, clear], {}, NOW)?.project.title).toBe('Clear')
  })

  it('"Not this one" rests a project, then it comes back', () => {
    const a = proj({ title: 'A', created_at: daysAgo(1), last_active: daysAgo(1) })
    const b = proj({ title: 'B' })
    expect(pickFinishNext([a, b], { [a.id]: NOW.getTime() }, NOW)?.project.title).toBe('B')
    const later = new Date(NOW.getTime() + (SKIP_DAYS + 1) * 86_400_000)
    expect(pickFinishNext([a, b], { [a.id]: NOW.getTime() }, later)?.project.title).toBe('A')
  })

  it('offers the next unticked row of a list project, and says when it is the last', () => {
    const shirts = proj({ title: 'Custom t-shirts' }, {
      parts: [
        { id: 'p1', label: 'Plane trails t-shirt for Ollie', done: true },
        { id: 'p2', label: 'Boat logo t-shirt for Paddy', done: false },
        { id: 'p3', label: 'Surfer t-shirt for Callum', done: false },
      ],
    })
    const t = pickFinishNext([shirts], {}, NOW)
    expect(t?.part).toEqual({ id: 'p2', label: 'Boat logo t-shirt for Paddy', last: false })
    const lastOne = proj({}, { parts: [{ id: 'a', label: 'A', done: true }, { id: 'b', label: 'B', done: false }] })
    expect(pickFinishNext([lastOne], {}, NOW)?.part?.last).toBe(true)
  })

  it('a one-off has no row', () => {
    expect(pickFinishNext([proj()], {}, NOW)?.part).toBeNull()
  })

  it('what they put in Making now beats a pinned build-list one-off', () => {
    const pinned = proj({ title: 'Painting for Mike', created_at: daysAgo(5), last_active: daysAgo(5) }, { up_next: true })
    const mixes = proj({ title: 'Stripes', state: 'on-deck' }, {
      stage: 'active', shape: 'ongoing', cycle: 'mix', next_move: { text: 'Practice the first transition from your mix 8 outline.', kind: 'move', written_at: daysAgo(1) },
    })
    const t = pickFinishNext([pinned, mixes], {}, NOW)
    expect(t?.project.title).toBe('Stripes')
    expect(t?.keepAt).toBe(true)
    expect(t?.part).toBeNull()
  })

  it('ongoing projects require a repeating cycle and a written move, never open-ended or a fork', () => {
    expect(isFinishable(proj({}, { shape: 'ongoing' }), NOW)).toBe(false)
    expect(isFinishable(proj({ title: 'Aperture' }, { shape: 'ongoing', next_move: { text: 'Polish the dashboard.', kind: 'move' } }), NOW)).toBe(false)
    expect(isFinishable(proj({}, { shape: 'ongoing', cycle: 'mix', next_move: { text: 'Pole or wires?', kind: 'fork' } }), NOW)).toBe(false)
    expect(isFinishable(proj({}, { shape: 'ongoing', cycle: 'mix', next_move: { text: 'Record mix 8.', kind: 'move' } }), NOW)).toBe(true)
  })

  it('the one they picked on the card leads Making now, until the pick lapses', () => {
    const mixes = proj({ title: 'Stripes', state: 'on-deck' }, {
      stage: 'active', shape: 'ongoing', cycle: 'mix', next_move: { text: 'Record mix 8.', kind: 'move', written_at: daysAgo(1) },
    })
    const mike = proj({ title: 'Painting for Mike' }, withPick({}, new Date(NOW.getTime() - 2 * 86_400_000)))
    expect(pickFinishNext([mixes, mike], {}, NOW)?.project.title).toBe('Painting for Mike')
    const later = new Date(NOW.getTime() + (PICK_DAYS + 1) * 86_400_000)
    expect(pickFinishNext([mixes, mike], {}, later)?.project.title).toBe('Stripes')
    expect(pickFinishNext([mixes, mike], { [mike.id]: NOW.getTime() }, NOW)?.project.title).toBe('Stripes')
  })

  it('withPick / withoutPick keep the rest of the metadata', () => {
    const m = withPick({ stage: 'build', end_goal: 'x' }, NOW)
    expect(isFreshPick({ metadata: m }, NOW)).toBe(true)
    expect(withoutPick(m)).toEqual({ stage: 'build', end_goal: 'x' })
    expect(isFreshPick({ metadata: { finish_pick: 'nope' } }, NOW)).toBe(false)
  })

  it('the duck waits for the wood even when it is in Making now', () => {
    expect(isFinishable(proj({}, { stage: 'active', waiting: 'the wood', next_move: { text: 'Cut the pieces.', kind: 'move' } }), NOW)).toBe(false)
  })
})

describe('finishLine', () => {
  it('their finish line first, then their description, never invented', () => {
    expect(finishLine(proj({ description: 'Deep red' }, { end_goal: 'On Mike’s wall' }))).toBe('On Mike’s wall')
    expect(finishLine(proj({ description: 'Deep red, orange, blue.' }))).toBe('Deep red, orange, blue.')
    expect(finishLine(proj())).toBeNull()
  })
})

describe('wantsFinishMove', () => {
  it('asks when there is no move, or only one the app wrote alone', () => {
    expect(wantsFinishMove(null)).toBe(true)
    expect(wantsFinishMove({ kind: 'move', from: 'start' })).toBe(true)
    expect(wantsFinishMove({ kind: 'move', from: 'fallback' })).toBe(true)
    expect(wantsFinishMove({ kind: 'fork', from: 'start' })).toBe(true)
  })
  it('keeps a move from their own words, or one already aimed at the finish', () => {
    expect(wantsFinishMove({ kind: 'move', from: 'closeout' })).toBe(false)
    expect(wantsFinishMove({ kind: 'move', from: 'reshape' })).toBe(false)
    expect(wantsFinishMove({ kind: 'move', from: 'user' })).toBe(false)
    expect(wantsFinishMove({ kind: 'move', from: 'finish' })).toBe(false)
  })
})
