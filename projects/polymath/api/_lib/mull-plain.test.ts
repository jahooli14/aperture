import { describe, it, expect } from 'vitest'
import { showsOff, judgeRank, judgePercent, parseJudgeScores } from './mull.js'

describe('showsOff', () => {
  it('catches an invented scene or character', () => {
    expect(showsOff('Imagine planting a tree line where each branch marks a country.')).toBeTruthy()
    expect(showsOff('What if the shoes were the dream?')).toBeTruthy()
    expect(showsOff('A man spends years researching the softest running soles so he never feels the pavement.')).toBe('a made-up character')
  })

  it('lets a real case and a plain fact through', () => {
    const real = 'In 1953, patient Henry Molaison lost the ability to store new memories.'
    expect(showsOff(real, 'Henry Molaison lost the ability to store new memories in 1953')).toBeNull()
    expect(showsOff('A man in Ohio who built a ship in his garden', 'a real case')).toBeNull()
    expect(showsOff('Dazzle paint never hid a ship. It made its heading hard to read.')).toBeNull()
  })
})

describe('the plain score', () => {
  it('is read from the judge and counts double in the rank', () => {
    const s = parseJudgeScores({ scores: [{ n: 1, revelation: 7, truth: 8, specific: 7, answerable: 6, awe: 6, plain: 3, verdict: 'ship', reason: '' }] }, 1).get(1)!
    expect(s.plain).toBe(3)
    const plainer = { ...s, plain: 9 }
    expect(judgeRank(plainer) - judgeRank(s)).toBe(12)
    expect(judgePercent(plainer)).toBeGreaterThan(judgePercent(s))
  })

  it('an older judge with no plain score is unchanged', () => {
    const s = parseJudgeScores({ scores: [{ n: 1, revelation: 7, truth: 8, specific: 7, answerable: 6, verdict: 'ship', reason: '' }] }, 1).get(1)!
    expect(s.plain).toBeUndefined()
    expect(judgeRank(s)).toBe(2 * 7 + 8 + 7 + 6)
  })
})
