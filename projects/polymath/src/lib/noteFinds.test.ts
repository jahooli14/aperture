import { describe, it, expect } from 'vitest'
import { dropStale, markLanded, markSeen, WAIT_MS, type NoteFinds } from './noteFinds'

describe('noteFinds', () => {
  it('moves a note from waiting to landed, then clears on open', () => {
    let f: NoteFinds = { waiting: { a: 0 }, landed: [] }
    f = markLanded(f, 'a')
    expect(f).toEqual({ waiting: {}, landed: ['a'] })
    expect(markSeen(f, 'a')).toEqual({ waiting: {}, landed: [] })
  })
  it('stops waiting on a note after the wait', () => {
    expect(dropStale({ waiting: { a: 0, b: WAIT_MS }, landed: [] }, WAIT_MS + 1).waiting).toEqual({ b: WAIT_MS })
  })
})
