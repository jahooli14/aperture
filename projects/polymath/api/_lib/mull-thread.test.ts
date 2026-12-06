import { describe, it, expect } from 'vitest'
import {
  readStep,
  readSteps,
  threadPrompt,
  buildProjectSeedLine,
  mergeProjectNotesIntoContext,
} from './mull-thread.js'

describe('the thread', () => {
  it('carries every step and what they said back', () => {
    const p = threadPrompt(['zebras are like dazzle ships', 'horseflies cannot land on stripes'], 'so is it about flies, not lions?')
    expect(p).toMatch(/1\. zebras are like dazzle ships\n2\. horseflies/)
    expect(p).toMatch(/WHAT THEY SAID BACK[\s\S]*flies, not lions/)
  })
  it('reads a usable step and refuses an empty or rambling one', () => {
    const take = 'Horseflies crash into the stripes and cannot land.'
    expect(readStep({ take, outside: 'Horseflies find hosts by polarised light.' })).toEqual({ take, outside: 'Horseflies find hosts by polarised light.' })
    expect(readStep({ take: '' })).toBeNull()
    expect(readStep({ take: Array(30).fill('word').join(' ') })).toBeNull()
    expect(readStep(null)).toBeNull()
  })

  it('asks for three candidates and not to answer the last line', () => {
    const p = threadPrompt(['Readers miss word changes in a sentence'])
    expect(p).toContain('THREE different candidates')
    expect(p).toContain('Do NOT answer the question')
  })

  it('reads three candidates, or the old single step, and drops the unusable', () => {
    const ok = 'Horseflies crash into the stripes and cannot land.'
    expect(readSteps({ steps: [{ take: ok, outside: 'x' }, { take: '' }, { take: ok + ' Again here.', outside: 'y' }] })).toHaveLength(2)
    expect(readSteps({ take: ok, outside: 'x' })).toHaveLength(1)
    expect(readSteps(null)).toEqual([])
  })

  it('builds a project seed line preferring metadata.summary.text over description and appending focusNote', () => {
    expect(
      buildProjectSeedLine({
        title: 'Going Analogue',
        description: 'Fallback description',
        metadata: { summary: { text: 'Tactile music ritual without screens.' } },
        focusNote: 'vinyl sleeves',
      }),
    ).toBe('Going Analogue — Tactile music ritual without screens. — vinyl sleeves')

    expect(
      buildProjectSeedLine({
        title: 'Going Analogue',
        description: 'Fallback description',
        metadata: {},
      }),
    ).toBe('Going Analogue — Fallback description')

    expect(
      buildProjectSeedLine({
        title: 'Going Analogue',
        description: 'going analogue',
      }),
    ).toBe('Going Analogue')
  })

  it('merges up to 5 project notes into thread context and feeds them into threadPrompt', () => {
    const base = {
      portrait: '- Curious about tactile craft',
      corpusAnchors: '- [P1] "DJing": Mixing records on two turntables',
      tasteSignals: '- [L1] Boards of Canada (5★)',
    }
    const notes = Array.from({ length: 7 }, (_, i) => ({
      title: `Note ${i + 1}`,
      body: `Body ${i + 1}`,
    }))
    const merged = mergeProjectNotesIntoContext(base, 'Going Analogue', notes)
    expect(merged.corpusAnchors).toContain('[PN1] (Going Analogue) "Note 1": Body 1')
    expect(merged.corpusAnchors).toContain('[PN5] (Going Analogue) "Note 5": Body 5')
    expect(merged.corpusAnchors).not.toContain('[PN6]')
    expect(merged.corpusAnchors).toContain('[P1] "DJing"')

    const prompt = threadPrompt([buildProjectSeedLine({ title: 'Going Analogue' })], undefined, undefined, merged)
    expect(prompt).toContain('<corpus_anchors>')
    expect(prompt).toContain('Going Analogue')
    expect(prompt).toContain('[P1] "DJing"')
    expect(prompt).toContain('Boards of Canada (5★)')
  })
})
