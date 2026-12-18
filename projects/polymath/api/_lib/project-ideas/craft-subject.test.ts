import { describe, it, expect } from 'vitest'
import { antiPattern, madeLine, buildCraftIdeaPrompt, craftsFrom, parseCraftIdea, pickCraftPairs, subjectsFrom, type CraftProject } from './craft-subject'
import type { GatherResult } from './types'

const NOW = Date.parse('2026-12-17T12:00:00Z')
const proj = (over: Partial<CraftProject>): CraftProject => ({
  id: 'p', title: 'Abstract Art', description: null, status: 'active', stage: 'active', appSuggested: false, pieces: 0, ...over,
})

function gather(over: Partial<GatherResult> = {}): GatherResult {
  return {
    memories: [], list_items: [], active_projects: [], dormant_projects: [], reading: [], highlights: [],
    prior_suggestions: [], ie_ideas: [], prior_ideas: { saved: [], rejected: [], built: [] },
    recent_seed_pairs: [], recent_titles: [], recent_centre_ids: [], blocked_project_ids: [], recently_mined: [],
    total_signal_count: 0, ...over,
  }
}
const note = (id: string, body: string, over: Record<string, unknown> = {}) =>
  ({ id, title: null, body, themes: [], memory_type: null, created_at: '2026-09-20T10:00:00Z', ...over })

describe('craftsFrom', () => {
  it('keeps what they make things in, most made first', () => {
    const crafts = craftsFrom([
      proj({ id: 'mix', title: 'Zebra Crossing — Stripes', pieces: 8, stage: 'active' }),
      proj({ id: 'art', title: 'Abstract Art', pieces: 27, stage: 'active' }),
      proj({ id: 'book', title: 'Going Analogue', pieces: 0, stage: 'active' }),
    ])
    expect(crafts.map(c => c.project_id)).toEqual(['art', 'mix', 'book'])
  })

  it('drops the app, software, app-suggested ideas and plans with nothing made', () => {
    const crafts = craftsFrom([
      proj({ id: 'a', title: 'Aperture', pieces: 3 }),
      proj({ id: 'b', title: 'Sonically sound', description: 'Website where you plan a DJ set', pieces: 1 }),
      proj({ id: 'c', title: 'Logic Pro drum loop batch', appSuggested: true, pieces: 2 }),
      proj({ id: 'd', title: 'Willow tree table', stage: 'build', pieces: 0 }),
      proj({ id: 'e', title: 'Old mixes', status: 'abandoned', pieces: 5 }),
    ])
    expect(crafts).toEqual([])
  })
})

describe('subjectsFrom', () => {
  it('takes unfiled notes, loved list items and good reads, not used ones', () => {
    const g = gather({
      memories: [
        note('snow', 'We just came back from Austria and scenery like that has really inspired some new paintings'),
        note('dog', 'The bit referencing the dog, I need to make sure that holds throughout the book', { filed: true }),
        note('short', 'Mouses are really good.'),
        note('app', 'I think the habit app needs a redesign so I open it every single day', { themes: ['app development'] }),
        note('used', 'I thought about doing some spoken word lyrics over the top of a beat'),
        note('old', 'Something from long ago that is still a full sentence of words', { created_at: '2025-06-01T00:00:00Z' }),
      ],
      list_items: [
        { id: 'algernon', content: 'Flowers for Algernon', list_type: 'book', list_title: null, status: 'completed', created_at: '2026-10-01T00:00:00Z', reaction: null, user_rating: 5 },
        { id: 'meh', content: 'Some film', list_type: 'film', list_title: null, status: 'active', created_at: '2026-10-01T00:00:00Z', reaction: null, user_rating: 2 },
      ],
      reading: [{ id: 'r1', title: 'Why dazzle worked', excerpt: null, source: null, created_at: '2026-11-01T00:00:00Z', resonance: 'good' }],
      used_source_ids: ['used'],
    })
    expect(subjectsFrom(g, NOW).map(s => s.id)).toEqual(['snow', 'algernon', 'r1'])
  })
})

describe('pickCraftPairs', () => {
  const crafts = craftsFrom([proj({ id: 'art', pieces: 27 }), proj({ id: 'mix', title: 'Stripes', pieces: 8 })])
  const subjects = ['a', 'b', 'c', 'd'].map(id => ({ kind: 'memory' as const, id, label: id, date: '2026-09-01', text: id }))

  it('one craft, three different subjects', () => {
    const pairs = pickCraftPairs(crafts, subjects, 3, () => 0.1)
    expect(new Set(pairs.map(p => p.craft.project_id)).size).toBe(1)
    expect(new Set(pairs.map(p => p.subject.id)).size).toBe(3)
  })

  it('a craft the last ideas used sits out while another is there', () => {
    for (const r of [0, 0.3, 0.6, 0.99]) {
      expect(pickCraftPairs(crafts, subjects, 3, () => r, new Set(['art']))[0].craft.project_id).toBe('mix')
    }
    expect(pickCraftPairs(crafts.slice(0, 1), subjects, 3, () => 0.5, new Set(['art']))[0].craft.project_id).toBe('art')
  })

  it('nothing to pair, nothing picked', () => {
    expect(pickCraftPairs([], subjects)).toEqual([])
    expect(pickCraftPairs(crafts, [])).toEqual([])
  })
})

describe('antiPattern', () => {
  it('catches what the owner turned down', () => {
    expect(antiPattern('A tiny web app that tracks every stencil spray')).toBe('software')
    expect(antiPattern('A wooden box that plays a synth loop when you tilt water in a tube')).toBe('contraption')
    expect(antiPattern('A zine exploring memory')).toBe('cliché format')
    expect(antiPattern('Paint three small canvases of the Austrian snow')).toBeNull()
    expect(antiPattern('Make a mix that follows the curve of Flowers for Algernon')).toBeNull()
  })
})

describe('madeLine', () => {
  it('says what was made in their word', () => {
    expect(madeLine({ pieces: 8, unit: 'mix' })).toBe('8 mixes made')
    expect(madeLine({ pieces: 27, unit: 'painting' })).toBe('27 paintings made')
    expect(madeLine({ pieces: 1, unit: null })).toBe('1 piece made')
    expect(madeLine({ pieces: 0, unit: 'chapter' })).toBe('being made now')
  })
})

describe('parseCraftIdea', () => {
  const pairs = pickCraftPairs(
    craftsFrom([proj({ id: 'mix', title: 'Zebra Crossing — Stripes', pieces: 8, unit: 'mix' })]),
    [{ kind: 'memory', id: 'm1', label: 'Austria', date: '2026-09-20T10:00:00Z', text: 'So we just come back from Austria. Scenery like that has really inspired some new paintings.' }],
    1, () => 0,
  )
  const answer = (o: Record<string, unknown>) => JSON.stringify({ pair: 0, title: 'Snow light mix', pitch: 'A mix that starts bright and thins out. Done when it plays end to end.', next_step: 'Pull ten tracks into a new crate.', ...o })

  it('builds the evidence and the why in code, with a checked quote', () => {
    const { idea } = parseCraftIdea(answer({ quote: 'Scenery like that has really inspired some new paintings' }), pairs)
    expect(idea?.why_now).toBe('A one-off in the same craft as Zebra Crossing — Stripes. On 20 September you said: “Scenery like that has really inspired some new paintings”')
    expect(idea?.evidence.map(e => e.source_id)).toEqual(['mix', 'm1'])
    expect(idea?.evidence[0].excerpt).toBe('8 mixes made')
    expect(idea?.seed_pair).toEqual({ centre_kind: 'project_active', centre_id: 'mix', arrival_kind: 'memory', arrival_id: 'm1' })
  })

  it('a quote that is not in the subject is replaced by its own first sentence', () => {
    const { idea } = parseCraftIdea(answer({ quote: 'the snow was blinding white on the alps' }), pairs)
    expect(idea?.why_now).toContain('“So we just come back from Austria.”')
  })

  it('drops software, contraptions, missing fields and unknown pairs', () => {
    expect(parseCraftIdea(answer({ title: 'Snow app', pitch: 'A web app that logs snow.' }), pairs).idea).toBeNull()
    expect(parseCraftIdea(answer({ pair: 4 }), pairs).idea).toBeNull()
    expect(parseCraftIdea(answer({ next_step: '' }), pairs).idea).toBeNull()
    expect(parseCraftIdea('not json', pairs).idea).toBeNull()
  })

  it('the prompt names the craft once and numbers the subjects', () => {
    const prompt = buildCraftIdeaPrompt(pairs, gather(), 'PLAIN', null)
    expect(prompt).toContain('THE CRAFT: "Zebra Crossing — Stripes"')
    expect(prompt).toContain('  0. (they said, 20 September)')
    expect(prompt).toContain('Never switch medium')
  })
})

describe('work on what they already have', () => {
  it('is not a new thing', () => {
    expect(antiPattern('Rewrite one manuscript page without checking notes')).toBe('work on what they already have')
    expect(antiPattern('Make mix nine in the series')).toBe('work on what they already have')
    expect(antiPattern('Write a short chapter set in Salzburg')).toBeNull()
  })

  it('"none of these fit" is an answer, not an error', () => {
    const pairs = pickCraftPairs(craftsFrom([proj({ id: 'art', pieces: 2 })]), [{ kind: 'memory', id: 'm', label: 'm', date: '2026-01-01', text: 'x' }], 1, () => 0)
    expect(parseCraftIdea('{"pair": null}', pairs).why).toBe('none of these subjects fit')
  })
})

describe('antiPattern: abstract borrowing (18 Dec 2026, real misses)', () => {
  it('drops a structure or number borrowed from a note', () => {
    expect(antiPattern('Paint three canvases using only the exact formation positions from the match')).toBe('abstract')
    expect(antiPattern('Paint one canvas using the exact shape of the time Oscar is asleep on you')).toBe('abstract')
    expect(antiPattern('Arrange the next four station photos in that exact sequence')).toBe('abstract')
    expect(antiPattern('Take the idea of coming full circle from your weekend in Lewis')).toBe('abstract')
  })
  it('keeps a piece that is simply of the thing', () => {
    expect(antiPattern('Photograph a petrol station against the scenery in Lewis')).toBeNull()
    expect(antiPattern('A painting of dazzle camouflage on ships, black and white blocks')).toBeNull()
    expect(antiPattern('A 30-minute mix of Austrian electronic music and Salzburg classical pieces')).toBeNull()
  })
})
