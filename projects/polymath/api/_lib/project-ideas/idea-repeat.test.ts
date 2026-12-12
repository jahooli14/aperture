import { describe, it, expect } from 'vitest'
import { pastToCheck, closestPast, ideaText, SAME_IDEA_SIM } from './idea-repeat.js'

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

describe('closestPast', () => {
  it('finds the nearest past idea and how near', () => {
    const near = closestPast([[1, 0], [0, 1]], [[1, 0.05], [0.6, 0.8]])
    expect(near[0].index).toBe(0)
    expect(near[0].sim).toBeGreaterThan(SAME_IDEA_SIM)
    expect(near[1].index).toBe(1)
    expect(near[1].sim).toBeLessThan(SAME_IDEA_SIM)
  })
  it('says nothing is near when there is no past', () => {
    expect(closestPast([[1, 0]], [])).toEqual([{ index: -1, sim: 0 }])
  })
})

describe('ideaText', () => {
  it('compares on title and pitch', () => {
    expect(ideaText({ title: 'Spoken word over track two', pitch: 'Your vocal over the beat.' })).toBe('Spoken word over track two. Your vocal over the beat.')
  })
})
