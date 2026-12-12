import { describe, it, expect } from 'vitest'
import { trailView } from './threadTrail'

describe('trailView', () => {
  it('shows short trails whole', () => {
    expect(trailView(['a', 'b'], false).map(x => x.kind)).toEqual(['step', 'step'])
  })
  it('folds the middle of a long trail', () => {
    const v = trailView(['a', 'b', 'c', 'd'], false)
    expect(v).toEqual([
      { kind: 'step', n: 1, text: 'a' },
      { kind: 'fold', hidden: 2 },
      { kind: 'step', n: 4, text: 'd' },
    ])
  })
  it('opens to every step, numbered', () => {
    expect(trailView(['a', 'b', 'c'], true).map(x => x.kind === 'step' && x.n)).toEqual([1, 2, 3])
  })
})
