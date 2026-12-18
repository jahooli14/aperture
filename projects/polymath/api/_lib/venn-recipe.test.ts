import { describe, expect, it } from 'vitest'
import { eligibleFields, freshPatterns, pickAnchor, pickFar, pickFormat, pickRecipe, varietyReport, NOT_THE_WORK, type PastRecipe } from './venn-recipe'

const making = [
  { id: 'book', title: 'Going Analogue' },
  { id: 'mix', title: 'Zebra Crossing — Stripes' },
  { id: 'petrol', title: 'Documenting Scenic Petrol Station Aesthetics' },
]
const on = (...ids: (string | null)[]): PastRecipe[] => ids.map(anchor_id => ({ anchor_id }))

describe('pickAnchor', () => {
  it('goes to the project on Today when the last episode was not about it', () => {
    expect(pickAnchor(making, 'book', [])!.id).toBe('book')
    expect(pickAnchor(making, 'book', on('mix', 'book'))!.id).toBe('book')
  })
  it('never picks the same project twice in a row', () => {
    expect(pickAnchor(making, 'book', on('book'))!.id).not.toBe('book')
  })
  it('after Today, takes the one used least recently', () => {
    expect(pickAnchor(making, 'book', on('book', 'mix', 'book'))!.id).toBe('petrol')
  })
  it('caps any project at 3 in 8', () => {
    expect(pickAnchor(making, 'book', on('mix', 'book', 'petrol', 'book', 'mix', 'book'))!.id).not.toBe('book')
  })
  it('with one project, still picks it', () => {
    expect(pickAnchor([making[0]], 'book', on('book'))!.id).toBe('book')
    expect(pickAnchor([], 'book', [])).toBeNull()
  })
})

describe('eligibleFields', () => {
  it('leaves out the project’s own medium, on whole words only', () => {
    expect(eligibleFields('Sandwich book: a recipe a day', [])).not.toContain('restaurant kitchens')
    expect(eligibleFields('Start the novel again', [])).toContain('astronomy')
  })
  it('leaves out the last four fields used', () => {
    const past = ['astronomy', 'aviation', 'mathematics', 'law and courts'].map(field => ({ field }))
    const fields = eligibleFields('Going Analogue', past)
    for (const f of ['astronomy', 'aviation', 'mathematics', 'law and courts']) expect(fields).not.toContain(f)
    expect(fields.length).toBeGreaterThan(5)
  })
})

describe('pickFar', () => {
  const pool = [
    { kind: 'line' as const, text: 'Memory and forgetting' },
    { kind: 'list' as const, text: "Cat's cradle (on their \"Books to read\" list)" },
    { kind: 'note' as const, text: '"Dream doors": a door that opens onto the same room' },
  ]
  it('rotates to the kind used least lately', () => {
    const past: PastRecipe[] = [{ far: pool[0] }, { far: pool[1] }]
    expect(pickFar(pool, past, () => 0)!.kind).toBe('note')
  })
  it('never brings back one used lately while another is left', () => {
    const past: PastRecipe[] = [{ far: { kind: 'note', text: pool[2].text } }]
    expect(pickFar([pool[2], { kind: 'note', text: '"Other": x' }], past, () => 0)!.text).toBe('"Other": x')
  })
})

describe('pickFormat', () => {
  it('rotates formats, and only offers a book when there is one', () => {
    expect(pickFormat([], false)).toBe('question')
    expect(pickFormat([], false, true)).toBe('pattern')
    expect(pickFormat([{ format: 'question' }], false)).toBe('story')
    expect(pickFormat([{ format: 'story' }, { format: 'question' }], true)).toBe('book')
    expect(pickFormat([{ format: 'story' }, { format: 'question' }], false)).toBe('question')
  })
})

describe('pickRecipe', () => {
  const input = {
    making: making.map(p => ({ ...p, description: '', lastSaid: p.id === 'book' ? 'Rewriting every line so it stops sounding like AI' : null })),
    liveId: 'book',
    farPool: [{ kind: 'line' as const, text: 'Memory and forgetting' }],
    books: ["Cat's cradle"],
    past: [] as PastRecipe[],
  }
  it('carries the anchor’s own last words as the problem', () => {
    const r = pickRecipe(input, () => 0)
    expect(r).toMatchObject({ anchor_id: 'book', problem: 'Rewriting every line so it stops sounding like AI', format: 'question' })
    expect(r.field).toBeTruthy()
  })
  it('a book episode uses the book as the lens, with no far field', () => {
    const r = pickRecipe({ ...input, past: [{ format: 'story' }, { format: 'question' }] }, () => 0)
    expect(r).toMatchObject({ format: 'book', field: null, far: { kind: 'list', text: "Cat's cradle" } })
  })
  it('an episode asked for about one project stays on it', () => {
    expect(pickRecipe({ ...input, forcedAnchorId: 'mix' }).anchor_id).toBe('mix')
  })
})

describe('varietyReport', () => {
  it('flags eight episodes on few lenses or one project', () => {
    const samey = Array.from({ length: 8 }, () => ({ anchor_title: 'Going Analogue', field: 'aviation' }))
    expect(varietyReport(samey).ok).toBe(false)
    const varied = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((f, i) => ({ anchor_title: `P${i % 4}`, field: f }))
    expect(varietyReport(varied)).toMatchObject({ ok: true })
  })
})

describe('NOT_THE_WORK', () => {
  it('is the app itself, not a project with the word in it', () => {
    expect(NOT_THE_WORK.test('Aperture')).toBe(true)
    expect(NOT_THE_WORK.test('Aperture priority photos')).toBe(false)
  })
})

describe('pattern episodes', () => {
  const pat = {
    name: 'You end the thing on a quiet note',
    evidence: ['"Mix 6 outro" (Mar 2026)', '"Chapter 1 ending" (Apr 2026)', '"Stripe 3" (May 2026)'],
    project_ids: ['mix'],
  }
  const input = {
    making: making.map(p => ({ ...p, description: '', lastSaid: null })),
    liveId: 'book', farPool: [], books: [], past: [] as PastRecipe[], patterns: [pat],
  }
  it('is told first when a pattern is ready, and lands on the project it shows up in', () => {
    const r = pickRecipe(input, () => 0)
    expect(r.format).toBe('pattern')
    expect(r.anchor_id).toBe('mix')
    expect(r.pattern).toEqual({ name: pat.name, evidence: pat.evidence })
    expect(r.far).toBeNull()
  })
  it('needs three real captures and a project being made', () => {
    expect(freshPatterns([{ ...pat, evidence: pat.evidence.slice(0, 2) }], [])).toHaveLength(0)
    expect(freshPatterns([{ ...pat, project_ids: [] }], [])).toHaveLength(0)
  })
  it('never tells the same pattern twice in a row', () => {
    expect(freshPatterns([pat], [{ pattern: { name: pat.name } }])).toHaveLength(0)
    expect(pickRecipe({ ...input, past: [{ format: 'pattern', pattern: { name: pat.name } }] }, () => 0).format).not.toBe('pattern')
  })
  it('falls back to a plain episode when asked about a project the pattern misses', () => {
    const r = pickRecipe({ ...input, forcedAnchorId: 'petrol' }, () => 0)
    expect(r.format).not.toBe('pattern')
    expect(r.anchor_id).toBe('petrol')
  })
})
