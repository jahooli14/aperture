import { describe, it, expect } from 'vitest'
import { situationFor, repeatsStaleMove } from './move-situation'
import { parseMove, buildEvidence, type MoveInput } from './next-move'

const base = { title: 'Petrol stations', description: null, endGoal: null, stage: 'going', daysAway: 1, note: null, did: [], lastMove: null, log: [], pastNotes: [], heading: [], captures: [], feedback: [], said: null, answering: null } as MoveInput

describe('situationFor', () => {
  it('with no note, never claims they just stopped a session', () => {
    expect(situationFor(base)).not.toMatch(/just stopped/)
    expect(situationFor({ ...base, note: 'stopped at No 4' })).toMatch(/just stopped/)
  })
  it('a project that makes pieces is told to make the next one', () => {
    expect(situationFor({ ...base, made: 'Made 3 pieces, the latest on 2026-12-06: No 4.' })).toMatch(/makes the next piece/)
  })
  it('keeps the other openings', () => {
    expect(situationFor({ ...base, stage: 'returning', daysAway: 56 })).toMatch(/8 weeks/)
    expect(situationFor({ ...base, stage: 'new' })).toBe('Nothing has been made yet.')
    expect(situationFor({ ...base, aim: 'finish' })).toMatch(/finished/)
  })
})

describe('repeatsStaleMove', () => {
  const stale = 'Look at the first two petrol station photos together and write one sentence on what they need. Done when one sentence is written down.'
  it('catches the live copy, reworded a little', () => {
    expect(repeatsStaleMove('Look at the first two petrol station photos and write one sentence on what they need.', stale)).toBe(true)
  })
  it('lets a real new move through', () => {
    expect(repeatsStaleMove('Take photo No 5 of a scenic petrol station.', stale)).toBe(false)
    expect(repeatsStaleMove('anything', null)).toBe(false)
  })
  it('the gate refuses the copy', () => {
    const input = { ...base, staleMove: stale }
    const out = parseMove({ kind: 'move', move: 'Look at the first two petrol station photos and write one sentence on what they need', done_when: 'one sentence is written' }, input, buildEvidence(input), 'start')
    expect(out.move).toBeNull()
    expect(out.rejected).toMatch(/stale/)
  })
})
