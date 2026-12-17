import { describe, it, expect } from 'vitest'
import { isCorrectedResend, earlierInSitting, sittingWords, noteToEdit } from './update-sitting'

const page147 = "I've gone back to the start and am rewriting each line that comes across as AI, on page 3 out of 147 currently. There is more AI stuff towards the back so early progress will be quicker."
const page17 = page147.replace('147', '1_7')
const mix8 = "I've done mix eight, first long mix I've done. Some of the transitions were a bit off, but you learn from those. Yeah, I really enjoyed it."
const clarify = "And just to be clear, the the art for each track is stuff I've already made, so it's not slowing me down making any of the tracks."

describe('isCorrectedResend', () => {
  it('spots the same update with one number fixed (the book, 12 Dec)', () => {
    expect(isCorrectedResend(page17, page147)).toBe(true)
  })
  it('keeps two different updates apart', () => {
    expect(isCorrectedResend(mix8, clarify)).toBe(false)
    expect(isCorrectedResend('finished chapter 3', 'finished chapter 4')).toBe(false)
    expect(isCorrectedResend(null, page147)).toBe(false)
  })
})

describe('earlierInSitting', () => {
  it('reads an add-on with the update it adds to (the mix, 10 Dec)', () => {
    const notes = [{ text: mix8, at: '2026-12-10T08:08:46Z' }, { text: 'Picked records', at: '2026-12-01T08:00:00Z' }]
    expect(earlierInSitting(notes, '2026-12-10T08:09:39Z', clarify).map(n => n.text)).toEqual([mix8])
  })
  it('skips the note a resend corrects', () => {
    expect(earlierInSitting([{ text: page17, at: '2026-12-12T08:10:01Z' }], '2026-12-12T08:10:10Z', page147)).toEqual([])
  })
  it('chains notes a few minutes apart and stops at a gap', () => {
    const notes = [
      { text: 'b note', at: '2026-12-10T08:40:00Z' },
      { text: 'a note', at: '2026-12-10T08:15:00Z' },
      { text: 'old', at: '2026-12-09T08:00:00Z' },
    ]
    expect(earlierInSitting(notes, '2026-12-10T08:50:00Z', clarify).map(n => n.text)).toEqual(['a note', 'b note'])
  })
})

describe('sittingWords', () => {
  it('puts the sitting in order, newest last, and keeps the end when long', () => {
    expect(sittingWords([{ text: mix8, at: 'x' }], clarify)).toBe(`${mix8} ${clarify}`)
    expect(sittingWords([{ text: 'a'.repeat(50), at: 'x' }], 'end', 10)).toBe('aaaaaa end')
  })
})

describe('noteToEdit', () => {
  const notes = [{ id: 'new', orig_transcript: clarify }, { id: 'old', orig_transcript: mix8 }]
  it('fixes the note whose words were on screen, not one still saving', () => {
    expect(noteToEdit(notes, mix8)).toEqual({ id: 'old', newest: false })
    expect(noteToEdit(notes, clarify)).toEqual({ id: 'new', newest: true })
  })
  it('falls back to the newest', () => {
    expect(noteToEdit(notes, undefined)).toEqual({ id: 'new', newest: true })
    expect(noteToEdit([], 'x')).toBeNull()
  })
})
