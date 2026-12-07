import { describe, it, expect } from 'vitest'
import { readSummary, basisOf, checkSummary, summaryPrompt, parsePlanks, type SummaryMaterial } from './project-summary.js'

const m: SummaryMaterial = {
  title: 'Going Analogue', description: 'A man drops off the internet', endGoal: null,
  said: [
    { at: '2026-10-17', text: 'about 14% through the edit, aiming for 42,000 words' },
    { at: '2026-09-27', text: 'moving it to him not being able to sleep, his sleep is forever', answer: 'What does he learn offline?' },
  ],
}

describe('project summary', () => {
  it('reads only a real paragraph, and keeps whose it is', () => {
    expect(readSummary({ summary: { text: 'Mine.', by: 'you', at: 'x' } })?.by).toBe('you')
    expect(readSummary({ summary: { text: 'Drafted.', by: 'anything' } })?.by).toBe('notes')
    expect(readSummary({ summary: { text: '  ' } })).toBeNull()
    expect(readSummary(null)).toBeNull()
  })
  it('reads and validates planks, capping at 4 and keeping undefined distinct from []', () => {
    expect(readSummary({ summary: { text: 'Old.' } })?.planks).toBeUndefined()
    expect(readSummary({ summary: { text: 'Empty.', planks: [] } })?.planks).toEqual([])
    const parsed = readSummary({
      summary: {
        text: 'Evolved.',
        planks: [
          { at: '2026-09-27', shift: 'Shifted to him not being able to sleep.', from: 'answer to question' },
          { at: '', shift: 'Missing date' },
          { at: '2026-10-01', shift: '   ' },
          null,
          { at: '2026-10-05', shift: 'Second shift.', from: '  ' },
          { at: '2026-10-10', shift: 'Third shift.' },
          { at: '2026-10-15', shift: 'Fourth shift.' },
          { at: '2026-10-17', shift: 'Fifth shift should be dropped.' },
        ],
      },
    })
    expect(parsed?.planks).toEqual([
      { at: '2026-09-27', shift: 'Shifted to him not being able to sleep.', from: 'answer to question' },
      { at: '2026-10-05', shift: 'Second shift.' },
      { at: '2026-10-10', shift: 'Third shift.' },
      { at: '2026-10-15', shift: 'Fourth shift.' },
    ])
  })
  it('changes its basis when something new is said', () => {
    expect(basisOf(m)).not.toBe(basisOf({ ...m, said: [{ at: '2026-11-01', text: 'new' }, ...m.said] }))
  })
  it('hands the model their answers, newest first, with the question they answered', () => {
    const p = summaryPrompt(m)
    expect(p.indexOf('2026-10-17')).toBeLessThan(p.indexOf('2026-09-27'))
    expect(p).toMatch(/answering "What does he learn offline\?"/)
    expect(p).toMatch(/"planks"/)
  })
  it('refuses a paragraph that names something nobody said', () => {
    expect(checkSummary('Your book is about a man who cannot sleep, at 42,000 words.', m)).toBeNull()
    expect(checkSummary('Your book is set in Glasgow and runs to 90,000 words.', m)).toMatch(/nobody said/)
  })
  it('validates and grounds planks with parsePlanks, dropping invented or off-voice entries and capping at 4', () => {
    expect(parsePlanks('not an array', m)).toEqual([])
    const planks = parsePlanks([
      { at: '2026-09-27', shift: 'Premise moved to him not being able to sleep.', from: 'offline question' },
      { at: '2026-10-01', shift: 'Moved the setting to Glasgow for 90,000 words.' },
      { at: '2026-10-02', shift: 'A transformative journey into sleep.' },
      { at: '2026-10-05', shift: 'His sleep became forever.', from: 'invented Glasgow note' },
      { at: '2026-10-10', shift: 'Target settled at 42,000 words.' },
      { at: '2026-10-17', shift: 'Edit reached 14%.' },
      { at: '2026-10-18', shift: 'Extra fifth plank dropped.' },
    ], m)
    expect(planks).toEqual([
      { at: '2026-09-27', shift: 'Premise moved to him not being able to sleep.', from: 'offline question' },
      { at: '2026-10-05', shift: 'His sleep became forever.' },
      { at: '2026-10-10', shift: 'Target settled at 42,000 words.' },
      { at: '2026-10-17', shift: 'Edit reached 14%.' },
    ])
  })
})
