import { describe, expect, it } from 'vitest'
import { nextPieceLabel, pieceUnit } from './pieceUnit'

describe('pieceUnit', () => {
  it('reads the cycle unit first, then output_unit', () => {
    expect(pieceUnit({ cycle: { unit: 'Mix' }, output_unit: 'painting' })).toBe('mix')
    expect(pieceUnit({ output_unit: 'mix' })).toBe('mix')
  })
  it('is undefined when nothing names one', () => {
    expect(pieceUnit({})).toBeUndefined()
    expect(pieceUnit(null)).toBeUndefined()
    expect(pieceUnit({ output_unit: '  ' })).toBeUndefined()
  })
})

describe('nextPieceLabel', () => {
  it('counts one past the shelf (seven mixes on it: Mix 8)', () => {
    expect(nextPieceLabel('mix', 7)).toBe('Mix 8')
  })
  it('takes the larger of the shelf and the cycle count', () => {
    expect(nextPieceLabel('mix', 2, { cycle: { done: 4 } })).toBe('Mix 5')
    expect(nextPieceLabel('painting', null, { cycle: { done: 0 } })).toBe('Painting 1')
  })
  it('never guesses a number', () => {
    expect(nextPieceLabel('mix', null, {})).toBeNull()
  })
})
