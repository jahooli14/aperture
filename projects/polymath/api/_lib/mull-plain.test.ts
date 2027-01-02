import { describe, it, expect } from 'vitest'
import { showsOff, judgeRank, judgePercent, parseJudgeScores } from './mull.js'

describe('showsOff', () => {
  it('catches an invented scene or character while allowing direct what-if questions', () => {
    expect(showsOff('Imagine planting a tree line where each branch marks a country.')).toBeTruthy()
    expect(showsOff('Picture a library where every book is blank.')).toBeTruthy()
    expect(showsOff('A man spends years researching the softest running soles so he never feels the pavement.')).toBe('a made-up character')
    expect(showsOff('What if you cut every explanation of why he sleeps?')).toBeNull()
  })

  it('lets a real case and a plain fact through', () => {
    const real = 'In 1953, patient Henry Molaison lost the ability to store new memories.'
    expect(showsOff(real, 'Henry Molaison lost the ability to store new memories in 1953')).toBeNull()
    expect(showsOff('A man in Ohio who built a ship in his garden', 'a real case')).toBeNull()
    expect(showsOff('Dazzle paint never hid a ship. It made its heading hard to read.')).toBeNull()
  })
})

describe('the plain score', () => {
  it('is read from the judge and counts in the rank without outweighing revelation', () => {
    const s = parseJudgeScores({ scores: [{ n: 1, revelation: 7, truth: 8, specific: 7, answerable: 6, awe: 6, plain: 3, verdict: 'ship', reason: '' }] }, 1).get(1)!
    expect(s.plain).toBe(3)
    const plainer = { ...s, plain: 9 }
    expect(judgeRank(plainer) - judgeRank(s)).toBe(6)
    expect(judgePercent(plainer)).toBeGreaterThan(judgePercent(s))
  })

  it('an older judge with no plain score is scored cleanly', () => {
    const s = parseJudgeScores({ scores: [{ n: 1, revelation: 7, truth: 8, specific: 7, answerable: 6, verdict: 'ship', reason: '' }] }, 1).get(1)!
    expect(s.plain).toBeUndefined()
    expect(judgeRank(s)).toBe(4 * 7 + 2 * 7 + 2 * 6 + 8)
  })
})
