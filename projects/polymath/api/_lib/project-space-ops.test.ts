import { describe, it, expect } from 'vitest'
import { extractLinks, domainOf, wordsOf, toSpaceNote, mergeNotes, PHOTO_ONLY_BODY } from './project-space-ops'

describe('extractLinks', () => {
  it('finds https links once each, without trailing punctuation', () => {
    expect(extractLinks('See https://example.com/a. And https://example.com/a, again (https://x.org/b)')).toEqual([
      'https://example.com/a', 'https://x.org/b',
    ])
  })
  it('skips plain http and empty text', () => {
    expect(extractLinks('http://old.example.com')).toEqual([])
    expect(extractLinks(null)).toEqual([])
  })
})

describe('domainOf', () => {
  it('drops www', () => expect(domainOf('https://www.bbc.co.uk/news')).toBe('bbc.co.uk'))
  it('is empty for junk', () => expect(domainOf('not a url')).toBe(''))
})

describe('wordsOf', () => {
  it('takes the links out', () => expect(wordsOf('Love this house\nhttps://example.com/house')).toBe('Love this house'))
  it('drops the photo placeholder', () => expect(wordsOf(PHOTO_ONLY_BODY)).toBe(''))
})

describe('toSpaceNote', () => {
  it('keeps the title a link was saved with', () => {
    const n = toSpaceNote({
      id: 'm1', body: 'https://example.com/house', created_at: '2026-11-01T00:00:00Z',
      source_reference: { type: 'project', id: 'p1', url: 'https://example.com/house', title: 'A house of memories' },
    })
    expect(n.text).toBe('')
    expect(n.links).toEqual([{ url: 'https://example.com/house', domain: 'example.com', title: 'A house of memories' }])
  })
  it('marks voice notes and keeps photos', () => {
    const n = toSpaceNote({ id: 'm2', body: 'The stairs creak', orig_transcript: 'the stairs creak', image_urls: ['https://x/1.jpg'], created_at: '2026-11-01T00:00:00Z' })
    expect(n.voice).toBe(true)
    expect(n.images).toEqual(['https://x/1.jpg'])
  })
})

describe('mergeNotes', () => {
  it('dedupes across sources and sorts newest first', () => {
    const a = { id: 'a', body: 'older', created_at: '2026-01-01T00:00:00Z' }
    const b = { id: 'b', body: 'newer', created_at: '2026-06-01T00:00:00Z' }
    expect(mergeNotes([a], [b, a]).map(n => n.id)).toEqual(['b', 'a'])
  })
  it('drops notes with nothing to show', () => {
    expect(mergeNotes([{ id: 'x', body: '  ', created_at: '2026-01-01T00:00:00Z' }])).toEqual([])
  })
})

describe('toSpaceNote marks Updates', () => {
  it('flags a note saved by Update, and nothing else', () => {
    expect(toSpaceNote({ id: 'u', body: 'Shot No 5', audiopen_id: 'update_1_abc', created_at: '2026-12-01' }).update).toBe(true)
    expect(toSpaceNote({ id: 'n', body: 'A note', audiopen_id: 'capture_1', created_at: '2026-12-01' }).update).toBeUndefined()
  })
})
