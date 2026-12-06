import { describe, it, expect } from 'vitest'
import { isAdminItem } from './session-items'

describe('isAdminItem', () => {
  it('flags admin openers', () => {
    expect(isAdminItem('Research paint brands')).toBe(true)
    expect(isAdminItem('Set up a folder for the photos')).toBe(true)
    expect(isAdminItem('Plan the chapter and write it')).toBe(true)
  })
  it('lets real making through', () => {
    expect(isAdminItem('Paint Mike\'s piece in one sitting')).toBe(false)
  })
  it('forgives set up when it leads into making', () => {
    expect(isAdminItem('Set up the GoPro and record the pour onto the QR canvas.')).toBe(false)
    expect(isAdminItem('Set up the decks, then record the first twenty minutes')).toBe(false)
  })
  it('keeps set up as admin when the next step is admin too', () => {
    expect(isAdminItem('Set up a folder and list the files')).toBe(true)
    expect(isAdminItem('Set up a board and think about the layout')).toBe(true)
  })
})
