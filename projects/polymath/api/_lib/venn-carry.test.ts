import { describe, expect, it } from 'vitest'
import { clipSaid, wholeSaid, lastSaid, madeLine, makingBlock, matchCarryProject } from './venn-carry'

const projects = [
  { id: 'a', title: 'Going Analogue' },
  { id: 'b', title: 'Zebra Crossing — Stripes' },
  { id: 'c', title: 'Documenting Scenic Petrol Station Aesthetics' },
  { id: 'd', title: 'Abstract Art' },
]

describe('matchCarryProject', () => {
  it('matches the exact title, ignoring case and punctuation', () => {
    expect(matchCarryProject('going analogue', projects)).toBe('a')
    expect(matchCarryProject('Zebra Crossing - Stripes', projects)).toBe('b')
  })
  it('matches a near miss that names exactly one project', () => {
    expect(matchCarryProject('the Going Analogue novel', projects)).toBe('a')
    expect(matchCarryProject('Scenic Petrol Station', projects)).toBe('c')
  })
  it('gives nothing for an empty, unknown or ambiguous name', () => {
    expect(matchCarryProject('', projects)).toBeNull()
    expect(matchCarryProject(null, projects)).toBeNull()
    expect(matchCarryProject('Willow tree table', projects)).toBeNull()
    expect(matchCarryProject('Abstract Art and Going Analogue', projects)).toBeNull()
  })
})

describe('lastSaid', () => {
  it('prefers their Update words', () => {
    expect(lastSaid('Chapter 1 is done', { next_move: { text: 'x', from: 'reshape' } })).toBe('Chapter 1 is done')
  })
  it('uses a move their words started, without the Done when tail', () => {
    expect(lastSaid(null, { next_move: { text: 'Practice the first transition. Done when run three times.', from: 'reshape' } }))
      .toBe('Practice the first transition.')
  })
  it('never uses a move the app wrote alone', () => {
    expect(lastSaid(null, { next_move: { text: 'Look at the photos.', from: 'start' } })).toBeNull()
    expect(lastSaid('  ', null)).toBeNull()
  })
})

describe('madeLine', () => {
  it('says how many and when', () => {
    expect(madeLine(27, '2026-11-29')).toBe('27 made, latest 29 Nov')
    expect(madeLine(3, null)).toBe('3 made')
    expect(madeLine(0, '2026-11-29')).toBeNull()
  })
})

describe('makingBlock', () => {
  it('lists each project with what was made and their last words', () => {
    const block = makingBlock([
      { id: 'c', title: 'Petrol stations', description: 'A photo book', lastSaid: null, made: '3 made, latest 6 Dec' },
      { id: 'a', title: 'Going Analogue', description: '', lastSaid: 'Chapter 1 is done', made: null },
    ])
    expect(block).toBe('- Petrol stations: A photo book | 3 made, latest 6 Dec\n- Going Analogue | their last words on it: "Chapter 1 is done"')
  })
})

describe('clipSaid', () => {
  it('keeps short words whole', () => {
    expect(clipSaid('Chapter 1 is done')).toBe('Chapter 1 is done')
  })
  it('cuts at the last sentence that fits, never mid-word', () => {
    const said = 'First two chapters seem good. Second chapter is quite short. And yeah, I just need to keep going on the rest of it'
    expect(clipSaid(said, 80)).toBe('First two chapters seem good. Second chapter is quite short.')
  })
  it('with no sentence end, stops on a whole word', () => {
    expect(clipSaid('one two three four five six seven', 20)).toBe('one two three four…')
  })
})

describe('wholeSaid', () => {
  it('drops a trailing fragment after the last finished sentence', () => {
    expect(wholeSaid('Mix eight is done. No rush to do mix nine, just can do a bit mo')).toBe('Mix eight is done.')
  })
  it('keeps a single short line whole', () => {
    expect(wholeSaid('Chapter 1 is done')).toBe('Chapter 1 is done')
  })
  it('never ends on an ellipsis', () => {
    expect(wholeSaid('one two three four five six seven', 20)).toBe('one two three four')
  })
})
