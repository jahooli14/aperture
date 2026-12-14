import { describe, it, expect } from 'vitest'
import { chunkTurns, ttsTranscript, cleanLine, type WalkTurn } from './walk-script'

function many(n: number, lineText: string): WalkTurn[] {
  return Array.from({ length: n }, (_, i) => ({ who: i % 2 ? 'B' : 'A', line: lineText }))
}

describe('cleanLine', () => {
  it('strips stage directions, tags and name prefixes', () => {
    expect(cleanLine('Ana: [laughs] So *really* (pause) <short pause> it moves.')).toBe('So really it moves.')
  })
})

describe('chunkTurns / ttsTranscript', () => {
  it('splits by words, in order, never empty', () => {
    const turns = many(9, `${'w '.repeat(60)}`.trim())
    const chunks = chunkTurns(turns, 130)
    expect(chunks.map(c => c.length)).toEqual([2, 2, 2, 2, 1])
    expect(chunks.flat()).toEqual(turns)
  })

  it('writes one "Name: line" per turn', () => {
    expect(ttsTranscript([{ who: 'A', line: 'Hi.' }, { who: 'B', line: 'Yo.' }])).toBe('Ana: Hi.\nCal: Yo.')
  })
})
