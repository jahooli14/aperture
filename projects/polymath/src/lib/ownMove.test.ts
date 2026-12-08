import { describe, it, expect } from 'vitest'
import { isOwnMove } from './ownMove'

describe('isOwnMove', () => {
  it('shows a move their own words started', () => {
    for (const from of ['closeout', 'reshape', 'answer', 'user']) expect(isOwnMove(from)).toBe(true)
  })
  it('never shows a move the app wrote alone', () => {
    for (const from of ['start', 'finish', 'fallback', undefined, null]) expect(isOwnMove(from)).toBe(false)
  })
})
