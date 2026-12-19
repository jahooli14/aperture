import { describe, expect, it } from 'vitest'
import { buildVennPrompt, formatLens, recipeBlock } from './venn-prompt'
import type { CorpusBundle } from './venn-corpus'
import type { Recipe } from './venn-recipe'

const corpus: CorpusBundle = {
  focusProjects: [], otherProjects: [], recentNotes: [], olderNotes: [], taste: [], reading: [], pastEpisodes: [],
  making: [{ id: 'book', title: 'Going Analogue', description: 'A novel', lastSaid: 'Rewriting every line', made: null }],
  liveId: 'book', farPool: [], books: [], patterns: [], pastRecipes: [], lastTry: null,
}
const recipe: Recipe = {
  anchor_id: 'book', anchor_title: 'Going Analogue', problem: 'Rewriting every line',
  far: { kind: 'line', text: 'Memory and forgetting' }, field: 'aviation', format: 'question',
}

describe('the podcast prompt', () => {
  it('carries the picked project, problem and field, and no side thing', () => {
    const p = buildVennPrompt('venn', 'quick', corpus, null, recipe)
    expect(p).toContain('THE PROJECT: "Going Analogue"')
    expect(p).toContain('"Rewriting every line"')
    expect(p).not.toContain('Memory and forgetting')
    expect(p).toContain('ONE THREAD, START TO FINISH')
    expect(p).not.toContain('any listener could try on their own thing')
    expect(p).toContain('from AVIATION')
    expect(p).toContain('done ON "Going Analogue"')
  })
  it('offers three fields and lets the draft pick the truest fit', () => {
    const p = buildVennPrompt('venn', 'quick', corpus, null, { ...recipe, fields: ['aviation', 'law and courts', 'astronomy'] })
    expect(p).toContain('ONE OF: aviation; law and courts; astronomy')
  })
  it('no longer plants the old rut in its own examples', () => {
    const p = buildVennPrompt('venn', 'quick', corpus, null, recipe).toLowerCase()
    for (const w of ['container', 'registrar', 'saville', 'petrol station', 'qr code']) expect(p).not.toContain(w)
  })
  it('opens on how the last try went only when they said', () => {
    expect(recipeBlock(null, null)).toBe('')
    const b = recipeBlock(recipe, { carry: 'Cut chapter two', project: 'Going Analogue', said: 'Cut it to half' })
    expect(b).toContain('Afterwards they said: "Cut it to half"')
  })
  it('a story runs long and a book is taken seriously', () => {
    expect(formatLens({ ...recipe, format: 'story' })).toMatch(/TOLD IN FULL/)
    expect(formatLens({ ...recipe, format: 'book', field: null, far: { kind: 'list', text: "Cat's cradle" } })).toContain("Cat's cradle")
  })
})

describe('the pattern episode', () => {
  const pattern: Recipe = {
    ...recipe, far: null, format: 'pattern', field: 'aviation', fields: ['aviation', 'law and courts', 'astronomy'],
    pattern: { name: 'You end things on a quiet note', evidence: ['"Mix 6 outro" (Mar 2026)', '"Chapter 1 ending" (Apr 2026)', '"Stripe 3" (May 2026)'] },
  }
  it('tells them what they keep doing, from real captures only', () => {
    const p = buildVennPrompt('venn', 'quick', corpus, null, pattern)
    expect(p).toContain('You end things on a quiet note')
    expect(p).toContain('"Chapter 1 ending" (Apr 2026)')
    expect(p).toContain('Never say why they do it or what they feel')
    expect(p).toContain('PUT THEM SIDE BY SIDE')
    expect(p).toContain('READ BACK ONLY IN THE OPENING')
  })
  it('asks the outside case to repeat like the pattern, and checks it like any fact', () => {
    expect(formatLens(pattern)).toContain('same habit')
    expect(formatLens(pattern)).toContain('checked')
  })
  it('adds no pattern lines to an ordinary episode', () => {
    expect(buildVennPrompt('venn', 'quick', corpus, null, recipe)).not.toContain('THE PATTERN')
  })
})
