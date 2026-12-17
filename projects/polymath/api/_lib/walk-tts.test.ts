import { describe, expect, it } from 'vitest'
import { ttsPrompt, TTS_STYLE } from './walk-tts'

describe('ttsPrompt', () => {
  it('gives every chunk the same direction, then the lines word for word', () => {
    const p = ttsPrompt([{ who: 'A', line: 'A stick. Not a bird.' }, { who: 'B', line: 'Huh.' }])
    expect(p.startsWith(TTS_STYLE)).toBe(true)
    expect(p).toContain('exactly as written')
    expect(p.endsWith('Ana: A stick. Not a bird.\nCal: Huh.')).toBe(true)
  })
})
