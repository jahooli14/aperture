import { describe, it, expect } from 'vitest'
import { pickYearAgo, ageLabel } from './year-ago'

const now = new Date('2026-11-28T12:00:00Z')
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString()
const note = (id: string, days: number, extra: Record<string, unknown> = {}) => ({ id, created_at: ago(days), body: `note ${id}`, tags: [] as string[] | null, ...extra })

describe('pickYearAgo', () => {
  it('picks the note from exactly a year ago', () => {
    const p = pickYearAgo([note('a', 360), note('b', 365), note('c', 370)], now)
    expect(p?.note.id).toBe('b')
    expect(p?.label).toBe('a year ago today')
  })

  it('takes a note within three days and says "this week"', () => {
    const p = pickYearAgo([note('a', 367), note('b', 200)], now)
    expect(p?.note.id).toBe('a')
    expect(p?.label).toBe('a year ago this week')
  })

  it('falls back to the nearest note at least six months old, labelled honestly', () => {
    const p = pickYearAgo([note('young', 100), note('eight', 244), note('old', 900)], now)
    expect(p?.note.id).toBe('eight')
    expect(p?.label).toBe('8 months ago')
  })

  it('never picks a note under six months old', () => {
    expect(pickYearAgo([note('a', 30), note('b', 181)], now)).toBeNull()
  })

  it('skips app-authored notes, spark answers and empty ones', () => {
    const rows = [
      note('spark', 365, { tags: ['spark-response'] }),
      note('bed', 365, { tags: ['bedtime-synthesis'] }),
      note('answer', 365, { source_reference: { type: 'spark' } }),
      note('legacy', 365, { body: 'Spark response - yes' }),
      note('empty', 365, { body: '   ' }),
      note('real', 380),
    ]
    expect(pickYearAgo(rows, now)?.note.id).toBe('real')
  })

  it('handles null tags', () => {
    expect(pickYearAgo([note('a', 365, { tags: null })], now)?.note.id).toBe('a')
  })

  it('is null when nothing qualifies', () => {
    expect(pickYearAgo([], now)).toBeNull()
  })
})

describe('ageLabel', () => {
  it('reads months, then years, for older notes', () => {
    expect(ageLabel(730)).toBe('2 years ago')
    expect(ageLabel(600)).toBe('2 years ago')
    expect(ageLabel(420)).toBe('14 months ago')
  })
})
