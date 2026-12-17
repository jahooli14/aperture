import { describe, it, expect } from 'vitest'
import { lastUpdateAt, sameSitting, withoutSaved, restoreFailed } from './lastUpdate'

const mix8 = "I've done mix eight, first long mix I've done. Some of the transitions were a bit off, but you learn from those."
const clarify = "And just to be clear, the the art for each track is stuff I've already made, so it's not slowing me down making any of the tracks."

describe('lastUpdateAt', () => {
  const updates = [
    { text: 'Walk note — the landlord should leave earlier in the book', at: '2026-12-14T09:00:00Z' },
    { text: `Mix 8 art — ${clarify}`, at: '2026-12-10T08:09:39Z' },
    { text: mix8, at: '2026-12-10T08:08:46Z' },
  ]
  it('dates the Update by its own note, not by last_active', () => {
    // A walk note bumped last_active to 09:00:03 on the 14th.
    expect(lastUpdateAt(updates, clarify, '2026-12-14T09:00:03Z')).toBe('2026-12-10T08:09:39Z')
  })
  it('falls back when the note is not in the list', () => {
    expect(lastUpdateAt(updates, 'Something never filed here at all, about glue.', 'X')).toBe('X')
    expect(lastUpdateAt(updates, null, 'X')).toBe('X')
  })
})

describe('sameSitting', () => {
  it('finds what they said a minute before the last Update', () => {
    const updates = [{ text: clarify, at: '2026-12-10T08:09:39Z' }, { text: mix8, at: '2026-12-10T08:08:46Z' }, { text: 'Older thing from last week about records', at: '2026-12-03T08:00:00Z' }]
    expect(sameSitting(updates, '2026-12-10T08:09:39Z', clarify).map(u => u.text)).toEqual([mix8])
  })
  it('skips a resend of the same words (page 1_7, then 147)', () => {
    const a = "I've gone back to the start and am rewriting each line that comes across as AI, on page 3 out of 147 currently."
    const b = a.replace('147', '1_7')
    expect(sameSitting([{ text: a, at: '2026-12-12T08:10:10Z' }, { text: b, at: '2026-12-12T08:10:01Z' }], '2026-12-12T08:10:10Z', a)).toEqual([])
  })
  it('is empty with nothing close by', () => {
    expect(sameSitting([{ text: mix8, at: '2026-12-01T08:00:00Z' }], '2026-12-10T08:09:39Z', clarify)).toEqual([])
    expect(sameSitting([], null, clarify)).toEqual([])
  })
})

describe('withoutSaved', () => {
  it('empties a box whose words landed', () => {
    expect(withoutSaved(mix8, mix8)).toBe('')
  })
  it('drops only the landed paragraph and keeps what they typed since', () => {
    expect(withoutSaved(`${mix8}\n\nNext I'll do mix nine.`, mix8)).toBe("Next I'll do mix nine.")
  })
  it('leaves new words alone', () => {
    expect(withoutSaved("Next I'll do mix nine.", mix8)).toBe("Next I'll do mix nine.")
    expect(withoutSaved('Mix', mix8)).toBe('Mix')
  })
})

describe('restoreFailed', () => {
  it('puts the failed words back above anything typed since', () => {
    expect(restoreFailed('', mix8)).toBe(mix8)
    expect(restoreFailed("Next I'll do mix nine.", mix8)).toBe(`${mix8}\n\nNext I'll do mix nine.`)
  })
  it('never doubles them', () => {
    expect(restoreFailed(mix8, mix8)).toBe(mix8)
  })
})
