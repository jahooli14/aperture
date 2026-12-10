import { describe, it, expect } from 'vitest'
import { isOwnMove, showsAsOwn } from './ownMove'

describe('isOwnMove', () => {
  it('shows a move their own words started', () => {
    for (const from of ['closeout', 'reshape', 'answer', 'user']) expect(isOwnMove(from)).toBe(true)
  })
  it('never shows a move the app wrote alone', () => {
    for (const from of ['start', 'finish', 'fallback', undefined, null]) expect(isOwnMove(from)).toBe(false)
  })
})

describe('showsAsOwn: old Update guesses', () => {
  const STRIPES_SAID = "And just to be clear, the the art for each track is stuff I've already made, so it's not slowing me down making any of the tracks. Um I have a few more pieces, so like that won't hold me back."
  const stale = { text: "Practice the next transition from your mix 8 outline. Done when you've played through it twice.", from: 'reshape', written_at: '2026-12-10T08:09:46.653Z' }

  it('hides a pre-fix Update move their words do not back (Stripes, live)', () => {
    expect(showsAsOwn(stale, STRIPES_SAID)).toBe(false)
  })
  it('keeps a pre-fix Update move that shares a word (the book, live)', () => {
    expect(showsAsOwn(
      { text: 'Open Chapter 2 and write out the high level beats. Done when the beats for Chapter 2 are written down.', from: 'reshape', written_at: '2026-11-27T03:04:24.667Z' },
      'Chapter 1 is done, need to do chapter 2 next time I have a free evening',
    )).toBe(true)
  })
  it('trusts a move written since the fix', () => {
    expect(showsAsOwn({ ...stale, written_at: '2026-12-10T13:00:00Z' }, STRIPES_SAID)).toBe(true)
  })
  it('keeps it when there are no Update words to check against', () => {
    expect(showsAsOwn(stale, null)).toBe(true)
  })
  it('only checks reshape moves, and never shows app-written ones', () => {
    expect(showsAsOwn({ ...stale, from: 'user' }, STRIPES_SAID)).toBe(true)
    expect(showsAsOwn({ ...stale, from: 'start' }, null)).toBe(false)
  })
})
