import { describe, it, expect } from 'vitest'
import { carryFromLine } from './carryFrom'

describe('carryFromLine', () => {
  it('names what it was built from, notes quoted, projects plain', () => {
    expect(carryFromLine([{ kind: 'project', title: 'Going Analogue' }, { kind: 'memory', title: 'Walking by the river' }]))
      .toBe('From Going Analogue + “Walking by the river”')
  })
  it("doesn't repeat the project already in the header", () => {
    expect(carryFromLine([{ kind: 'project', title: 'Going Analogue' }, { kind: 'list_item', title: 'Stalker' }], 'Going Analogue'))
      .toBe('From “Stalker”')
  })
  it('skips links, blanks and repeats, and clips long titles', () => {
    const line = carryFromLine([
      { kind: 'link', title: 'Wikipedia' }, { kind: 'memory', title: '  ' },
      { kind: 'memory', title: 'A very long note title that goes on and on and on' },
      { kind: 'memory', title: 'a very long note title that goes on and on and on' },
    ])
    expect(line).toBe('From “A very long note title that goes on a…”')
  })
  it('says nothing when there is nothing to name', () => {
    expect(carryFromLine(null)).toBeNull()
    expect(carryFromLine([{ kind: 'project', title: 'Going Analogue' }], 'Going Analogue')).toBeNull()
  })
})
