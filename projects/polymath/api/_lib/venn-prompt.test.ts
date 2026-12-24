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

describe('the thread prompt (20 Dec 2026)', () => {
  const thread: Recipe = {
    anchor_id: 'book', anchor_title: 'Going Analogue', problem: 'Rewriting every line', far: null, field: null, format: 'thread',
    thread: {
      pool: 'old', at: '2026-12-20T00:00:00Z', question: 'When is leaving something out finishing it?',
      trigger: { kind: 'memory', id: 'n1', title: 'Border', said: 'I keep leaving the border off.', month: 'March 2026' },
      links: [
        { kind: 'list_item', id: 'l1', title: 'Sans Soleil', said: 'Added to their "Films" list, 5 stars.', month: 'May 2026' },
        { kind: 'project', id: 'p1', title: 'Quilt', said: 'A quilt in forty squares.', month: '' },
      ],
      outside: ['In 1854 John Snow mapped cholera deaths on Broad Street in London and traced them to one pump.', 'Another checked case about a bridge in 1940 in Washington.'],
    },
  }
  it('gives the source, what it links to, the guess and both checked cases', () => {
    const p = buildVennPrompt('venn', 'quick', corpus, null, thread)
    expect(p).toContain('SOURCE, a note (March 2026): "I keep leaving the border off."')
    expect(p).toContain('LINKED 1, on their lists (May 2026): Sans Soleil')
    expect(p).toContain('LINKED 2, a project of theirs: Quilt')
    expect(p).toContain('When is leaving something out finishing it?')
    expect(p).toContain('OUTSIDE MATERIAL (each paragraph was checked on the web')
    expect(p).toContain('1. In 1854 John Snow')
    expect(p).toContain('"outside_facts"')
    expect(p).toContain('4-minute')
    expect(p).toContain('about 620 words')
    expect(p).toContain('tried on "Going Analogue"')
  })
  it('has no second-topic rule from the old format and no single outside fact field', () => {
    const p = buildVennPrompt('venn', 'quick', corpus, null, thread)
    expect(p).not.toContain('Only two things are in it')
    expect(p).not.toContain('"outside_fact":')
    expect(p).not.toContain('Bring in ONE real, well-known practice')
  })
  it('with nothing outside, says so and shortens the episode', () => {
    const p = buildVennPrompt('venn', 'quick', corpus, null, { ...thread, thread: { ...thread.thread!, outside: [] } })
    expect(p).toContain('OUTSIDE MATERIAL: none this time')
    expect(p).toContain('about 380 words')
  })
  it('keeps the old format as it was', () => {
    const p = buildVennPrompt('venn', 'quick', corpus, null, recipe)
    expect(p).toContain('Only two things are in it')
    expect(p).toContain('"outside_fact":')
  })
})

describe('0-project episode prompt', () => {
  const zeroCorpus: CorpusBundle = {
    focusProjects: [], otherProjects: [],
    recentNotes: [{ title: 'Rain on bus glass', body: 'Streetlights blur through wet glass in a way I want to keep.', created_at: '2026-12-19T21:15:00Z' }],
    olderNotes: [], taste: ['Sans Soleil (5★)'], reading: [], pastEpisodes: [],
    making: [], liveId: null, farPool: [], books: [], patterns: [], pastRecipes: [], lastTry: null,
  }
  const zeroRecipe: Recipe = {
    anchor_id: null, anchor_title: null, problem: null,
    far: null, field: 'optics', format: 'story',
  }
  it('never demands a stuck project and gives a 10-minute concrete creative takeaway', () => {
    const p = buildVennPrompt('venn', 'quick', zeroCorpus, null, zeroRecipe)
    expect(p).not.toContain('what they are making and where it is stuck')
    expect(p).toContain('concrete thing in their note or favourite')
    expect(p).toContain('make or try in 10 minutes')
    expect(p).toContain('never like homework')
  })
  it('steers 0-project takeaways toward zero-setup mediums and bans unmentioned studio crafts', () => {
    const p = buildVennPrompt('venn', 'quick', zeroCorpus, null, zeroRecipe)
    expect(p).toContain('zero-setup medium doable on a walk, train, or sofa')
    expect(p).toContain('60-second voice note/story')
    expect(p).toContain('one phone photo')
    expect(p).toContain('3 sentences or a short list of questions')
    expect(p).toContain('3-item curation')
    expect(p).toContain('Do NOT suggest studio crafts')
    const active = buildVennPrompt('venn', 'quick', corpus, null, recipe)
    expect(active).not.toContain('Do NOT suggest studio crafts')
    expect(active).toContain('done ON "Going Analogue"')
  })
})

describe('project deep-dive with Living Dossier', () => {
  it('opens on the named Taste DNA touchstone and avoids homework on 0-piece projects', () => {
    const dossierCorpus: CorpusBundle = {
      ...corpus,
      focusProjects: [{
        id: 'petrol',
        title: 'Scenic Petrol Stations',
        stage: 'active',
        description: 'Rural roadside stations',
        waiting: null,
        lastCloseout: null,
        pieces: [],
        dossier: {
          vision: 'Independent rural petrol stations framed by mountains.',
          tension: 'Photo zine vs quiet phone album.',
          taste_anchors: ['Ed Ruscha', 'Stephen Shore'],
          anti_goals: ['glossy travel photography'],
          updated_at: '2026-12-24T00:00:00Z',
        },
      }],
    }
    const p = buildVennPrompt('project', 'quick', dossierCorpus, null, {
      ...recipe,
      anchor_id: 'petrol',
      anchor_title: 'Scenic Petrol Stations',
    })
    expect(p).toContain('CREATIVE LINEAGE LENS')
    expect(p).toContain('Ed Ruscha, Stephen Shore')
    expect(p).toContain("COLD OPEN ON THE TOUCHSTONE'S CRAFT MOVE")
    expect(p).toContain('NEVER studio homework, printing')
  })
})
