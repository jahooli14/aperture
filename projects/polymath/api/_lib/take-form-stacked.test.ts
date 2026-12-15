import { describe, it, expect } from 'vitest'
import { isStacked } from './take-form.js'

describe('isStacked', () => {
  it('flags the live formula', () => {
    expect(isStacked('In 1925, Ernest Hemingway wrote Big Two-Hearted River about shell shock without mentioning the war once. If Going Analogue cuts deeper into saying less, which clue about his endless sleep works best left completely unwritten?')).toBeTruthy()
    expect(isStacked('Sauconys are built to soften the impact of every pavement strike. If you mic the soles on a four-minute walk, does comfortable walking produce any rhythm at all?')).toBeTruthy()
    expect(isStacked('In 1964, a researcher cut down a pine and counted 4,862 rings. It was the oldest known tree. Like the maze, you only measure the span once the lines stop growing.')).toBeTruthy()
  })
  it('leaves other shapes alone', () => {
    expect(isStacked('Dazzle paint never hid a ship. It made it hard to tell which way the ship was heading.')).toBeNull()
    expect(isStacked('Which part of the cello is the oldest now?')).toBeNull()
    expect(isStacked('A rag rug woven only from the shirts on the Lost Property list.')).toBeNull()
    expect(isStacked('In 2019, farmers in Japan painted stripes on black cows, and fly bites halved.')).toBeNull()
  })
})
