import { describe, it, expect } from 'vitest'
import { needsRefile } from './note-repair'

const now = Date.parse('2026-12-12T20:00:00Z')
const row = (over: Record<string, unknown> = {}) => ({
  id: 'm1', user_id: 'u', body: 'b', orig_transcript: 'going over log, a full pass', created_at: '2026-12-12T12:13:00Z',
  tags: [], source_reference: null, triage: { category: 'new_thought', confidence: 0.9 }, ...over,
}) as Parameters<typeof needsRefile>[0]

describe('needsRefile', () => {
  it('reads a recent unfiled voice note again', () => {
    expect(needsRefile(row(), now)).toBe(true)
  })
  it('leaves filed, pinned, already-refiled, old and app-authored notes alone', () => {
    expect(needsRefile(row({ triage: { project_id: 'p' } }), now)).toBe(false)
    expect(needsRefile(row({ source_reference: { type: 'project', id: 'p' } }), now)).toBe(false)
    expect(needsRefile(row({ triage: { refiled: true } }), now)).toBe(false)
    expect(needsRefile(row({ created_at: '2026-11-01T00:00:00Z' }), now)).toBe(false)
    expect(needsRefile(row({ tags: ['spark-response'] }), now)).toBe(false)
    expect(needsRefile(row({ orig_transcript: null }), now)).toBe(false)
  })
})
