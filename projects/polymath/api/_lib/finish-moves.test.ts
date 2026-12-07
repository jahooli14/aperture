import { describe, it, expect } from 'vitest'
import { pickFinishMoveTargets, isQuickJob, wantsFinishMove, type FinishRow } from './finish-moves'

const now = new Date('2026-12-06T12:00:00Z')
const row = (id: string, metadata: Record<string, unknown> = {}, extra: Partial<FinishRow> = {}): FinishRow => ({
  id, title: id, status: 'active', state: 'mull', metadata: { stage: 'build', ...metadata },
  last_active: '2026-06-01T00:00:00Z', ...extra,
})

describe('pickFinishMoveTargets', () => {
  it('takes quick build-list jobs, Making now and up next first', () => {
    const picked = pickFinishMoveTargets([
      row('old'),
      row('pinned', { up_next: true }),
      row('making', { stage: 'active' }),
      row('fresh', {}, { last_active: '2026-12-01T00:00:00Z' }),
    ], now)
    expect(picked.map(p => p.id)).toEqual(['making', 'pinned', 'fresh'])
  })

  it('writes the one they picked on the card first', () => {
    const picked = pickFinishMoveTargets([
      row('making', { stage: 'active' }),
      row('pinned', { up_next: true }),
      row('fresh', {}, { last_active: '2026-12-01T00:00:00Z' }),
      row('mike', { finish_pick: '2026-12-05T20:00:00Z' }),
    ], now)
    expect(picked[0].id).toBe('mike')
  })

  it('skips the live one, ideas, waiting, kept-at and big projects', () => {
    const picked = pickFinishMoveTargets([
      row('live', {}, { state: 'live' }),
      row('idea', { stage: 'idea' }),
      row('duck', { waiting: 'the wood' }),
      row('season-wait', { season: { role: 'also', waiting: 'wood' } }),
      row('mix', { cycle: { unit: 'mix' } }),
      row('book', {}, { title: 'Write a novel' }),
      row('parts', { parts: [{ id: 'a', label: 'A', done: false }] }),
      row('ok'),
    ], now)
    expect(picked.map(p => p.id)).toEqual(['ok'])
  })

  it('leaves a move from their words or one already aimed at the finish', () => {
    const picked = pickFinishMoveTargets([
      row('theirs', { up_next: true, next_move: { kind: 'move', from: 'reshape', text: 'x' } }),
      row('finish', { up_next: true, next_move: { kind: 'move', from: 'finish', text: 'x' } }),
      row('nightly', { next_move: { kind: 'move', from: 'start', text: 'x' } }),
    ], now)
    // The top two are already right; only the app-written one gets a finish move.
    expect(picked.map(p => p.id)).toEqual(['nightly'])
  })

  it('never writes past the limit', () => {
    const many = Array.from({ length: 8 }, (_, i) => row(`p${i}`))
    expect(pickFinishMoveTargets(many, now)).toHaveLength(3)
  })
})

describe('isQuickJob / wantsFinishMove', () => {
  it('reads shape the way the app does', () => {
    expect(isQuickJob(row('a', { shape: 'quick' }, { title: 'An album' }))).toBe(true)
    expect(isQuickJob(row('a', { kind: 'one-off' }))).toBe(true)
    expect(isQuickJob(row('a', { themes: ['x'] }))).toBe(false)
  })
  it('wants a move only when there is none or the app wrote it alone', () => {
    expect(wantsFinishMove(null)).toBe(true)
    expect(wantsFinishMove({ kind: 'fork' })).toBe(true)
    expect(wantsFinishMove({ kind: 'move', from: 'fallback' })).toBe(true)
    expect(wantsFinishMove({ kind: 'move', from: 'say' })).toBe(false)
  })
})
