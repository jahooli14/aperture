import { describe, expect, it } from 'vitest'
import { firstWords, startedWhen, whereItStarted } from './whereItStarted'

const note = (body: string, created_at: string, project = 'p', tags: string[] = []) =>
  ({ body, created_at, source_reference: `project:${project}`, triage: null, tags }) as never

describe('whereItStarted', () => {
  it('picks the earliest of their notes and their own description', () => {
    const p = { id: 'p', description: 'Paint the petrol stations I pass.', created_at: '2026-05-01T00:00:00Z' }
    const s = whereItStarted(p, [note('Saw a lovely old Esso on the A3 today.', '2026-03-02T09:00:00Z'), note('Did No 4 today', '2026-06-01T00:00:00Z')])
    expect(s).toEqual({ quote: 'Saw a lovely old Esso on the A3 today.', at: '2026-03-02T09:00:00.000Z' })
  })
  it('never quotes the app: answers to it, or an app-suggested description', () => {
    const p = { id: 'p', description: 'Your best work happens when you paint small.', created_at: '2026-01-01T00:00:00Z', metadata: { from_idea: 'x' } }
    expect(whereItStarted(p, [note('An answer to a question the app asked me.', '2025-01-01T00:00:00Z', 'p', ['spark-response'])])).toBeNull()
  })
  it('ignores notes on other projects', () => {
    const p = { id: 'p', description: '', created_at: null }
    expect(whereItStarted(p, [note('About something else entirely here.', '2026-01-01T00:00:00Z', 'q')])).toBeNull()
  })
})

describe('firstWords', () => {
  it('keeps the first sentence and cuts long ones on a word', () => {
    expect(firstWords('One thing. Two things.')).toBe('One thing.')
    const long = firstWords('word '.repeat(60))
    expect(long.length).toBeLessThanOrEqual(141)
    expect(long.endsWith('…')).toBe(true)
  })
})

describe('startedWhen', () => {
  it('drops the year when it is this year', () => {
    const now = new Date('2026-12-13T00:00:00Z')
    expect(startedWhen('2026-03-02T00:00:00Z', now)).toBe('2 March')
    expect(startedWhen('2025-03-02T00:00:00Z', now)).toBe('March 2025')
  })
})
