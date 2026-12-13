import { describe, it, expect } from 'vitest'
import { noteToOpen } from './noteFinds'

describe('noteToOpen', () => {
  it('opens the newest landed note, or nothing', () => {
    expect(noteToOpen(['b', 'a'])).toBe('b')
    expect(noteToOpen([])).toBeNull()
  })
})
