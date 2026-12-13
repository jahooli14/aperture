import { describe, it, expect } from 'vitest'
import { pickCheckedStep, claimOf } from './thread-check'
import type { FactCheck } from './fact-check'

const c = (take: string, outside = '') => ({ take, outside })

describe('pickCheckedStep', () => {
  it('ships the first true candidate in the drafter order, with its page', async () => {
    const verdicts: Record<string, FactCheck> = {
      a: { verdict: 'false', why: 'dead letters were undeliverable mail' },
      b: { verdict: 'true', source: { title: 'Zebra crossing', url: 'https://example.org/z' } },
      c: { verdict: 'true' },
    }
    const out = await pickCheckedStep([c('A', 'a'), c('B', 'b'), c('C', 'c')], async claim => verdicts[claim], 5000)
    expect(out.checked?.step.take).toBe('B')
    expect(out.checked?.link?.url).toBe('https://example.org/z')
    expect(out.failed).toEqual(['A (false: dead letters were undeliverable mail)'])
  })

  it('never ships false or unsure', async () => {
    const out = await pickCheckedStep([c('A'), c('B')], async claim => ({ verdict: claim === 'A' ? 'false' : 'unsure' }), 5000)
    expect(out.checked).toBeNull()
    expect(out.failed).toHaveLength(2)
  })

  it('checks every candidate at once', async () => {
    let running = 0, peak = 0
    await pickCheckedStep([c('A'), c('B'), c('C')], async () => {
      running++; peak = Math.max(peak, running)
      await new Promise(r => setTimeout(r, 5))
      running--
      return { verdict: 'unsure' }
    }, 5000)
    expect(peak).toBe(3)
  })

  it('checks the plain fact, falling back to the line', () => {
    expect(claimOf(c('In 1860, clerks…', 'The Dead Letter Office opened undeliverable mail'))).toBe('The Dead Letter Office opened undeliverable mail')
    expect(claimOf(c('Callaghan named them in 1948.'))).toBe('Callaghan named them in 1948.')
  })
})
