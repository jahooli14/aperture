import { describe, expect, it } from 'vitest'
import { isFresh, pieceSaid } from './pieceMovesOn'

const now = new Date('2026-12-07T09:00:00Z')

describe('isFresh', () => {
  it('counts today, last week and no date as fresh', () => {
    expect(isFresh('2026-12-06', now)).toBe(true)
    expect(isFresh('2026-12-01', now)).toBe(true)
    expect(isFresh(null, now)).toBe(true)
  })
  it('treats old photos as a backfill', () => {
    expect(isFresh('2026-11-29', now)).toBe(false)
    expect(isFresh('2019-03-14', now)).toBe(false)
    expect(isFresh('not a date', now)).toBe(false)
  })
})

describe('pieceSaid', () => {
  it('names the piece and its note, never "on the shelf"', () => {
    const s = pieceSaid([{ title: 'No 3', note: 'Graham in Bosnia', kind: 'image', made_on: '2026-12-05' }], { now })
    expect(s).toBe('Finished No 3 (Graham in Bosnia) and saved a photo of it. That one is done; on to the next one.')
    expect(s).not.toMatch(/shelf/)
  })
  it("uses the card's name for an untitled piece, then the unit", () => {
    expect(pieceSaid([{ kind: 'link', made_on: '2026-12-07' }], { pieceName: 'mix 8', unit: 'mix', now }))
      .toBe('Finished mix 8 and saved the link. That one is done; on to the next one.')
    expect(pieceSaid([{ kind: 'audio' }], { unit: 'mix', now }))
      .toBe('Finished a mix and saved the recording. That one is done; on to the next one.')
    expect(pieceSaid([{ kind: 'image' }], { now })).toMatch(/^Finished a new piece and saved a photo of it\./)
  })
  it('says nothing for a backfill of old work', () => {
    expect(pieceSaid([{ made_on: '2019-03-14' }, { made_on: '2020-01-01' }], { now })).toBeNull()
    expect(pieceSaid([], { now })).toBeNull()
  })
  it('counts only the fresh ones in a batch', () => {
    const s = pieceSaid([
      { title: 'No 5', made_on: '2026-12-06' }, { title: 'No 6', made_on: '2026-12-07' }, { title: 'Old', made_on: '2018-01-01' },
    ], { now })
    expect(s).toBe('Finished 2 pieces (No 5, No 6) and saved them. Those are done; on to the next one.')
  })
  it('has no "next one" for a one-off', () => {
    expect(pieceSaid([{ title: 'The coaster', kind: 'image' }], { oneOff: true, now }))
      .toBe('Finished The coaster and saved a photo of it.')
  })
  it('leaves out a long note', () => {
    expect(pieceSaid([{ title: 'No 4', note: 'x'.repeat(200) }], { now })).toMatch(/^Finished No 4 and/)
  })
})
