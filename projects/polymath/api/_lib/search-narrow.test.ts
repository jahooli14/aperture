import { describe, it, expect } from 'vitest'
import { narrowResults, type Hit } from './search-narrow'

const hit = (id: string, sim: number, type = 'memory'): Hit => ({ type, id, score: sim * 100 })
const word = (id: string, type = 'project'): Hit => ({ type, id, score: 40 })

describe('narrowResults', () => {
  // Real similarities for "scenic" on the owner's corpus, Dec 2026.
  const scenicMeaning = [
    hit('petrol', 0.622, 'project'), hit('subtle-b', 0.577), hit('aesthetic', 0.573),
    hit('detail', 0.559), hit('vibes', 0.556, 'project'), hit('alpine', 0.548), hit('oscar', 0.538),
  ]

  it('"scenic": the one thing that says scenic, not forty lookalikes', () => {
    const out = narrowResults([word('petrol')], scenicMeaning)
    expect(out.map(h => h.id)).toEqual(['petrol'])
  })

  it('a word match is never dropped, however far its meaning', () => {
    expect(narrowResults([word('a'), word('b')], []).map(h => h.id)).toEqual(['a', 'b'])
  })

  it('strong meaning matches join the word matches', () => {
    const out = narrowResults([word('house')], [hit('mulling-memory', 0.677), hit('coding', 0.671), hit('blackberries', 0.566)])
    expect(out.map(h => h.id)).toEqual(['house', 'mulling-memory', 'coding'])
  })

  it('no word match: only meanings near the best, above the noise', () => {
    // "book about sleep"
    const out = narrowResults([], [
      hit('vivid-dreams', 0.697, 'project'), hit('oscar-brain', 0.626), hit('long-now', 0.62, 'project'),
      hit('sandwich', 0.597, 'project'), hit('insomnia', 0.595),
    ])
    expect(out.map(h => h.id)).toEqual(['vivid-dreams', 'oscar-brain', 'long-now'])
  })

  it('no word match and only noise: nothing', () => {
    expect(narrowResults([], [hit('x', 0.49), hit('y', 0.45)])).toEqual([])
  })

  it('a word match that is also close in meaning leads, and is not listed twice', () => {
    const out = narrowResults([word('far'), word('near')], [hit('near', 0.65, 'project')])
    expect(out.map(h => h.id)).toEqual(['near', 'far'])
  })
})
