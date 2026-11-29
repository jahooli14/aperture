import { describe, it, expect } from 'vitest'
import { parseWalkScript, groundScript, chunkTurns, ttsTranscript, cleanLine, buildWalkScriptPrompt, type WalkInput, type WalkTurn } from './walk-script'

const input: WalkInput = {
  take: 'You noted zebras are like dazzle ships. Dazzle never hid ships, it distorted their heading. Do stripes hide where a zebra is, or where it is going?',
  sources: ['Dazzle ships and zebras'],
  notes: [{ title: 'Dazzle ships and zebras', body: 'Zebra stripes are like dazzle camouflage on ships.' }],
}

const plain = 'so the stripes might not hide the animal at all, just which way it is going, and that is a different kind of hiding to think about on a walk'

function json(turns: { who: string; line: string }[], carry: string) {
  return JSON.stringify({ turns, carry })
}

function many(n: number, lineText = plain): WalkTurn[] {
  return Array.from({ length: n }, (_, i) => ({ who: i % 2 ? 'B' : 'A', line: lineText }))
}

describe('parseWalkScript', () => {
  it('reads turns and appends the carry when the last turn lacks it', () => {
    const s = parseWalkScript(json([{ who: 'A', line: 'So it lies about direction.' }, { who: 'B', line: 'Huh.' }], 'Watch which way things seem to move.'))
    expect(s?.turns).toHaveLength(3)
    expect(s?.turns[2]).toEqual({ who: 'A', line: 'Watch which way things seem to move.' })
  })

  it('keeps the carry turn when the model already ended on it', () => {
    const s = parseWalkScript(json([{ who: 'A', line: 'One thing: watch which way things seem to move.' }], 'watch which way things seem to move.'))
    expect(s?.turns).toHaveLength(1)
  })

  it('accepts speaker names and fenced JSON, drops junk turns', () => {
    const s = parseWalkScript('```json\n' + json([{ who: 'Ana', line: 'Hi.' }, { who: 'Zed', line: 'x' }, { who: 'cal', line: '' }, { who: 'cal', line: 'Look.' }], 'Look.') + '\n```')
    expect(s?.turns.map(t => t.who)).toEqual(['A', 'B'])
  })

  it('is null without turns or a carry', () => {
    expect(parseWalkScript('not json')).toBeNull()
    expect(parseWalkScript(json([{ who: 'A', line: 'hi' }], ''))).toBeNull()
  })
})

describe('cleanLine', () => {
  it('strips stage directions, tags and name prefixes', () => {
    expect(cleanLine('Ana: [laughs] So *really* (pause) <short pause> it moves.')).toBe('So really it moves.')
  })
})

describe('groundScript', () => {
  it('drops a turn that brings in a name or number nobody gave and repairs alternating speakers', () => {
    const turns = many(10)
    turns[3] = { who: 'B', line: 'Right, and studies at Oxford in 1974 showed lions get confused.' }
    const r = groundScript({ turns, carry: 'Watch which way things move.' }, input)
    expect(r.script?.turns).toHaveLength(9)
    expect(r.dropped[0]).toMatch(/oxford|1974/)
    for (let i = 1; i < r.script!.turns.length; i++) {
      expect(r.script!.turns[i].who).not.toBe(r.script!.turns[i - 1].who)
    }
  })

  it('keeps carry aligned when the final turn is dropped', () => {
    const turns = many(10)
    turns[9] = { who: 'B', line: 'At Oxford in 1974, watch which way things move.' }
    const r = groundScript({ turns, carry: 'Watch which way things move.' }, input)
    expect(r.script?.turns).toHaveLength(9)
    expect(r.script?.carry).toBe(turns[8].line)
    expect(r.script?.carry).not.toBe('Watch which way things move.')
  })

  it('allows names that are in the take or notes, and the host names', () => {
    const turns = many(10, `Right, and the Dazzle thing, Cal. ${plain}`)
    expect(groundScript({ turns, carry: 'Look.' }, input).script).not.toBeNull()
  })

  it('fails when too little survives', () => {
    const r = groundScript({ turns: [{ who: 'A', line: 'short' }], carry: 'Look.' }, input)
    expect(r.script).toBeNull()
    expect(r.reason).toMatch(/too little/)
  })

  it('fails when the line to carry invents something', () => {
    const r = groundScript({ turns: many(10), carry: 'Think about what Darwin said.' }, input)
    expect(r.script).toBeNull()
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

describe('buildWalkScriptPrompt', () => {
  it('carries the take, the notes and the plain-English rule', () => {
    const p = buildWalkScriptPrompt(input)
    expect(p).toContain('distorted their heading')
    expect(p).toContain('Zebra stripes are like dazzle')
    expect(p).toMatch(/Plain English/)
    expect(p).toMatch(/Add NO other fact/)
  })
})
