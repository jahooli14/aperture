import { describe, it, expect } from 'vitest'
import { noteToOpen, findWillCome } from './noteFinds'

describe('noteToOpen', () => {
  it('opens the newest landed note, or nothing', () => {
    expect(noteToOpen(['b', 'a'])).toBe('b')
    expect(noteToOpen([])).toBeNull()
  })
})

describe('findWillCome', () => {
  it('promises a fact only for a note with words', () => {
    expect(findWillCome('My nan kept every bus ticket', false)).toBe(true)
    expect(findWillCome('milk', false)).toBe(false)
    expect(findWillCome('Buy milk, eggs and bread', true)).toBe(false)
  })
})
