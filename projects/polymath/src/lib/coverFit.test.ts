import { describe, it, expect } from 'vitest'
import { fitsFrame } from './coverFit'

describe('fitsFrame', () => {
  it('fills when the shapes match', () => {
    expect(fitsFrame(1408, 768, 16 / 9)).toBe(true)
    expect(fitsFrame(1200, 900, 4 / 3)).toBe(true)
  })
  it('shows a square cover whole in a wide frame', () => {
    expect(fitsFrame(1024, 1024, 16 / 9)).toBe(false)
  })
  it('shows a tall photo whole', () => {
    expect(fitsFrame(900, 1600, 16 / 9)).toBe(false)
  })
  it('fills when close enough', () => {
    expect(fitsFrame(1024, 1024, 1)).toBe(true)
    expect(fitsFrame(1600, 1000, 16 / 9)).toBe(true)
  })
  it('fills when the size is unknown', () => {
    expect(fitsFrame(0, 0, 16 / 9)).toBe(true)
  })
})
