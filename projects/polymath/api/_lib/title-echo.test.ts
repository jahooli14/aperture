import { describe, it, expect } from 'vitest'
import { stripTitleEcho, leadWords } from './title-echo'

describe('stripTitleEcho', () => {
  it('strips an unquoted app title before their words (real note, 12 Dec)', () => {
    const t = "So, something I'm mulling on is so with going over log, I'm just doing a full pass"
    const b = "Rewriting log for maximum impact through brevity - So, something I'm mulling on is so with going over log, I'm just doing a full pass"
    expect(stripTitleEcho(b, t)).toBe("So, something I'm mulling on is so with going over log, I'm just doing a full pass")
  })

  it('handles filler and stutters the cleanup removed', () => {
    const t = 'So the the Willow table was always, um, meant to be a side table'
    const b = 'Willow block clarification: The Willow table was always meant to be a side table'
    expect(stripTitleEcho(b, t)).toBe('The Willow table was always meant to be a side table')
  })

  it('strips the old "Spark response" label', () => {
    expect(stripTitleEcho('Spark response - This one is irrelevant. Thanks.', 'This one is irrelevant. Thanks.'))
      .toBe('This one is irrelevant. Thanks.')
  })

  it('keeps a body that already starts with their words', () => {
    const t = "I've done mix eight - first long mix I've done"
    expect(stripTitleEcho("I've done mix eight - first long mix I've done", t)).toBe("I've done mix eight - first long mix I've done")
  })

  it('keeps a body when the rest is not their words', () => {
    const t = 'Mouses are really good.'
    expect(stripTitleEcho('Animals: mice are great - honestly', t)).toBe('Animals: mice are great - honestly')
  })

  it('never strips past a long opener', () => {
    const t = 'Short thing I said'
    const b = 'x'.repeat(200) + ' - Short thing I said'
    expect(stripTitleEcho(b, t)).toBe(b)
  })

  it('without a transcript, only a quoted title goes', () => {
    expect(stripTitleEcho('"Wardrobe Comfort Investments" - I have been thinking', null)).toBe('I have been thinking')
    expect(stripTitleEcho('Wardrobe - I have been thinking', null)).toBe('Wardrobe - I have been thinking')
  })

  it('leadWords drops filler and repeats', () => {
    expect(leadWords('Um, so the the Willow table')).toEqual(['the', 'willow', 'table'])
  })
})
