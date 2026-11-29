import { describe, it, expect } from 'vitest'
import { pickSpotlight, spotlightPool, weekIndex } from './spotlight.js'

const WEEK = 7 * 86_400_000
const idea = (id: string, created: string, extra: Record<string, unknown> = {}) =>
  ({ id, title: id, status: 'dormant', state: 'mull', created_at: created, metadata: { stage: 'idea' }, ...extra })

const IDEAS = [
  idea('memory-house', '2025-01-01'),
  idea('replaced-objects', '2025-02-01'),
  idea('stopped-recording', '2025-03-01'),
]

describe('weekIndex', () => {
  it('turns over on a Monday and runs straight through the new year', () => {
    const sun = new Date(Date.UTC(2026, 10, 29, 23))
    const mon = new Date(Date.UTC(2026, 10, 30, 1))
    expect(weekIndex(mon)).toBe(weekIndex(sun) + 1)
    const lastOfYear = new Date(Date.UTC(2026, 11, 31))
    expect(weekIndex(new Date(lastOfYear.getTime() + WEEK))).toBe(weekIndex(lastOfYear) + 1)
  })
})

describe('spotlightPool', () => {
  it('ideas first, never the live one or a finished one', () => {
    const pool = spotlightPool([
      ...IDEAS,
      { id: 'live', title: 'live', state: 'live', status: 'active', metadata: { stage: 'idea' } },
      { id: 'done', title: 'done', status: 'completed', metadata: { stage: 'idea' } },
      { id: 'build', title: 'build', status: 'active', metadata: { stage: 'build' } },
    ])
    expect(pool.map(p => p.id)).toEqual(IDEAS.map(p => p.id))
  })
  it('with no ideas tagged, dormant projects; then abandoned ones', () => {
    expect(spotlightPool([{ id: 'd', title: 'd', status: 'dormant' }, { id: 'a', title: 'a', status: 'abandoned' }]).map(p => p.id)).toEqual(['d'])
    expect(spotlightPool([{ id: 'a', title: 'a', status: 'abandoned' }, { id: 'x', title: 'x', status: 'active' }]).map(p => p.id)).toEqual(['a'])
  })
  it('a project sorted into build or done is never a fallback', () => {
    expect(spotlightPool([{ id: 'b', title: 'b', status: 'dormant', metadata: { stage: 'build' } }])).toEqual([])
  })
})

describe('pickSpotlight', () => {
  it('is the same all week', () => {
    const mon = new Date(Date.UTC(2026, 10, 30, 8))
    expect(pickSpotlight(IDEAS, mon)?.id).toBe(pickSpotlight(IDEAS, new Date(mon.getTime() + 5 * 86_400_000))?.id)
  })
  it('never the same one two weeks running, and every idea gets a turn', () => {
    const start = Date.UTC(2026, 0, 5)
    const picks = Array.from({ length: 12 }, (_, i) => pickSpotlight(IDEAS, new Date(start + i * WEEK))!.id)
    for (let i = 1; i < picks.length; i++) expect(picks[i]).not.toBe(picks[i - 1])
    expect(new Set(picks).size).toBe(3)
  })
  it('does not depend on the order the projects arrive in', () => {
    const now = new Date(Date.UTC(2026, 10, 30))
    expect(pickSpotlight([...IDEAS].reverse(), now)?.id).toBe(pickSpotlight(IDEAS, now)?.id)
  })
  it('prefers ideas with material once two have some', () => {
    const material = new Map([['memory-house', 3], ['stopped-recording', 1]])
    const start = Date.UTC(2026, 0, 5)
    const picks = new Set(Array.from({ length: 8 }, (_, i) => pickSpotlight(IDEAS, new Date(start + i * WEEK), material)!.id))
    expect(picks).toEqual(new Set(['memory-house', 'stopped-recording']))
  })
  it('one idea with material is not enough to narrow the pool', () => {
    const material = new Map([['memory-house', 3]])
    const start = Date.UTC(2026, 0, 5)
    const picks = new Set(Array.from({ length: 6 }, (_, i) => pickSpotlight(IDEAS, new Date(start + i * WEEK), material)!.id))
    expect(picks.size).toBe(3)
  })
  it('nothing to show is null', () => {
    expect(pickSpotlight([], new Date())).toBeNull()
  })
})
