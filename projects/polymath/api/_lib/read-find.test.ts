import { describe, it, expect } from 'vitest'
import { shortQuote, pickSeed, seedLead, parseReadFind, buildReadFindPrompt, sameLink, type Seed } from './read-find.js'

describe('shortQuote', () => {
  it('takes the first sentence, verbatim', () => {
    expect(shortQuote('Walked past the allotments and every shed had a different door. Odd.')).toBe(
      'Walked past the allotments and every shed had a different door',
    )
  })
  it('is null for a note too thin to seed anything', () => {
    expect(shortQuote('Buy milk.')).toBeNull()
    expect(shortQuote(null)).toBeNull()
  })
  it('cuts a very long sentence', () => {
    const long = Array.from({ length: 40 }, (_, i) => `word${i}`).join(' ')
    expect(shortQuote(long)!.split(' ').length).toBeLessThanOrEqual(22)
  })
})

describe('pickSeed', () => {
  const seeds: Seed[] = [
    { kind: 'note', text: 'zebras are like dazzle ships' },
    { kind: 'list', text: 'Flowers for Algernon', listTitle: 'Books' },
    { kind: 'project', text: 'Going Analogue' },
  ]
  it('never reuses a seed already used', () => {
    expect(pickSeed(seeds, seeds.map(s => s.text), null)).toBeNull()
    const s = pickSeed(seeds, ['zebras are like dazzle ships', 'Going Analogue'], null)
    expect(s?.text).toBe('Flowers for Algernon')
  })
  it('moves off the kind it just used', () => {
    for (const r of [0, 0.5, 0.99]) expect(pickSeed(seeds, [], 'note', () => r)?.kind).not.toBe('note')
  })
  it('falls back to the same kind when nothing else is left', () => {
    expect(pickSeed([seeds[0]], [], 'note')?.kind).toBe('note')
  })
})

describe('seedLead', () => {
  it('quotes a note in their words', () => {
    expect(seedLead({ kind: 'note', text: 'every shed had a different door' })).toBe('Because you said: “every shed had a different door”')
  })
  it('names the list for a list item', () => {
    expect(seedLead({ kind: 'list', text: 'Flowers for Algernon', listTitle: 'Books' })).toContain('on your Books list')
  })
})

describe('parseReadFind', () => {
  const good = '{"title":"The sound of rural silence","why":"A recordist explains why every quiet place still hums.","url":"https://longreads.com/silence"}'
  it('reads a good answer', () => {
    expect(parseReadFind(good).find?.url).toBe('https://longreads.com/silence')
  })
  it('accepts nothing', () => {
    expect(parseReadFind('{"none": true}').find).toBeNull()
  })
  it('drops a roundup', () => {
    expect(parseReadFind(good.replace('The sound of rural silence', '10 best ways to hear silence')).find).toBeNull()
  })
  it('drops a link that is not https', () => {
    expect(parseReadFind(good.replace('https', 'http')).find).toBeNull()
  })
  it('drops jargon in the reason', () => {
    expect(parseReadFind(good.replace('A recordist explains why every quiet place still hums.', 'This unlocks synergies.')).find).toBeNull()
  })
  it('drops a long reason', () => {
    expect(parseReadFind(good.replace('A recordist explains why every quiet place still hums.', Array(40).fill('word').join(' '))).find).toBeNull()
  })
})

describe('buildReadFindPrompt', () => {
  it('repeats the plain-English rule with an anti-example and hands over what was turned down', () => {
    const p = buildReadFindPrompt({ kind: 'note', text: 'zebras are like dazzle ships' }, [{ title: 'Old one', verdict: 'dismissed' }])
    expect(p).toContain('Bad why')
    expect(p).toContain('Old one')
    expect(p).toContain('zebras are like dazzle ships')
  })
})

describe('sameLink', () => {
  it('ignores www, trailing slash and tracking', () => {
    expect(sameLink('https://www.x.com/a/?utm=1', 'https://x.com/a')).toBe(true)
    expect(sameLink('https://x.com/a', 'https://x.com/b')).toBe(false)
  })
})
