import { describe, it, expect } from 'vitest'
import { countsSomething, ago, readInsight, numbersAreTheirs, echoesSaid, earlierThan, buildInsightPrompt } from './update-insight'

const said = "I've just finished the full rewrite on chapter one. That's 11 pages done out of 135. Taken me two hours, so probably another 20 hours."
const earlier = [{ text: "Rewriting each line that comes across as AI, on page 3 out of 147.", at: '2026-12-12T08:10:00Z' }]
const j = (noticed: string) => JSON.stringify({ working: 'x', noticed })

describe('readInsight', () => {
  it('keeps a true line built from both updates', () => {
    expect(readInsight(j('You gained 8 pages done today, and the book shrunk by 12 pages.'), said, earlier))
      .toBe('You gained 8 pages done today, and the book shrunk by 12 pages.')
  })
  it('drops a number they never gave', () => {
    expect(readInsight(j('Another 20 hours puts you around 120 pages in total.'), said, earlier)).toBeNull()
  })
  it('drops their own words played back', () => {
    expect(readInsight(j('You are on page 11 of 135 now.'), said, earlier)).toBeNull()
    expect(readInsight(j('Chapter 1 is finished now.'), said, earlier)).toBeNull()
  })
  it('drops a line with no number in it', () => {
    expect(readInsight(j('You finished chapter two today, after rewriting chapter one earlier today.'), said, earlier)).toBeNull()
  })
  it('drops praise, advice, none and junk', () => {
    expect(readInsight(j('Great progress, 8 pages since this morning!'), said, earlier)).toBeNull()
    expect(readInsight(j('none'), said, earlier)).toBeNull()
    expect(readInsight('not json', said, earlier)).toBeNull()
  })
})

describe('numbersAreTheirs', () => {
  it('allows sums, differences and simple division of their numbers', () => {
    expect(numbersAreTheirs('8 pages, 124 to go, about 10 more evenings', ['page 3', '11 of 135 in 2 hours, 20 more hours'])).toBe(true)
    expect(numbersAreTheirs('about 7 evenings', ['11 of 135'])).toBe(false)
  })
})

describe('echoesSaid', () => {
  it('needs a number that is not in what they just said', () => {
    expect(echoesSaid('11 pages of 135', said)).toBe(true)
    expect(echoesSaid('8 more than this morning', said)).toBe(false)
  })
})

describe('earlierThan', () => {
  it('ignores a resend minutes before', () => {
    const now = '2026-12-12T08:10:10Z'
    expect(earlierThan([{ text: 'a', at: '2026-12-12T08:10:01Z' }, { text: 'b', at: '2026-12-11T08:00:00Z' }], now).map(e => e.text)).toEqual(['b'])
  })
  it('keeps only the newer of two sends minutes apart', () => {
    const now = '2026-12-13T11:02:00Z'
    const ups = [
      { text: 'page 3 of 1_7', at: '2026-12-12T08:10:01Z' },
      { text: 'page 3 of 147', at: '2026-12-12T08:10:10Z' },
      { text: 'chapter one', at: '2026-12-12T21:11:00Z' },
    ]
    expect(earlierThan(ups, now).map(e => e.text)).toEqual(['chapter one', 'page 3 of 147'])
  })
})

describe('buildInsightPrompt', () => {
  it('shows their earlier words with a plain when', () => {
    const p = buildInsightPrompt({ title: 'Book', said, earlier, now: '2026-12-12T21:11:00Z' })
    expect(p).toContain('earlier today: "Rewriting each line')
    expect(p).toContain('"none"')
  })
})

describe('ago', () => {
  it('goes by their calendar, not hours', () => {
    expect(ago('2026-12-12T21:11:00Z', '2026-12-13T11:02:00Z')).toBe('last night')
    expect(ago('2026-12-12T08:10:00Z', '2026-12-13T11:02:00Z')).toBe('yesterday')
    expect(ago('2026-12-13T08:10:00Z', '2026-12-13T11:02:00Z')).toBe('earlier today')
    expect(ago('2026-12-10T08:10:00Z', '2026-12-13T11:02:00Z')).toBe('3 days ago')
  })
  it('uses the clock it is given', () => {
    expect(ago('2026-12-13T02:00:00Z', '2026-12-13T11:02:00Z', 'America/Los_Angeles')).toBe('last night')
  })
})

describe('countsSomething', () => {
  it('a chapter or mix number names a thing, it does not count one', () => {
    expect(countsSomething('That is chapter 2 finished since last night.')).toBe(false)
    expect(countsSomething('Mix 8 is out, two weeks after mix 7.')).toBe(false)
  })
  it('a count passes, even beside a label', () => {
    expect(countsSomething('You wrote 8 pages since last night, and the book is 12 pages shorter.')).toBe(true)
    expect(countsSomething('Chapter 2 took 3 evenings.')).toBe(true)
  })
})

describe('readInsight drops a labelled number', () => {
  it('drops "chapter 2 finished" (the book, 13 Dec)', () => {
    const raw = JSON.stringify({ noticed: 'That is chapter 2 finished since last night.' })
    expect(readInsight(raw, 'First two chapters seem good. Second chapter is quite short.', [{ text: 'Finished chapter one, 11 pages done out of 135.', at: '2026-12-12T21:11:00Z' }])).toBeNull()
  })
})
