import { describe, it, expect } from 'vitest'
import { readDailySlot, slotDue, slotMessage, startLine, slotFromBody, type DailySlot } from './daily-slot'

const slot = (over: Partial<DailySlot> = {}): DailySlot => ({
  enabled: true, hour: 7, minute: 0, timezone: 'Europe/London', days: 'weekdays', ...over,
})

// Monday 7 Dec 2026; London is on GMT, so UTC == local.
const mon = (hhmm: string) => new Date(`2026-12-07T${hhmm}:00Z`)

describe('slotDue', () => {
  it('fires on the last two-hourly run before the time, so it is waiting by then', () => {
    expect(slotDue(slot(), mon('06:00')).due).toBe(true)
    expect(slotDue(slot(), mon('04:00')).due).toBe(false)
  })

  it('still sends a little late if a run was missed, never mid-afternoon', () => {
    expect(slotDue(slot(), mon('08:10')).due).toBe(true)
    expect(slotDue(slot(), mon('10:00')).due).toBe(false)
  })

  it('once a day', () => {
    expect(slotDue(slot({ last_sent_date: '2026-12-07' }), mon('06:00')).due).toBe(false)
    expect(slotDue(slot({ last_sent_date: '2026-12-06' }), mon('06:00'))).toEqual({ due: true, today: '2026-12-07' })
  })

  it('weekdays only unless asked for every day', () => {
    const sat = new Date('2026-12-05T06:30:00Z')
    expect(slotDue(slot(), sat).due).toBe(false)
    expect(slotDue(slot({ days: 'daily' }), sat).due).toBe(true)
  })

  it('reads the time in their own clock', () => {
    // 07:00 in New York is 12:00 UTC.
    expect(slotDue(slot({ timezone: 'America/New_York' }), mon('11:00')).due).toBe(true)
    expect(slotDue(slot({ timezone: 'America/New_York' }), mon('06:00')).due).toBe(false)
  })

  it('off means off', () => {
    expect(slotDue(slot({ enabled: false }), mon('06:30')).due).toBe(false)
  })
})

describe('startLine', () => {
  const now = new Date('2026-12-07T06:00:00Z')

  it('next unticked row first', () => {
    const metadata = { parts: [{ id: 'a', label: 'Chapter 1', done: true }, { id: 'b', label: 'Chapter 2', done: false }] }
    expect(startLine(metadata, now)).toBe('Up next: Chapter 2.')
  })

  it('then a fresh move, without its "Done when"', () => {
    const metadata = {
      next_move: { text: 'Open Chapter 2 and write out the high level beats. Done when the beats are down.', written_at: '2026-11-27T03:04:24Z' },
      themes: [{ text: 'Rewrite chapters 2 and 3 in my voice', at: '2026-12-01T23:01:39Z' }],
    }
    expect(startLine(metadata, now)).toBe('Open Chapter 2 and write out the high level beats.')
  })

  it('a stale move gives way to the newest thread', () => {
    const metadata = {
      next_move: { text: 'Sand it.', written_at: '2026-09-01T00:00:00Z' },
      themes: [
        { text: 'Check length and structure', at: '2026-10-13T20:38:01Z' },
        { text: 'Rewrite chapters 2 and 3 in my voice', at: '2026-12-01T23:01:39Z' },
      ],
    }
    expect(startLine(metadata, now)).toBe('Rewrite chapters 2 and 3 in my voice.')
  })

  it('a move older than their last Update gives way to the threads', () => {
    const metadata = {
      next_move: { text: 'Open Chapter 2 and write out the beats.', written_at: '2026-11-27T03:04:24Z' },
      last_closeout_at: '2026-12-04T07:00:00Z',
      themes: [{ text: 'Rewrite chapters 2 and 3 in my voice', at: '2026-12-01T23:01:39Z' }],
    }
    expect(startLine(metadata, now)).toBe('Rewrite chapters 2 and 3 in my voice.')
  })

  it('nothing to say is null', () => {
    expect(startLine({}, now)).toBeNull()
  })
})

describe('slotMessage', () => {
  const now = new Date('2026-12-07T06:00:00Z')

  it('names the project and where to start', () => {
    const msg = slotMessage('Going Analogue', { themes: [{ text: 'Rewrite chapters 2 and 3 in my voice', at: '2026-12-01T00:00:00Z' }] }, now)
    expect(msg).toEqual({ title: '20 minutes on Going Analogue', body: 'Rewrite chapters 2 and 3 in my voice.' })
  })

  it('quotes their last Update when it is recent', () => {
    const msg = slotMessage('Going Analogue', {
      last_closeout_text: 'got the beats for chapter 2 down',
      last_closeout_at: '2026-12-05T08:00:00Z',
      parts: [{ id: 'b', label: 'Chapter 3', done: false }],
    }, now)
    expect(msg.body).toBe('Last time: “got the beats for chapter 2 down” Up next: Chapter 3.')
  })

  it('an old Update is left out', () => {
    const msg = slotMessage('X', { last_closeout_text: 'old', last_closeout_at: '2026-10-01T00:00:00Z' }, now)
    expect(msg.body).toBe('Pick up where you left off.')
  })
})

describe('reading and saving', () => {
  it('refuses a bad time', () => {
    expect(readDailySlot({ daily_slot: { enabled: true, hour: 25, minute: 0 } })).toBeNull()
    expect(slotFromBody({ enabled: true, hour: 7 }, null)).toBeNull()
    expect(slotFromBody({ hour: 7, minute: 0 }, null)).toBeNull()
  })

  it('keeps today’s stamp when the time is edited', () => {
    const saved = slotFromBody({ enabled: true, hour: 6, minute: 30, timezone: 'Europe/London', days: 'daily' }, slot({ last_sent_date: '2026-12-07' }))
    expect(saved).toEqual({ enabled: true, hour: 6, minute: 30, timezone: 'Europe/London', days: 'daily', last_sent_date: '2026-12-07' })
  })
})
