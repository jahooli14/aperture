import { beforeEach, describe, expect, it } from 'vitest'
import { parseSignedUrl, rememberSignedUrl, resetSignedUrlCache, signedUrlLive, stableSignedUrl, stableSignedUrlsIn } from './signedUrlCache'

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
const signed = (path: string, expSec: number, tag = 'a') =>
  `https://x.supabase.co/storage/v1/object/sign/made/${path}?token=${b64({ alg: 'HS256' })}.${b64({ exp: expSec, url: path, n: tag })}.sig`

const NOW = 1_800_000_000_000
const inHours = (h: number) => Math.floor((NOW + h * 3600_000) / 1000)

describe('signedUrlCache', () => {
  beforeEach(() => resetSignedUrlCache())

  it('reads the bucket/path and expiry', () => {
    expect(parseSignedUrl(signed('u1/a.jpg', 100))).toEqual({ key: 'made/u1/a.jpg', exp: 100_000 })
    expect(parseSignedUrl('https://example.com/a.jpg')).toBeNull()
  })

  it('keeps the first URL for a file while it has life left', () => {
    const first = signed('u1/a.jpg', inHours(24), 'first')
    const second = signed('u1/a.jpg', inHours(24), 'second')
    expect(stableSignedUrl(first, NOW)).toBe(first)
    expect(stableSignedUrl(second, NOW)).toBe(first)
  })

  it('moves to the new URL once the held one is nearly out', () => {
    const first = signed('u1/a.jpg', inHours(0.2), 'first')
    const second = signed('u1/a.jpg', inHours(24), 'second')
    stableSignedUrl(first, NOW - 3600_000)
    expect(stableSignedUrl(second, NOW)).toBe(second)
  })

  it('a different file is never swapped', () => {
    const a = signed('u1/a.jpg', inHours(24))
    const b = signed('u1/b.jpg', inHours(24))
    stableSignedUrl(a, NOW)
    expect(stableSignedUrl(b, NOW)).toBe(b)
  })

  it('remember replaces the held URL (a cover rewritten in place)', () => {
    const first = signed('u1/c.png', inHours(24), 'first')
    const second = signed('u1/c.png', inHours(24), 'second')
    stableSignedUrl(first, NOW)
    rememberSignedUrl(second)
    expect(stableSignedUrl(signed('u1/c.png', inHours(24), 'third'), NOW)).toBe(second)
  })

  it('swaps URLs deep in a response and leaves everything else', () => {
    const first = signed('u1/a.jpg', inHours(24), 'first')
    stableSignedUrl(first, NOW)
    const out = stableSignedUrlsIn({ notes: [{ images: [signed('u1/a.jpg', inHours(24), 'x')], text: 'hi' }], n: 2 })
    expect(out).toEqual({ notes: [{ images: [first], text: 'hi' }], n: 2 })
  })

  it('live check ignores ordinary URLs', () => {
    expect(signedUrlLive('https://example.com/a.jpg', NOW)).toBe(true)
    expect(signedUrlLive(signed('u1/a.jpg', inHours(0.1)), NOW)).toBe(false)
  })
})
