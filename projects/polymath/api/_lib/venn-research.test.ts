import { describe, it, expect } from 'vitest'
import { findOutsideMaterial, parseResearch, researchPrompt } from './venn-research.js'
import { parseBatchFactCheck } from './fact-check.js'
import type { ThreadItem } from './venn-recipe.js'

const items: ThreadItem[] = [
  { kind: 'memory', id: 'a', title: 'A', said: 'I keep leaving the border off.', month: 'March 2026' },
  { kind: 'project', id: 'b', title: 'Quilt', said: 'A quilt in forty squares.', month: '' },
]
const case1 = 'In 1912 a tailor in Vienna named Franz Reichelt jumped from the Eiffel Tower wearing a coat he had made, which failed to open as a parachute, and he died.'
const case2 = 'In 1854 John Snow mapped cholera deaths on Broad Street in London and traced them to one water pump, which the parish then closed by removing its handle.'

describe('parseResearch', () => {
  it('reads the question and the cases, dropping ones that are too thin or run on', () => {
    const r = parseResearch(JSON.stringify({
      question: 'When does leaving something out finish it?',
      finds: [{ field: 'medicine', claim: case2 }, { field: 'x', claim: 'Too short.' }, { claim: 'word '.repeat(120) }],
    }))
    expect(r.question).toMatch(/leaving/)
    expect(r.finds).toHaveLength(1)
  })
  it('is empty on garbage', () => {
    expect(parseResearch('not json').finds).toEqual([])
  })
})

describe('researchPrompt', () => {
  it('shows their things and the plain rules, and what was used before', () => {
    const p = researchPrompt(items, ['Tacoma Narrows'])
    expect(p).toMatch(/A note \(March 2026\): "I keep leaving the border off\."/)
    expect(p).toMatch(/A project of theirs: Quilt/)
    expect(p).toMatch(/Tacoma Narrows/)
    expect(p).toMatch(/THREE real cases/)
  })
})

describe('findOutsideMaterial', () => {
  const answer = JSON.stringify({ question: 'Q?', finds: [{ field: 'a', claim: case1 }, { field: 'b', claim: case2 }, { field: 'c', claim: case2 + ' More.' }] })
  it('keeps up to two cases that pass a second check', async () => {
    const trace: string[] = []
    const out = await findOutsideMaterial(items, [], Date.now() + 200_000, trace, {
      ask: async () => answer,
      check: async c => ({ verdict: c === case1 ? 'false' : 'true', why: 'x' }),
    })
    expect(out.question).toBe('Q?')
    expect(out.claims).toEqual([case2, case2 + ' More.'])
    expect(trace.some(t => t.startsWith('outside false'))).toBe(true)
  })
  it('gives nothing, not an error, when nothing passes or the search fails', async () => {
    const trace: string[] = []
    const none = await findOutsideMaterial(items, [], Date.now() + 200_000, trace, {
      ask: async () => answer, check: async () => ({ verdict: 'unsure' }),
    })
    expect(none.claims).toEqual([])
    const boom = await findOutsideMaterial(items, [], Date.now() + 200_000, [], { ask: async () => { throw new Error('down') }, check: async () => ({ verdict: 'true' }) })
    expect(boom.claims).toEqual([])
  })
  it('does not start with too little time left', async () => {
    let asked = 0
    await findOutsideMaterial(items, [], Date.now() + 60_000, [], { ask: async () => { asked++; return answer }, check: async () => ({ verdict: 'true' }) })
    expect(asked).toBe(0)
  })
  it('uses checkBatch in a single call when provided', async () => {
    let batchCalls = 0
    let singleCalls = 0
    const out = await findOutsideMaterial(items, [], Date.now() + 200_000, [], {
      ask: async () => answer,
      check: async () => { singleCalls++; return { verdict: 'true' } },
      checkBatch: async claims => {
        batchCalls++
        return claims.map(c => ({ verdict: c === case1 ? 'false' : 'true' }))
      },
    })
    expect(batchCalls).toBe(1)
    expect(singleCalls).toBe(0)
    expect(out.claims).toEqual([case2, case2 + ' More.'])
  })
})

describe('parseBatchFactCheck', () => {
  it('reads per-claim verdicts and defaults missing entries to unsure', () => {
    const out = parseBatchFactCheck(
      '{"results": [{"index": 1, "verdict": "true", "why": "confirmed"}, {"index": 3, "verdict": "false", "why": "wrong year"}]}',
      3,
    )!
    expect(out.map(r => r.verdict)).toEqual(['true', 'unsure', 'false'])
    expect(parseBatchFactCheck('not json', 2)).toBeNull()
  })
})

describe('Wikipedia grounding in findOutsideMaterial', () => {
  it('grounds claims against fetched Wikipedia extracts and returns verified sources', async () => {
    const trace: string[] = []
    const answer = JSON.stringify({
      question: 'When does removing a barrier solve the problem?',
      finds: [
        { field: 'medicine', stance: 'remove the source', wiki_title: '1854 Broad Street cholera outbreak', claim: case2 },
        { field: 'aviation', stance: 'test early', wiki_title: 'Franz Reichelt', claim: case1 },
      ],
    })
    const out = await findOutsideMaterial(items, [], Date.now() + 200_000, trace, {
      ask: async () => answer,
      check: async () => ({ verdict: 'true' }),
      lookupWiki: async (title) => title.includes('Broad Street')
        ? {
            title: '1854 Broad Street cholera outbreak',
            extract: 'In 1854 John Snow mapped cholera deaths around Broad Street in Soho, London, tracing the cluster to a public water pump whose handle was then removed by the parish board.',
            url: 'https://en.wikipedia.org/wiki/1854_Broad_Street_cholera_outbreak',
          }
        : null,
      distillWiki: async () => JSON.stringify({
        results: [{
          index: 1,
          usable: true,
          claim: 'In 1854 John Snow mapped cholera deaths around Broad Street in Soho, London, tracing the cluster to a public water pump whose handle the parish board then removed.',
        }],
      }),
      checkBatch: async (claims) => claims.map(() => ({ verdict: 'true', why: 'known' })),
    })
    expect(out.claims).toHaveLength(2)
    expect(out.sources).toEqual([{
      title: '1854 Broad Street cholera outbreak',
      url: 'https://en.wikipedia.org/wiki/1854_Broad_Street_cholera_outbreak',
      stance: 'remove the source',
    }])
    expect(trace.some(t => t.startsWith('wiki ok:'))).toBe(true)
  })
})
