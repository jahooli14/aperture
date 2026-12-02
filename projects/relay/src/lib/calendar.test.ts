import { describe, expect, it } from 'vitest'
import {
  buildMonthDays,
  defaultThemeForMonth,
  findMostRecentSealedDay,
  linesBeforeDay,
  monthProgress,
  recentReadableLines,
  resolveMonthTheme,
  shiftMonth,
} from './calendar'
import type { Line } from './types'

function line(overrides: Partial<Line> & { id: string; position: number; created_at: string }): Line {
  return {
    author_id: 'ben',
    display_name: 'Ben',
    body: 'A line in the dark.',
    chapter_title: null,
    ...overrides,
  }
}

describe('calendar helpers', () => {
  it('picks automatic seasonal themes by month', () => {
    expect(defaultThemeForMonth(12)).toBe('advent')
    expect(defaultThemeForMonth(1)).toBe('winter')
    expect(defaultThemeForMonth(2)).toBe('winter')
    expect(defaultThemeForMonth(4)).toBe('spring')
    expect(defaultThemeForMonth(7)).toBe('summer')
    expect(defaultThemeForMonth(10)).toBe('autumn')
  })

  it('respects a custom monthly theme override', () => {
    expect(resolveMonthTheme('2026-06', 'advent').id).toBe('advent')
    expect(resolveMonthTheme('2026-12', null).id).toBe('advent')
    expect(resolveMonthTheme('2026-04', 'classic').id).toBe('classic')
  })

  it('shifts months across year boundaries', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
  })

  it('marks unread friend lines as sealed and already-read or own lines as open', () => {
    const days = buildMonthDays({
      monthKey: '2026-12',
      lines: [
        line({ id: 'l1', position: 1, author_id: 'ben', created_at: '2026-12-01T10:00:00' }),
        line({ id: 'l2', position: 2, author_id: 'dan', display_name: 'Dan', created_at: '2026-12-01T12:00:00' }),
        line({ id: 'l3', position: 3, author_id: 'ben', created_at: '2026-12-02T09:00:00' }),
      ],
      currentUserId: 'dan',
      readPosition: 2,
      unsealedLineIds: new Set(),
      todayKey: '2026-12-02',
      theme: 'advent',
    })

    expect(days).toHaveLength(31)
    expect(days[0].state).toBe('past')
    expect(days[0].hasUnread).toBe(false)
    expect(days[0].lines).toHaveLength(2)

    expect(days[1].state).toBe('today')
    expect(days[1].hasUnread).toBe(true)
    expect(days[1].sealedBy).toEqual({ user_id: 'ben', display_name: 'Ben', count: 1 })

    expect(days[2].state).toBe('future')
    expect(days[24].isAdventFinale).toBe(true)
    expect(days[25].isAfterAdvent).toBe(true)

    expect(findMostRecentSealedDay(days)?.day).toBe(2)
  })

  it('unseals a door once its line id is in unsealedLineIds', () => {
    const days = buildMonthDays({
      monthKey: '2026-12',
      lines: [line({ id: 'l3', position: 3, author_id: 'ben', created_at: '2026-12-02T09:00:00' })],
      currentUserId: 'dan',
      readPosition: 2,
      unsealedLineIds: new Set(['l3']),
      todayKey: '2026-12-02',
      theme: 'advent',
    })

    expect(days[1].hasUnread).toBe(false)
    expect(days[1].sealedBy).toBeNull()
  })

  it('counts Advent progress out of 25 doors in December and full days in other months', () => {
    const dec = buildMonthDays({
      monthKey: '2026-12',
      lines: [line({ id: 'l1', position: 1, created_at: '2026-12-01T10:00:00' })],
      currentUserId: 'dan',
      readPosition: 1,
      unsealedLineIds: new Set(),
      todayKey: '2026-12-02',
      theme: 'advent',
    })
    expect(monthProgress(dec, 'advent')).toEqual({ written: 1, total: 25, label: '1 of 25 doors' })

    const apr = buildMonthDays({
      monthKey: '2026-04',
      lines: [line({ id: 'l1', position: 1, created_at: '2026-04-03T10:00:00' })],
      currentUserId: 'dan',
      readPosition: 1,
      unsealedLineIds: new Set(),
      todayKey: '2026-04-05',
      theme: 'spring',
    })
    expect(monthProgress(apr, 'spring')).toEqual({ written: 1, total: 30, label: '1 of 30 days' })
  })

  it('returns preceding context lines without spoiling sealed doors', () => {
    const all = [
      line({ id: 'l1', position: 1, author_id: 'ben', created_at: '2026-11-30T20:00:00', body: 'End of Nov.' }),
      line({ id: 'l2', position: 2, author_id: 'dan', display_name: 'Dan', created_at: '2026-12-01T10:00:00', body: 'Door 1.' }),
      line({ id: 'l3', position: 3, author_id: 'ben', created_at: '2026-12-02T09:00:00', body: 'Secret Door 2.' }),
    ]

    const readable = recentReadableLines({
      lines: all,
      currentUserId: 'dan',
      readPosition: 2,
      unsealedLineIds: new Set(),
      count: 2,
    })
    expect(readable.map((l) => l.id)).toEqual(['l1', 'l2'])

    const days = buildMonthDays({
      monthKey: '2026-12',
      lines: all,
      currentUserId: 'dan',
      readPosition: 2,
      unsealedLineIds: new Set(),
      todayKey: '2026-12-02',
      theme: 'advent',
    })
    expect(linesBeforeDay(all, days[1], 2).map((l) => l.id)).toEqual(['l1', 'l2'])
    expect(linesBeforeDay(all, days[2], 2).map((l) => l.id)).toEqual(['l2', 'l3'])
  })
})
