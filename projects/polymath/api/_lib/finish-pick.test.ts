import { describe, it, expect } from 'vitest'
import { isFreshPick, PICK_DAYS } from './finish-pick'

const now = new Date('2026-12-07T20:00:00Z')
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString()

describe('isFreshPick', () => {
  it('is true for a pick within PICK_DAYS', () => {
    expect(isFreshPick({ finish_pick: ago(1) }, now)).toBe(true)
    expect(isFreshPick({ finish_pick: ago(PICK_DAYS - 1) }, now)).toBe(true)
  })
  it('lapses after PICK_DAYS', () => {
    expect(isFreshPick({ finish_pick: ago(PICK_DAYS + 1) }, now)).toBe(false)
  })
  it('ignores missing or malformed values', () => {
    expect(isFreshPick(null, now)).toBe(false)
    expect(isFreshPick({}, now)).toBe(false)
    expect(isFreshPick({ finish_pick: true }, now)).toBe(false)
    expect(isFreshPick({ finish_pick: 'soon' }, now)).toBe(false)
  })
})
