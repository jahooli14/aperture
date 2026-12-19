import { describe, it, expect, beforeEach } from 'vitest'
import { getCarrying, setCarrying, isCarriedFromEarlier } from './carrying'

const CARRY_KEY = 'theseus-carrying'

describe('carrying', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v) },
        removeItem: (k: string) => { store.delete(k) },
        clear: () => { store.clear() },
      },
      configurable: true,
    })
  })

  it('stores and reads carrying id with timestamp', () => {
    const now = new Date(2026, 11, 19, 10, 0, 0).getTime()
    setCarrying('spark-1', now)
    expect(getCarrying()).toBe('spark-1')
    expect(isCarriedFromEarlier('spark-1', now)).toBe(false)
    setCarrying(null)
    expect(getCarrying()).toBeNull()
  })

  it('remains backwards-compatible with plain string IDs in localStorage', () => {
    localStorage.setItem(CARRY_KEY, 'legacy-spark-id')
    expect(getCarrying()).toBe('legacy-spark-id')
    expect(isCarriedFromEarlier('legacy-spark-id')).toBe(false)
  })

  it('returns true when carried 4 or more hours ago on the same day', () => {
    const start = new Date(2026, 11, 19, 9, 0, 0).getTime()
    setCarrying('spark-2', start)
    expect(isCarriedFromEarlier('spark-2', start + 3 * 60 * 60 * 1000 + 59 * 60 * 1000)).toBe(false)
    expect(isCarriedFromEarlier('spark-2', start + 4 * 60 * 60 * 1000)).toBe(true)
    expect(isCarriedFromEarlier('other-spark', start + 5 * 60 * 60 * 1000)).toBe(false)
  })

  it('returns true when carried on a previous local calendar day even if under 4 hours ago', () => {
    const lateLastNight = new Date(2026, 11, 18, 23, 30, 0).getTime()
    const earlyMorning = new Date(2026, 11, 19, 0, 15, 0).getTime()
    setCarrying('spark-3', lateLastNight)
    expect(isCarriedFromEarlier('spark-3', earlyMorning)).toBe(true)
  })
})
