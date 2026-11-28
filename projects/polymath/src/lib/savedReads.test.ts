import { describe, it, expect } from 'vitest'
import { savedToRead, isGood, readMeta, hostOf } from './savedReads'

const a = (over: Record<string, unknown>) => ({
  status: 'unread', resonance: null, tags: [], created_at: '2026-11-26T10:00:00Z',
  url: 'https://www.longreads.com/x', source: null, read_time_minutes: null, ...over,
}) as never

describe('savedToRead', () => {
  it('keeps what you chose and has no verdict, newest first', () => {
    const list = savedToRead([
      a({ id: 'old', created_at: '2026-11-01T00:00:00Z' }),
      a({ id: 'new', created_at: '2026-11-27T00:00:00Z' }),
    ])
    expect(list.map((x: { id?: string }) => x.id)).toEqual(['new', 'old'])
  })
  it('drops archived and voted ones', () => {
    expect(savedToRead([a({ status: 'archived' }), a({ resonance: 'good' }), a({ resonance: 'not_for_me' })])).toHaveLength(0)
  })
  it('drops an old feed row that was never opened, keeps one that was', () => {
    expect(savedToRead([a({ tags: ['rss'] })])).toHaveLength(0)
    expect(savedToRead([a({ tags: ['rss'], status: 'reading' })])).toHaveLength(1)
  })
})

describe('isGood / readMeta / hostOf', () => {
  it('reads the vote', () => {
    expect(isGood({ resonance: 'good' })).toBe(true)
    expect(isGood({ resonance: null })).toBe(false)
  })
  it('says where it is from and how long, or when it was saved', () => {
    expect(readMeta(a({ read_time_minutes: 6 }))).toBe('longreads.com · 6 min')
    expect(readMeta(a({ url: 'nonsense', created_at: '2026-11-26T10:00:00Z' }))).toBe('Saved 26 Nov')
  })
  it('strips www', () => {
    expect(hostOf('https://www.a.com/b')).toBe('a.com')
  })
})
