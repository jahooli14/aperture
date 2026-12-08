import { describe, expect, it } from 'vitest'
import { rowLine, ROW_ASK } from './rowLine'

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
