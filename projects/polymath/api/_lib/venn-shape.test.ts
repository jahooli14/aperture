import { describe, it, expect } from 'vitest'
import { available, keepFor, orderViews, pickLead, pickShape, runBlock, settleShape, type Shape } from './venn-shape.js'
import { buildInsightPrompt, insightSize, type InsightPlan } from './venn-insight.js'

const first = () => 0

describe('available', () => {
  it('only offers what the checked views can carry', () => {
    expect(available(0)).toEqual(['their_only'])
    expect(available(1)).toEqual(['one_case'])
    expect(available(2)).toEqual(['versus', 'pull_first', 'one_case'])
    expect(available(3)).toContain('fan')
  })
})

describe('pickShape', () => {
  it('never repeats either of the last two while another can be built', () => {
    const past = [{ shape: 'versus' as Shape }, { shape: 'pull_first' as Shape }]
    for (let i = 0; i < 20; i++) expect(['one_case', 'fan']).toContain(pickShape(past, 3, Math.random))
  })
  it('takes the one used longest ago', () => {
    const past = [{ shape: 'one_case' as Shape }, { shape: 'versus' as Shape }, { shape: 'fan' as Shape }, { shape: 'pull_first' as Shape }]
    expect(pickShape(past, 3, first)).toBe('pull_first')
  })
  it('reads an old episode with no shape as versus', () => {
    expect(pickShape([{}, {}], 2, first)).toBe('pull_first')
  })
  it('over a run of picks every shape comes up and none three times running', () => {
    const past: { shape: Shape }[] = []
    const seen = new Set<Shape>()
    let streak = 0
    let prev: Shape | null = null
    for (let i = 0; i < 40; i++) {
      const s = pickShape(past, 3)
      past.unshift({ shape: s })
      seen.add(s)
      streak = s === prev ? streak + 1 : 0
      expect(streak).toBeLessThan(1)
      prev = s
    }
    expect(seen.size).toBe(4)
  })
})

describe('pickLead and settleShape', () => {
  it('swaps the teller each time', () => {
    expect(pickLead([{ lead: 'A' }])).toBe('B')
    expect(pickLead([{ lead: 'B' }])).toBe('A')
  })
  it('keeps the plan when it can be built, else picks again', () => {
    expect(settleShape('fan', 3, [])).toBe('fan')
    expect(settleShape('fan', 2, [])).not.toBe('fan')
    expect(settleShape('versus', 0, [])).toBe('their_only')
    expect(settleShape('versus', 1, [])).toBe('one_case')
  })
  it('keeps three views only for a fan', () => {
    expect(keepFor('fan')).toBe(3)
    expect(keepFor('versus')).toBe(2)
  })
})

describe('orderViews', () => {
  it('puts the view that pulls against them first, or keeps only the one case', () => {
    expect(orderViews('pull_first', ['fits', 'pulls'])).toEqual(['pulls', 'fits'])
    expect(orderViews('one_case', ['fits', 'pulls'])).toEqual(['fits'])
    expect(orderViews('versus', ['fits', 'pulls'])).toEqual(['fits', 'pulls'])
  })
})

describe('the prompt', () => {
  const plan = (shape: Shape, n: number): InsightPlan => ({
    things: [{ kind: 'memory', id: '1', title: 'A note', said: 'a thing they said about making', month: 'March' }],
    question: 'Do you plant it early?',
    shared: null,
    outside: Array.from({ length: n }, (_, i) => ({ claim: `Case ${i + 1} did something specific in a year.`, stance: `way ${i + 1}` })),
    state: null, anchorTitle: null, ending: 'question', shape, lead: 'B', past: [],
  })
  it('each shape reads differently and the opener is not always the question', () => {
    const texts = (['versus', 'pull_first', 'one_case', 'fan'] as Shape[]).map(s => runBlock(s, 'Ana', 'Ben'))
    expect(new Set(texts).size).toBe(4)
    expect(texts[1]).toMatch(/Open cold inside the FIRST view/)
    expect(texts[2]).toMatch(/one story told properly/)
  })
  it('a pull-first prompt lists the other view first and a one-case prompt leaves the second out', () => {
    const pull = buildInsightPrompt(plan('pull_first', 2))
    expect(pull.indexOf('Case 2')).toBeLessThan(pull.indexOf('Case 1'))
    const one = buildInsightPrompt(plan('one_case', 2))
    expect(one).toContain('Case 1')
    expect(one).not.toContain('Case 2')
  })
  it('a fan is a little longer and asks for three ways', () => {
    expect(insightSize(3).words).toBeGreaterThan(insightSize(2).words)
    expect(buildInsightPrompt(plan('fan', 3))).toMatch(/three different ways/)
  })
})
