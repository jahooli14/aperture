import { describe, it, expect } from 'vitest'
import { searchEpisodes } from './searchOffline'
import type { VennEpisode } from './vennPodcast'

function makeEp(overrides: Partial<VennEpisode> & { id: string }): VennEpisode {
  return {
    mode: 'venn',
    length: 'quick',
    status: 'ready',
    stage: null,
    title: 'Untitled',
    summary: null,
    threads: [],
    outside_lens: null,
    carry: null,
    project_id: null,
    prompt: null,
    seconds: 180,
    url: 'https://example.com/a.mp3',
    audio_expired: false,
    error: null,
    created_at: '2026-12-20T10:00:00Z',
    updated_at: '2026-12-20T10:00:00Z',
    ...overrides,
  }
}

describe('searchEpisodes', () => {
  it('matches ready episodes across title, summary, carry, and transcripts', () => {
    const eps: VennEpisode[] = [
      makeEp({
        id: 'ep-title',
        title: 'Why ceramics glaze fails in damp kilns',
        summary: 'A look at moisture and stoneware.',
        created_at: '2026-12-18T10:00:00Z',
      }),
      makeEp({
        id: 'ep-transcript',
        title: 'Morning walk notes',
        summary: 'General thoughts on pace.',
        script: {
          turns: [
            { speaker: 'Ana', line: 'That reminds me of Japanese woodblock registration.' },
            { speaker: 'Cal', line: 'Especially how damp kilns behave with stoneware.' },
          ],
        },
        created_at: '2026-12-19T10:00:00Z',
      }),
      makeEp({
        id: 'ep-making',
        status: 'making',
        title: 'Ceramics in progress',
      }),
    ]

    const hits = searchEpisodes(eps, 'damp kilns')
    expect(hits.map(h => h.id)).toEqual(['ep-title', 'ep-transcript'])
    expect(hits[0].type).toBe('episode')
    expect(hits[0].score).toBeGreaterThan(hits[1].score)
    expect(hits[1].description).toBe('Cal: Especially how damp kilns behave with stoneware.')
  })

  it('requires all query tokens to match and skips queries under 2 chars', () => {
    const eps = [
      makeEp({
        id: 'ep-1',
        title: 'Shipwright ribs',
        carry: 'Would you rather cut the joint by hand?',
      }),
    ]
    expect(searchEpisodes(eps, 's')).toEqual([])
    expect(searchEpisodes(eps, 'shipwright joint')).toHaveLength(1)
    expect(searchEpisodes(eps, 'shipwright synthesizer')).toEqual([])
  })
})
