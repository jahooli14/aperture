import { describe, it, expect } from 'vitest'
import { buildSaidMovePrompt, comesFromSaid, readSaidMove, repeatsPace, restatesMove } from './move-from-said.js'
import type { MoveInput } from './next-move.js'

const input = (said: string): MoveInput => ({
  title: 'Going Analogue', description: null as unknown as string, endGoal: null, stage: 'going', daysAway: 0,
  note: null, did: [], lastMove: null, log: [], pastNotes: [], heading: ['Plan chapter 3'], captures: [],
  feedback: [], said, answering: null, made: null,
})

describe('readSaidMove', () => {
  const said = "Wrote half of chapter two. The landlord scene drags, I'll cut it down tomorrow."
  it('keeps a step they named', () => {
    const m = readSaidMove({ kind: 'move', move: 'Cut down the landlord scene', done_when: 'the scene stops dragging' }, input(said))
    expect(m?.text).toBe('Cut down the landlord scene. Done when the scene stops dragging.')
    expect(m?.from).toBe('reshape')
  })
  it('gives nothing when they named nothing', () => {
    expect(readSaidMove({ kind: 'none', move: '', done_when: '' }, input("I've done mix eight, no rush on nine"))).toBeNull()
  })
  it('drops a move that shares no word with what they said', () => {
    expect(readSaidMove({ kind: 'move', move: 'Plan chapter 3', done_when: '' }, input(said))).toBeNull()
  })
  it('drops a done-when that only repeats the move', () => {
    const m = readSaidMove({ kind: 'move', move: 'Do chapter 2', done_when: 'chapter 2 is done' }, input('need to do chapter 2 next'))
    expect(m?.text).toBe('Do chapter 2.')
  })
  it('drops a done-when that is only their daily pace', () => {
    const pace = "I'm now on chapter five rewrite. I'm trying to do three pages a day."
    const m = readSaidMove({ kind: 'move', move: 'Rewrite chapter five', done_when: 'three pages are rewritten' }, input(pace))
    expect(m?.text).toBe('Rewrite chapter five.')
    const n = readSaidMove({ kind: 'move', move: 'Rewrite the next three pages of chapter five', done_when: '' }, input(pace))
    expect(n?.text).toBe('Rewrite the next three pages of chapter five.')
  })
  it('keeps a stopping point that is not their pace', () => {
    expect(repeatsPace('the scene fits on one page', 'cut the landlord scene')).toBe(false)
    expect(repeatsPace('three pages are rewritten', 'doing three pages a day')).toBe(true)
  })
  it('still applies the admin gate', () => {
    expect(readSaidMove({ kind: 'move', move: 'Research landlord scenes', done_when: '' }, input(said))).toBeNull()
  })
  it('needs something said', () => {
    expect(readSaidMove({ kind: 'move', move: 'Cut the landlord scene', done_when: '' }, { ...input(''), said: null })).toBeNull()
  })
})

describe('comesFromSaid / restatesMove', () => {
  it('matches on word stems', () => {
    expect(comesFromSaid('Find a petrol station in the hills.', 'want to find one in the hills for five')).toBe(true)
    expect(comesFromSaid('Practice the next transition.', 'no rush to do mix nine')).toBe(false)
  })
  it('sees a stopping point that adds something', () => {
    expect(restatesMove('a draft of chapter 2 is down', 'Do chapter 2')).toBe(false)
    expect(restatesMove('chapter two is finished', 'Do chapter two')).toBe(true)
  })
})

describe('buildSaidMovePrompt', () => {
  it('quotes what they said and what is already made, and allows none', () => {
    const p = buildSaidMovePrompt({ ...input('done mix eight'), made: 'Made 8 mixes' })
    expect(p).toContain('"done mix eight"')
    expect(p).toContain('Already made and finished: Made 8 mixes')
    expect(p).toContain('"none"')
    expect(p).not.toContain('Plan chapter 3')
  })
})

describe('comesFromSaid with numbers', () => {
  it('matches a short step by its number', () => {
    expect(comesFromSaid('Do mix 9.', 'do mix 9 next')).toBe(true)
  })
})
