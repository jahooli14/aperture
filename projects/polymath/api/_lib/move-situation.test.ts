import { describe, it, expect } from 'vitest'
import { situationFor } from './move-situation'
import { latestMade } from './next-move-store'
import { stageFor, type MoveInput } from './next-move'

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

describe('stage and recency', () => {
  it('a Making now project is never sent back to look at it again', () => {
    expect(stageFor({ sessionsEver: 0, doneCount: 3, daysAway: 400 })).toBe('returning')
    expect(stageFor({ sessionsEver: 0, doneCount: 3, daysAway: 400, makingNow: true })).toBe('going')
  })
  it('a project with pieces is never "nothing made yet"', () => {
    expect(stageFor({ sessionsEver: 0, doneCount: 0, daysAway: 0, madeCount: 4 })).toBe('going')
  })
  it('latestMade takes made_on, else the day it was added', () => {
    expect(latestMade([{ made_on: '2026-03-23', created_at: '2026-11-29T20:53:16Z' }, { made_on: null, created_at: '2026-12-06T22:16:56Z' }])).toBe('2026-12-06')
    expect(latestMade([])).toBeNull()
  })
})
