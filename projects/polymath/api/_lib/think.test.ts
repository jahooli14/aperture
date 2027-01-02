import { describe, it, expect } from 'vitest'
import { routeForRow, resolveThinkSources, buildThinkPrompt } from './think.js'
import type { Corpus, CorpusRow } from './mull-corpus.js'

const makeRow = (over: Partial<CorpusRow> & { ref: string }): CorpusRow => ({
  kind: 'memory',
  id: `id-${over.ref}`,
  captureId: `cap-${over.ref}`,
  projectId: null,
  title: `Title ${over.ref}`,
  text: `Body for ${over.ref}`,
  meta: '1 Jan 2027',
  ...over,
})

function makeCorpus(rows: CorpusRow[]): Corpus {
  return {
    rows,
    byRef: new Map(rows.map(r => [r.ref, r])),
    projectIdByTitle: new Map(rows.filter(r => r.kind === 'project').map(r => [r.title.toLowerCase(), r.id])),
    text: rows.map(r => `[${r.ref}] ${r.title}: ${r.text}`).join('\n'),
  }
}

describe('think: routeForRow', () => {
  it('maps every corpus kind to its clickable in-app route', () => {
    expect(routeForRow(makeRow({ ref: 'P1', kind: 'project', id: 'proj-1' }))).toBe('/projects/proj-1')
    expect(routeForRow(makeRow({ ref: 'N1', kind: 'memory', captureId: 'mem-1' }))).toBe('/memories?id=mem-1')
    expect(routeForRow(makeRow({ ref: 'F1', kind: 'fragment', captureId: 'mem-2' }))).toBe('/memories?id=mem-2')
    expect(routeForRow(makeRow({ ref: 'A1', kind: 'article', id: 'art-1' }))).toBe('/reading/art-1')
    expect(routeForRow(makeRow({ ref: 'L1', kind: 'list_item', id: 'item-1' }))).toBe('/lists')
  })
})

describe('think: resolveThinkSources', () => {
  const rows = [
    makeRow({ ref: 'P1', kind: 'project', id: 'p1', captureId: 'p1', title: 'Going Analogue' }),
    makeRow({ ref: 'N1', kind: 'memory', id: 'm1', captureId: 'm1', title: 'One take recording' }),
    makeRow({ ref: 'F1', kind: 'fragment', id: 'f1', captureId: 'm1', title: 'Same capture fragment' }),
    makeRow({ ref: 'L1', kind: 'list_item', id: 'l1', captureId: 'l1', title: 'Films to watch', text: 'Stalker (Tarkovsky)', userRating: 5 }),
  ]
  const corpus = makeCorpus(rows)

  it('resolves valid refs, prefers item text for list_item, ignores hallucinated refs, and dedupes by captureId', () => {
    const out = resolveThinkSources(['[P1]', 'n1', 'F1', 'L1', 'Z99', 123], corpus)
    expect(out.map(s => s.ref)).toEqual(['P1', 'N1', 'L1'])
    expect(out[0]).toMatchObject({ kind: 'project', title: 'Going Analogue', to: '/projects/p1' })
    expect(out[1]).toMatchObject({ kind: 'memory', title: 'One take recording', to: '/memories?id=m1' })
    expect(out[2]).toMatchObject({ kind: 'list_item', title: 'Stalker (Tarkovsky)', to: '/lists' })
  })
})

describe('think: buildThinkPrompt', () => {
  it('includes anchor project, seed provocation, history, 5-star taste signals, and single-angle rule', () => {
    const p1 = makeRow({ ref: 'P1', kind: 'project', id: 'p1', captureId: 'p1', title: 'Going Analogue', text: 'A novel about an insomniac.' })
    const l1 = makeRow({ ref: 'L1', kind: 'list_item', id: 'l1', captureId: 'l1', title: 'Films to watch', text: 'Stalker', userRating: 5 })
    const corpus = makeCorpus([p1, l1])

    const prompt = buildThinkPrompt({
      corpus,
      portrait: { lines: [{ name: 'Constraint as craft', rows: [] }], generatedAt: '2027-01-01' } as never,
      message: 'Where is chapter two going wrong?',
      history: [{ role: 'user', content: 'Let us talk about chapter two' }],
      anchorProject: p1,
      seedText: 'What if you cut every explanation of why he sleeps?',
    })

    expect(prompt).toContain('ONE ANGLE ONLY')
    expect(prompt).toContain('ANCHOR PROJECT FOR THIS SESSION')
    expect(prompt).toContain('Going Analogue')
    expect(prompt).toContain('PROVOCATION THEY ARE RIFFING ON')
    expect(prompt).toContain('What if you cut every explanation of why he sleeps?')
    expect(prompt).toContain('HIGH-SIGNAL TASTE')
    expect(prompt).toContain('Constraint as craft')
    expect(prompt).toContain('Where is chapter two going wrong?')
    expect(prompt).toContain('"citedRefs"')
    expect(prompt).toContain('"saveDraft"')
  })
})
