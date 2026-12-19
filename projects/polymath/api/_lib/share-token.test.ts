import { describe, it, expect } from 'vitest'
import { createShareToken, verifyShareToken } from './share-token.js'

const SECRET = 'test-share-secret-for-unit-tests'
const EPISODE_ID = '3f8a9c12-4b5d-4e6f-8a1b-2c3d4e5f6a7b'
const PIECE_ID = '9a1b2c3d-5e6f-4a7b-9c8d-1e2f3a4b5c6d'

describe('share-token', () => {
  it('round-trips a valid episode token', () => {
    const token = createShareToken('episode', EPISODE_ID, SECRET)
    expect(token.split('.')).toHaveLength(2)
    expect(token.split('.')[1]).toHaveLength(22)
    expect(verifyShareToken('episode', token, SECRET)).toBe(EPISODE_ID)
  })

  it('round-trips a valid piece token', () => {
    const token = createShareToken('piece', PIECE_ID, SECRET)
    expect(verifyShareToken('piece', token, SECRET)).toBe(PIECE_ID)
  })

  it('is deterministic for identical inputs', () => {
    const a = createShareToken('episode', EPISODE_ID, SECRET)
    const b = createShareToken('episode', EPISODE_ID, SECRET)
    expect(a).toBe(b)
  })

  it('rejects a token verified with the wrong kind', () => {
    const episodeToken = createShareToken('episode', EPISODE_ID, SECRET)
    const pieceToken = createShareToken('piece', PIECE_ID, SECRET)
    expect(verifyShareToken('piece', episodeToken, SECRET)).toBeNull()
    expect(verifyShareToken('episode', pieceToken, SECRET)).toBeNull()
  })

  it('rejects a tampered signature', () => {
    const token = createShareToken('episode', EPISODE_ID, SECRET)
    const [payload, sig] = token.split('.')
    const flipped = (sig[0] === 'a' ? 'b' : 'a') + sig.slice(1)
    expect(verifyShareToken('episode', `${payload}.${flipped}`, SECRET)).toBeNull()
    expect(verifyShareToken('episode', `${payload}.${sig.slice(0, 21)}`, SECRET)).toBeNull()
    expect(verifyShareToken('episode', `${payload}.${sig}x`, SECRET)).toBeNull()
  })

  it('rejects a tampered payload', () => {
    const token = createShareToken('piece', PIECE_ID, SECRET)
    const [, sig] = token.split('.')
    const forgedPayload = Buffer.from(EPISODE_ID, 'utf8').toString('base64url')
    expect(verifyShareToken('piece', `${forgedPayload}.${sig}`, SECRET)).toBeNull()
  })

  it('rejects a token signed with a different secret', () => {
    const token = createShareToken('episode', EPISODE_ID, 'secret-one')
    expect(verifyShareToken('episode', token, 'secret-two')).toBeNull()
  })

  it('rejects malformed tokens', () => {
    expect(verifyShareToken('episode', '', SECRET)).toBeNull()
    expect(verifyShareToken('episode', 'no-dot-at-all', SECRET)).toBeNull()
    expect(verifyShareToken('episode', 'a.b.c', SECRET)).toBeNull()
    expect(verifyShareToken('episode', '.aaaaaaaaaaaaaaaaaaaaaa', SECRET)).toBeNull()
    expect(verifyShareToken('episode', 'abc.', SECRET)).toBeNull()
    expect(verifyShareToken('episode', 'abc.invalid!chars+here/==', SECRET)).toBeNull()
    expect(verifyShareToken('episode', 'bad+chars.aaaaaaaaaaaaaaaaaaaaaa', SECRET)).toBeNull()
  })
})
