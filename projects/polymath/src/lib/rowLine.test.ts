import { describe, expect, it } from 'vitest'
import { rowLine, ROW_ASK, ROW_AWAY } from './rowLine'

describe('rowLine', () => {
  it('shows a move from their own words, without its Done when', () => {
    const p = { metadata: { next_move: { text: 'Open Chapter 2. Done when the beats are down.', kind: 'move', from: 'reshape' } } }
    expect(rowLine(p)).toEqual({ kind: 'move', text: 'Open Chapter 2.' })
  })

  it('never shows a move the app wrote alone', () => {
    const p = { metadata: { next_move: { text: 'Look at the first two photos.', kind: 'move', from: 'start' } } }
    expect(rowLine(p)).toEqual({ kind: 'ask', text: ROW_ASK })
  })

  it('falls back to their last words at an Update', () => {
    const p = { metadata: {}, last_closeout_text: ' Got the intro tight. ' }
    expect(rowLine(p)).toEqual({ kind: 'said', text: '“Got the intro tight.”' })
  })

  it('asks where they got to when there is nothing of theirs', () => {
    expect(rowLine({ metadata: undefined })).toEqual({ kind: 'ask', text: ROW_ASK })
  })
})

describe('rowLine: an old Update guess gives way to their words', () => {
  it('shows their words, not a pre-fix move they did not name', () => {
    const line = rowLine({
      last_closeout_text: 'the art for each track is stuff I already made',
      metadata: { next_move: { text: 'Practice the next transition from your mix 8 outline.', kind: 'move', from: 'reshape', written_at: '2026-12-10T08:09:46Z' } },
    } as Parameters<typeof rowLine>[0])
    expect(line.kind).toBe('said')
  })
})

describe('rowLine: after a gap', () => {
  const now = Date.parse('2026-12-13T12:00:00Z')
  it('never asks where they got to after ten quiet days', () => {
    expect(rowLine({ metadata: {}, last_active: '2026-11-20T12:00:00Z' }, now)).toEqual({ kind: 'ask', text: ROW_AWAY })
  })
  it('still asks after a few days', () => {
    expect(rowLine({ metadata: {}, last_active: '2026-12-09T12:00:00Z' }, now)).toEqual({ kind: 'ask', text: ROW_ASK })
  })
})
