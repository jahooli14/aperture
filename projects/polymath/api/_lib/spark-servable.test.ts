import { describe, it, expect } from 'vitest'
import { servable, PLAIN_VOICE_SINCE } from './spark-servable'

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
