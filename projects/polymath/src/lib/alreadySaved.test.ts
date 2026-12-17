import { describe, it, expect } from 'vitest'
import { alreadySaved } from './projectBrief'

describe('alreadySaved', () => {
  const saved = "First two chapters seem good. Second chapter is quite short, but I think that's fine."
  it('spots the words already saved as the latest Update', () => {
    expect(alreadySaved(saved, saved)).toBe(true)
    expect(alreadySaved(saved.replace("that's", 'that is'), saved)).toBe(true)
  })
  it('keeps new words', () => {
    expect(alreadySaved('Cut the landlord scene down to a page.', saved)).toBe(false)
    expect(alreadySaved('', saved)).toBe(false)
    expect(alreadySaved(saved, null)).toBe(false)
  })
  it('never empties a box that is still being typed', () => {
    for (const partial of ['F', 'First', 'Second chapter', 'I think', 'First two chapters seem']) {
      expect(alreadySaved(partial, saved)).toBe(false)
    }
  })
})
