import { describe, expect, it } from 'vitest'
import { episodeArc, episodeSize } from './venn-arc'

const base = { deep: false, lastTry: false, lens: 'LENS STEP' }

describe('episodeArc', () => {
  it('a story opens inside the story and comes back to how it ended', () => {
    const a = episodeArc({ ...base, format: 'story' })
    expect(a.split('\n')[0]).toMatch(/^1\. COLD OPEN, INSIDE THE STORY/)
    expect(a).toContain('BACK TO THE STORY')
    expect(a).not.toContain('LENS STEP')
  })
  it('a book opens on the book', () => {
    expect(episodeArc({ ...base, format: 'book' }).split('\n')[0]).toMatch(/^1\. OPEN ON THE BOOK/)
  })
  it('a question opens on their own work and brings the lens in later', () => {
    const a = episodeArc({ ...base, format: 'question' })
    expect(a.split('\n')[0]).toMatch(/OPEN ON THEIR WORK/)
    expect(a).toContain('THE OUTSIDE LENS: LENS STEP')
  })
  it('opens on how the last try went when they said, and goes deeper when long', () => {
    const a = episodeArc({ ...base, format: 'question', lastTry: true, deep: true })
    expect(a.split('\n')[0]).toMatch(/^1\. HOW IT WENT/)
    expect(a).toContain('GOING DEEPER')
    expect(a.trim().split('\n').at(-1)).toMatch(/TAKEAWAY/)
  })
  it('turns and words agree for each length', () => {
    expect(episodeSize(false)).toEqual({ words: 720, turns: 'at least 32 turns', minutes: '5-minute' })
    expect(episodeSize(true).words).toBeGreaterThan(1000)
  })
  it('0-project arc never demands what they are making or where it is stuck', () => {
    for (const format of ['story', 'book', 'question', 'thread', 'pattern'] as const) {
      const a = episodeArc({ ...base, format, noProject: true })
      expect(a).not.toContain('what they are making and where it is stuck')
    }
    expect(episodeArc({ ...base, format: 'question', noProject: true }).split('\n')[0]).toMatch(/OPEN ON THEIR NOTE/)
    expect(episodeArc({ ...base, format: 'story', noProject: true })).toContain('concrete thing in their note or favourite')
    expect(episodeArc({ ...base, format: 'story', noProject: true }).trim().split('\n').at(-1)).toContain('zero setup')
    expect(episodeArc({ ...base, format: 'story', noProject: true }).trim().split('\n').at(-1)).toContain('before they get home')
    expect(episodeArc({ ...base, format: 'story', noProject: false }).trim().split('\n').at(-1)).not.toContain('before they get home')
  })
})
