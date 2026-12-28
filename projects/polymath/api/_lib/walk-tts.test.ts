import { describe, expect, it } from 'vitest'
import { estimateTurnStartSeconds, ttsPrompt, TTS_STYLE } from './walk-tts'
import { chunkTurnsForStreaming, type WalkTurn } from './walk-script'

describe('ttsPrompt', () => {
  it('gives every chunk the same direction, then the lines word for word', () => {
    const p = ttsPrompt([{ who: 'A', line: 'A stick. Not a bird.' }, { who: 'B', line: 'Huh.' }])
    expect(p.startsWith(TTS_STYLE)).toBe(true)
    expect(p).toContain('exactly as written')
    expect(p.endsWith('Ana: A stick. Not a bird.\nCal: Huh.')).toBe(true)
  })
})

describe('chunkTurnsForStreaming', () => {
  it('keeps chunk 0 compact for fast-start streaming while keeping at least 2 turns', () => {
    const turns: WalkTurn[] = Array.from({ length: 8 }, (_, i) => ({
      who: i % 2 ? 'B' : 'A',
      line: Array.from({ length: 28 }, (_, w) => `w${i}_${w}`).join(' '),
    }))
    const chunks = chunkTurnsForStreaming(turns, 55, 100)
    expect(chunks.length).toBeGreaterThanOrEqual(3)
    expect(chunks[0]).toHaveLength(2)
    expect(chunks.flat()).toHaveLength(8)
  })
})

describe('estimateTurnStartSeconds', () => {
  it('interpolates turn start times by word count within each chunk duration', () => {
    const chunks: WalkTurn[][] = [
      [
        { who: 'A', line: 'one two' }, // 2 words -> 0.0
        { who: 'B', line: 'one two three four' }, // 4 words -> 2/6 * 12 = 4.0
      ],
      [
        { who: 'A', line: 'alpha beta gamma' }, // 3 words -> 12.0
        { who: 'B', line: 'delta epsilon zeta' }, // 3 words -> 12 + 3/6 * 10 = 17.0
      ],
    ]
    const starts = estimateTurnStartSeconds(chunks, [12, 10])
    expect(starts).toEqual([0, 4, 12, 17])
  })

  it('supports mastered chunk offsets and breath pause weights', () => {
    const chunks: WalkTurn[][] = [
      [{ who: 'A', line: 'wait' }, { who: 'B', line: 'one two three four five six' }],
      [{ who: 'A', line: 'next chunk line' }],
    ]
    const starts = estimateTurnStartSeconds(chunks, [10, 8], { chunkOffsetsSec: [1.2, 11.4], pauseWeightWords: 2 })
    expect(starts[0]).toBe(1.2)
    expect(starts[1]).toBeGreaterThan(3.5)
    expect(starts[2]).toBe(11.4)
  })

  it('handles single-turn chunks and empty/zero durations gracefully', () => {
    const chunks: WalkTurn[][] = [
      [{ who: 'A', line: 'hello world' }],
      [{ who: 'B', line: '' }],
    ]
    expect(estimateTurnStartSeconds(chunks, [8.5, 0])).toEqual([0, 8.5])
    expect(estimateTurnStartSeconds([], [])).toEqual([])
  })
})
