import { describe, it, expect } from 'vitest'
import { titleFromWords } from './onboardingWords'

describe('titleFromWords', () => {
  it('drops the opener and keeps the first sentence', () => {
    expect(titleFromWords("I'm writing a novel about a lighthouse. It is slow.")).toBe('Writing a novel about a lighthouse')
    expect(titleFromWords('I want to build a wooden duck for my nephew')).toBe('Build a wooden duck for my nephew')
    expect(titleFromWords('um, so I am trying to learn the cello')).toBe('Learn the cello')
  })
  it('keeps a plain name as it is', () => {
    expect(titleFromWords('A memory house')).toBe('A memory house')
  })
  it('cuts a long one at a word', () => {
    const t = titleFromWords('I want to make a very long and rambling thing that goes on and on and on forever and ever amen')
    expect(t.length).toBeLessThanOrEqual(60)
    expect(t.endsWith(' ')).toBe(false)
  })
  it('never returns nothing', () => {
    expect(titleFromWords("I'm")).toBe("I'm")
  })
})
