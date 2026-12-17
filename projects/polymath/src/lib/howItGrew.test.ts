import { describe, expect, it } from 'vitest'
import { firstMade, howItGrew, saysSomething, span } from './howItGrew'
import { whereItStarted } from './whereItStarted'

const now = new Date('2026-12-17T00:00:00Z')
// The owner's real Abstract Art shelf (days only).
const art = ['2019-01-02', '2019-06-15', '2020-04-11', '2021-07-02', '2021-12-30', '2025-06-21', '2025-06-22', '2026-11-29']
  .map((made_on, i) => ({ made_on, number: i + 1 }))
// The real Stripes mixes.
const stripes = ['2025-06-21', '2025-07-01', '2025-09-01', '2026-01-01', '2026-07-01', '2026-08-01', '2026-09-01', '2026-12-08']
  .map((made_on, i) => ({ made_on, number: i + 1 }))

describe('howItGrew', () => {
  it('names the first one and the longest quiet stretch', () => {
    expect(howItGrew(art, null, now)).toBe('The first one is from January 2019. Quiet for 3 years, then No 6 in June 2025.')
    expect(howItGrew(stripes, null, now)).toBe('The first one is from June 2025. Quiet for 6 months, then No 5 on 1 July.')
  })
  it('measures from the first words when there are some', () => {
    const start = { quote: 'Paint the petrol stations I pass.', at: '2026-03-02T09:00:00.000Z' }
    expect(howItGrew([{ made_on: '2026-03-23', number: 1 }], start, now)).toBe('Made 3 weeks later.')
    expect(howItGrew([{ made_on: '2026-03-02', number: 1 }], start, now)).toBe('Made the same day.')
    expect(howItGrew([{ made_on: '2026-03-23', number: 1 }, { made_on: '2026-04-01', number: 2 }], start, now)).toBe('The first one came 3 weeks later.')
  })
  it('says nothing about a single piece with no start', () => {
    expect(howItGrew([{ made_on: '2026-03-23', number: 1 }], null, now)).toBe('')
  })
})

describe('span', () => {
  it('reads like a person', () => {
    expect(span(1)).toBe('1 day')
    expect(span(21)).toBe('3 weeks')
    expect(span(181)).toBe('6 months')
    expect(span(1269)).toBe('3 years')
  })
})

describe('whereItStarted with pieces', () => {
  it('words written after the first piece are not where it started', () => {
    const p = { id: 'p', description: 'Ongoing visual archive of original abstract paintings and canvases.', created_at: '2026-11-29T10:00:00Z' }
    expect(whereItStarted(p, [], firstMade(art))).toBeNull()
    expect(whereItStarted(p, [], '2026-11-29')).not.toBeNull()
  })
})

describe('saysSomething', () => {
  it('a name and a date are not words', () => {
    expect(saysSomething('Stripe 1, 21 june 25', 'Zebra Crossing — Stripes')).toBe(false)
    expect(saysSomething('Colour by numbers')).toBe(true)
  })
})
