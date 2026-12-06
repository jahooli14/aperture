import { describe, expect, it } from 'vitest'
import { buildCallbacks } from './callbacks'
import type { Line, StoryIndex } from './types'

function line(position: number, body: string): Line {
  return {
    id: `l-${position}`,
    author_id: 'dan',
    display_name: 'Dan',
    body,
    position,
    created_at: '2026-12-01T10:00:00Z',
    chapter_title: null,
  }
}

describe('buildCallbacks', () => {
  it('ranks longest-unseen characters, threads, and places first with their exact last line', () => {
    const lines = [
      line(1, 'Rod dropped the peanut on the platform.'),
      line(10, 'They reached Rome by dusk.'),
      line(28, 'Still raining in the café.'),
      line(30, 'She checked her watch.'),
    ]
    const index: StoryIndex = {
      people: [
        { name: 'Rod', note: 'Lost his luggage at the station.', lines: [1], trail: { count: 1, last: 1, ago: 29, chapters: [] } },
        { name: 'She', note: 'Watching the clock.', lines: [30], trail: { count: 1, last: 30, ago: 0, chapters: [] } },
      ],
      places: [
        { name: 'Rome', note: 'Arrived at dusk.', lines: [10], trail: { count: 1, last: 10, ago: 20, chapters: [] } },
      ],
      threads: [
        { name: 'The peanut', note: 'Dropped on the platform.', lines: [1], trail: { count: 1, last: 1, ago: 29, chapters: [] } },
      ],
    }

    const result = buildCallbacks({ index, quietAfter: 12, lines })
    expect(result.map((c) => c.name)).toEqual(['Rod', 'The peanut', 'Rome'])
    expect(result[0].isQuiet).toBe(true)
    expect(result[0].lastLine?.body).toBe('Rod dropped the peanut on the platform.')
  })

  it('returns empty when index is absent', () => {
    expect(buildCallbacks({ index: null, lines: [line(1, 'Hi')] })).toEqual([])
  })
})
