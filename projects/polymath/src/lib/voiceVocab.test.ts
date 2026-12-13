import { describe, it, expect } from 'vitest'
import { voiceVocab, MAX_VOCAB_NAMES } from './voiceVocab'

describe('voiceVocab', () => {
  it('puts active projects first, newest touched first', () => {
    expect(voiceVocab([
      { title: 'Old idea', status: 'dormant', updated_at: '2026-12-01' },
      { title: 'Going Analogue', status: 'active', updated_at: '2026-12-12' },
      { title: 'Aperture', status: 'active', updated_at: '2026-11-01' },
    ])).toEqual(['Going Analogue', 'Aperture', 'Old idea'])
  })
  it('drops blanks, duplicates and over-long titles', () => {
    expect(voiceVocab([
      { title: '  Going   Analogue ' }, { title: 'going analogue' }, { title: 'ab' }, { title: null }, { title: 'x'.repeat(80) },
    ])).toEqual(['Going Analogue'])
  })
  it('caps the list', () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ title: `Project ${i}` }))
    expect(voiceVocab(many)).toHaveLength(MAX_VOCAB_NAMES)
  })
})
