import { describe, it, expect } from 'vitest'
import { isMovesHour } from './nightly-moves'
import { needsNightlyMove, latestMade } from './next-move-store'
import { stageFor, buildEvidence, type MoveInput, type NextMove } from './next-move'

const now = new Date('2026-12-07T22:10:00Z')
const move = (from: NextMove['from'], written_at: string): NextMove => ({ text: 'x', kind: 'move', from, written_at })

describe('isMovesHour', () => {
  it('runs on the 22:00 UTC firing, even late, and not otherwise', () => {
    expect(isMovesHour(new Date('2026-12-07T22:00:00Z'))).toBe(true)
    expect(isMovesHour(new Date('2026-12-07T23:40:00Z'))).toBe(true)
    expect(isMovesHour(new Date('2026-12-07T20:30:00Z'))).toBe(false)
    expect(isMovesHour(new Date('2026-12-08T00:05:00Z'))).toBe(false)
  })
})

describe('needsNightlyMove', () => {
  it('writes a missing or month-old move', () => {
    expect(needsNightlyMove(null, now, null)).toBe(true)
    expect(needsNightlyMove(move('user', '2026-11-01T00:00:00Z'), now, null)).toBe(true)
  })
  it('rewrites an app-written move once a piece is added after it', () => {
    expect(needsNightlyMove(move('start', '2026-12-01T00:00:00Z'), now, '2026-12-06T22:16:56Z')).toBe(true)
    expect(needsNightlyMove(move('fallback', '2026-12-01T00:00:00Z'), now, '2026-12-06T22:16:56Z')).toBe(true)
  })
  it('keeps a fresh move, and one from their own words', () => {
    expect(needsNightlyMove(move('start', '2026-12-07T00:00:00Z'), now, '2026-12-06T22:16:56Z')).toBe(false)
    expect(needsNightlyMove(move('closeout', '2026-12-01T00:00:00Z'), now, '2026-12-06T22:16:56Z')).toBe(false)
    expect(needsNightlyMove(move('start', '2026-12-01T00:00:00Z'), now, null)).toBe(false)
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
