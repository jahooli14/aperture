import { describe, it, expect } from 'vitest'
import { TAKE_FORMS, leadFormFor, chooseLeadForm } from './take-form.js'

describe('chooseLeadForm', () => {
  const d = new Date(1_800_000_000_000)
  it('is the plain rotation with no taps', () => {
    expect(chooseLeadForm(d, {})).toBe(leadFormFor(d))
  })
  it('skips a form shown plenty that never landed', () => {
    const rot = leadFormFor(d)
    expect(chooseLeadForm(d, { [rot]: { shown: 8, hits: 0 } })).not.toBe(rot)
  })
  it('keeps a form that has not been shown enough to judge', () => {
    const rot = leadFormFor(d)
    expect(chooseLeadForm(d, { [rot]: { shown: 3, hits: 0 } })).toBe(rot)
  })
  it('falls back to the rotation when every form has been set aside', () => {
    const all = Object.fromEntries(TAKE_FORMS.map(f => [f, { shown: 9, hits: 0 }]))
    expect(chooseLeadForm(d, all)).toBe(leadFormFor(d))
  })
})
