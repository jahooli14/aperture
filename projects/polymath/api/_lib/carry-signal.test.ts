import { describe, it, expect } from 'vitest'
import { isHit, statsFromRows } from './carry-signal.js'

describe('carry signals', () => {
  it('counts yes, sort of, landed and showed up as hits, not no', () => {
    expect(isHit('yes')).toBe(true)
    expect(isHit('sort_of')).toBe(true)
    expect(isHit('landed')).toBe(true)
    expect(isHit('showed_up')).toBe(true)
    expect(isHit('no')).toBe(false)
  })
  it('reads form rows and ignores the old bedtime types', () => {
    const stats = statsFromRows([
      { prompt_type: 'fact', shown_count: 5, breakthrough_count: 2 },
      { prompt_type: 'connection', shown_count: 9, breakthrough_count: 9 },
      { prompt_type: 'idea', shown_count: null, breakthrough_count: undefined },
    ])
    expect(stats.fact).toEqual({ shown: 5, hits: 2 })
    expect(stats.idea).toEqual({ shown: 0, hits: 0 })
    expect(Object.keys(stats).sort()).toEqual(['fact', 'idea'])
  })
})
