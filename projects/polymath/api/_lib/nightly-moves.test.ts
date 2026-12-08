import { describe, it, expect } from 'vitest'
import { needsNightlyMove, latestMade, replacingStale } from './next-move-store'
import { stageFor, buildEvidence, type MoveInput, type NextMove } from './next-move'

const now = new Date('2026-12-20T22:10:00Z')
const move = (from: NextMove['from'], written_at: string): NextMove => ({ text: 'x', kind: 'move', from, written_at })

describe('needsNightlyMove', () => {
  it('writes a missing or month-old move', () => {
    expect(needsNightlyMove(null, now, null)).toBe(true)
    expect(needsNightlyMove(move('user', '2026-11-20T00:00:00Z'), now, null)).toBe(true)
  })
  it('rewrites an app-written move once a piece is added after it', () => {
    expect(needsNightlyMove(move('start', '2026-12-10T00:00:00Z'), now, '2026-12-16T22:16:56Z')).toBe(true)
    expect(needsNightlyMove(move('fallback', '2026-12-10T00:00:00Z'), now, '2026-12-16T22:16:56Z')).toBe(true)
  })
  it('keeps a fresh move, and one from their own words', () => {
    expect(needsNightlyMove(move('start', '2026-12-17T00:00:00Z'), now, '2026-12-16T22:16:56Z')).toBe(false)
    expect(needsNightlyMove(move('closeout', '2026-12-01T00:00:00Z'), now, '2026-12-16T22:16:56Z')).toBe(false)
    expect(needsNightlyMove(move('start', '2026-12-10T00:00:00Z'), now, null)).toBe(false)
  })
  it('rewrites an app-written move from before the writer was fixed, once', () => {
    expect(needsNightlyMove(move('start', '2026-12-08T01:10:06Z'), now, null)).toBe(true)
    expect(needsNightlyMove(move('reshape', '2026-12-04T22:08:25Z'), now, null)).toBe(false)
  })
})

describe('what was made reaches the writer', () => {
  it('a project with pieces is never "nothing made yet"', () => {
    expect(stageFor({ sessionsEver: 0, doneCount: 0, daysAway: 0, madeCount: 4 })).toBe('going')
    expect(stageFor({ sessionsEver: 0, doneCount: 0, daysAway: 0 })).toBe('new')
  })
  it('latestMade takes made_on, else the day it was added', () => {
    expect(latestMade([{ made_on: '2026-03-23', created_at: '2026-11-29T20:53:16Z' }, { made_on: null, created_at: '2026-12-06T22:16:56Z' }])).toBe('2026-12-06')
    expect(latestMade([])).toBeNull()
  })
  it('the pieces are in the evidence', () => {
    const input = { title: 'Petrol stations', description: null, endGoal: null, stage: 'going', daysAway: 1, note: null, did: [], lastMove: null, log: [], pastNotes: [], heading: [], captures: [], feedback: [], said: null, answering: null, made: 'Made 4 pieces, the latest on 2026-12-06: 2026-12-06: No 4.' } as MoveInput
    expect(buildEvidence(input).map(e => e.text)).toContain(input.made)
  })
})

describe('replacing a stale move', () => {
  const input = { title: 'Petrol stations', description: null, endGoal: null, stage: 'going', daysAway: 1, note: null, did: [], lastMove: 'Look at the first two photos.', log: [], pastNotes: [], heading: [], captures: [], feedback: [], said: null, answering: null } as MoveInput
  it('an app-written move is not handed back as the last move', () => {
    const out = replacingStale(input, move('start', '2026-12-08T01:10:06Z'))
    expect(out.lastMove).toBeNull()
    expect(out.staleMove).toBe('x')
  })
  it('a move from their own words stays the last move', () => {
    expect(replacingStale(input, move('reshape', '2026-12-04T00:00:00Z'))).toBe(input)
    expect(replacingStale(input, null)).toBe(input)
  })
  it('a Making now project is never sent back to look at it again', () => {
    expect(stageFor({ sessionsEver: 0, doneCount: 3, daysAway: 400 })).toBe('returning')
    expect(stageFor({ sessionsEver: 0, doneCount: 3, daysAway: 400, makingNow: true })).toBe('going')
  })
})
