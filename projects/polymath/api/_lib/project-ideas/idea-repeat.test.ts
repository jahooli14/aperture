import { describe, it, expect } from 'vitest'
import { pastToCheck, ideaText, splitRepeats, barFor, SAME_IDEA_SIM, REJECTED_WELL_SIM } from './idea-repeat.js'

const NOW = Date.parse('2026-12-12T00:00:00Z')
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString()

describe('pastToCheck', () => {
  it('keeps any idea from the last 90 days, rejected ones for 180', () => {
    const rows = [
      { title: 'A', pitch: null, status: 'superseded', generated_at: daysAgo(10) },
      { title: 'B', pitch: null, status: 'superseded', generated_at: daysAgo(100) },
      { title: 'C', pitch: null, status: 'rejected', generated_at: daysAgo(100) },
      { title: 'D', pitch: null, status: 'rejected', generated_at: daysAgo(200) },
      { title: null, pitch: null, status: 'pending', generated_at: daysAgo(1) },
    ]
    expect(pastToCheck(rows, NOW).map(r => r.title)).toEqual(['A', 'C'])
  })
})

describe('ideaText', () => {
  it('compares on title and pitch', () => {
    expect(ideaText({ title: 'Spoken word over track two', pitch: 'Your vocal over the beat.' })).toBe('Spoken word over track two. Your vocal over the beat.')
  })
})

describe('splitRepeats', () => {
  // cos = 0.8: under the plain bar, over the turned-down one.
  const newVec = [0.8, 0.6]
  const pastVec = [1, 0]
  it('a near idea they turned down rules out the well', () => {
    const r = splitRepeats([{ title: 'Logic Pro track two export' }], [newVec], [{ title: 'Logic Pro drum loop batch', status: 'rejected' }], [pastVec])
    expect(r.kept).toEqual([])
    expect(r.dropped[0].like).toBe('Logic Pro drum loop batch')
  })
  it('the same nearness to one only suggested is fine', () => {
    const r = splitRepeats([{ title: 'Logic Pro track two export' }], [newVec], [{ title: 'Logic Pro drum loop batch', status: 'superseded' }], [pastVec])
    expect(r.kept.map(i => i.title)).toEqual(['Logic Pro track two export'])
  })
  it('bars', () => {
    expect(barFor({ status: 'rejected' })).toBe(REJECTED_WELL_SIM)
    expect(barFor({ status: 'pending' })).toBe(SAME_IDEA_SIM)
  })
})

describe('projectsAsPast', () => {
  it('every named project counts, at the same-idea bar', async () => {
    const { projectsAsPast } = await import('./idea-repeat.js')
    const past = projectsAsPast([
      { title: 'Paradox notes: five sentences tonight', description: 'You keep recording voice notes about paradoxes' },
      { title: '  ', description: 'nameless' },
    ])
    expect(past).toHaveLength(1)
    expect(ideaText(past[0])).toBe('Paradox notes: five sentences tonight. You keep recording voice notes about paradoxes')
    expect(barFor(past[0])).toBe(SAME_IDEA_SIM)
  })
})
