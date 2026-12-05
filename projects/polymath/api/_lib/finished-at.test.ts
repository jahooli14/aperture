import { describe, it, expect } from 'vitest'
import { stampFinished } from './finished-at'

const now = new Date('2026-12-05T10:00:00Z')

describe('stampFinished', () => {
  it('stamps on the way into completed', () => {
    expect(stampFinished({ stage: 'build' }, 'active', 'completed', now))
      .toEqual({ stage: 'build', finished_at: '2026-12-05T10:00:00.000Z' })
  })
  it('handles no metadata at all', () => {
    expect(stampFinished(null, 'active', 'completed', now)).toEqual({ finished_at: '2026-12-05T10:00:00.000Z' })
  })
  it('never moves the date while it stays finished', () => {
    expect(stampFinished({ finished_at: '2026-11-28T00:00:00Z' }, 'completed', 'completed', now)).toBeNull()
  })
  it('restamps a project finished a second time after reopening', () => {
    expect(stampFinished({ finished_at: '2026-01-01T00:00:00Z' }, 'active', 'completed', now)?.finished_at)
      .toBe('2026-12-05T10:00:00.000Z')
  })
  it('drops the date when reopened', () => {
    expect(stampFinished({ finished_at: '2026-11-28T00:00:00Z', x: 1 }, 'completed', 'active', now)).toEqual({ x: 1 })
  })
  it('changes nothing when status is not being set', () => {
    expect(stampFinished({ finished_at: 'a' }, 'completed', undefined, now)).toBeNull()
    expect(stampFinished({}, 'active', 'active', now)).toBeNull()
  })
})
