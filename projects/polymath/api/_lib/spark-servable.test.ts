import { describe, it, expect } from 'vitest'
import { servable, holdsTheBake, pickToday, bankNeedsTakes, PLAIN_VOICE_SINCE } from './spark-servable'

describe('servable', () => {
  const after = '2026-12-07T08:00:00Z'
  it('steps over a retired try-this and anything from before the plain voice', () => {
    expect(servable({ form: 'constraint', created_at: after })).toBe(false)
    expect(servable({ form: 'fact', created_at: '2026-12-02T22:55:00Z' })).toBe(false)
  })
  it('shows a new take, and one whose date or form is unknown', () => {
    expect(servable({ form: 'fact', created_at: after })).toBe(true)
    expect(servable({ form: null, created_at: PLAIN_VOICE_SINCE })).toBe(true)
    expect(servable({})).toBe(true)
  })
})

describe('holdsTheBake', () => {
  const after = '2026-12-07T08:00:00Z'
  it('waits while a take they have seen can still be shown', () => {
    expect(holdsTheBake([{ form: 'fact', created_at: after, shown_at: after }])).toBe(true)
  })
  it('bakes when only stepped-over or unseen takes are left', () => {
    expect(holdsTheBake([
      { form: 'constraint', created_at: after, shown_at: null },
      { form: 'fact', created_at: '2026-12-02T22:55:00Z', shown_at: null },
      { form: 'thought_experiment', created_at: after, shown_at: null },
    ])).toBe(false)
    expect(holdsTheBake([{ form: 'constraint', created_at: after, shown_at: after }])).toBe(false)
    expect(holdsTheBake([])).toBe(false)
  })
})

describe('pickToday', () => {
  const after = '2026-12-07T08:00:00Z'
  it('keeps the one they have seen', () => {
    const seen = { id: 'a', created_at: after, shown_at: after, expires_at: '2026-12-12', score: 20 }
    const fresh = { id: 'b', created_at: after, shown_at: null, expires_at: '2026-12-11', score: 80 }
    expect(pickToday([fresh, seen])?.id).toBe('a')
  })
  it('otherwise shows the best unseen one, not the oldest', () => {
    const old = { id: 'old', created_at: after, shown_at: null, expires_at: '2026-12-15', score: 24 }
    const fresh = { id: 'new', created_at: '2026-12-12T08:00:00Z', shown_at: null, expires_at: '2026-12-16', score: 71 }
    const retired = { id: 'r', form: 'constraint', created_at: after, shown_at: null, expires_at: '2026-12-11', score: 90 }
    expect(pickToday([old, retired, fresh])?.id).toBe('new')
    expect(pickToday([retired])).toBeNull()
  })
  it('falls back to expiry when nothing is scored', () => {
    const a = { id: 'a', created_at: after, expires_at: '2026-12-14' }
    const b = { id: 'b', created_at: after, expires_at: '2026-12-13' }
    expect(pickToday([a, b])?.id).toBe('b')
  })
})

describe('bankNeedsTakes', () => {
  const now = Date.parse('2026-12-11T09:00:00Z')
  const fresh = '2026-12-08T10:00:00Z'
  const old = '2026-12-02T22:55:00Z'
  it('bakes when only stepped-over takes and one weak one wait (11 Dec)', () => {
    const rows = [
      { form: 'fact', created_at: '2026-12-07T08:00:00Z', shown_at: '2026-12-07T18:00:00Z' },
      { form: 'thought_experiment', created_at: '2026-12-07T08:00:00Z', shown_at: null },
      { form: 'idea', created_at: old, shown_at: null },
      { form: 'constraint', created_at: old, shown_at: null },
    ]
    expect(bankNeedsTakes(rows, Date.parse(fresh), now)).toBe(true)
    expect(bankNeedsTakes([], null, now)).toBe(true)
  })
  it('waits while two showable takes are banked', () => {
    const rows = [
      { form: 'fact', created_at: fresh, shown_at: null },
      { form: 'thought_experiment', created_at: fresh, shown_at: null },
    ]
    expect(bankNeedsTakes(rows, Date.parse(fresh), now)).toBe(false)
  })
  it('bakes at most once in 20 hours', () => {
    expect(bankNeedsTakes([], now - 3600_000, now)).toBe(false)
    expect(bankNeedsTakes([], now - 21 * 3600_000, now)).toBe(true)
  })
})
