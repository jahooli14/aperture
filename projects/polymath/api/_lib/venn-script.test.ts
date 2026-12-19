import { describe, it, expect } from 'vitest'
import { parseVennJson, draftCheckedScript, lensVerdict, OWN_LENS_NOTE, sameQuestionAs, SAME_EPISODE_SIM, bookTitle, namesBook, strayQuote, stagedFight, mindReading, strayFigure, type DraftDeps } from './venn-script'
import type { FactCheck } from './fact-check'

const turns = Array.from({ length: 12 }, (_, i) => ({ who: i % 2 ? 'B' : 'A', line: `Line number ${i} about the work.` }))
const script = (fact: string) =>
  JSON.stringify({ title: 'T', summary: 'S', threads: ['Book'], outside_lens: 'loose summary', outside_fact: fact, carry: 'Look at one thing.', turns })

function deps(drafts: string[], verdicts: FactCheck['verdict'][]) {
  const prompts: string[] = []
  const checked: string[] = []
  const d: DraftDeps = {
    draft: async p => {
      prompts.push(p)
      return drafts.shift() ?? ''
    },
    check: async claim => {
      checked.push(claim)
      return { verdict: verdicts.shift() ?? 'unsure', why: 'overstated' }
    },
  }
  return { d, prompts, checked }
}

const opts = (hasTaste = true) => ({ maxTurns: 44, maxTokens: 4096, deadline: Date.now() + 240_000, hasTaste, trace: [] as string[] })

describe('parseVennJson', () => {
  it('reads the outside fact and keeps voices alternating', () => {
    const s = parseVennJson(script('Imprimatura is a stain laid on a canvas first.'), 44)!
    expect(s.outside_fact).toBe('Imprimatura is a stain laid on a canvas first.')
    expect(s.turns.every((t, i) => i === 0 || t.who !== s.turns[i - 1].who)).toBe(true)
  })
  it('reads the project the takeaway is tried on', () => {
    const raw = JSON.parse(script('A fact.'))
    expect(parseVennJson(JSON.stringify({ ...raw, carry_project: 'Going Analogue' }), 44)!.carry_project).toBe('Going Analogue')
    expect(parseVennJson(script('A fact.'), 44)!.carry_project).toBe('')
  })
  it('says the takeaway once, even when the listener line follows it', () => {
    const raw = JSON.parse(script('A fact.'))
    const closing = [...turns, { who: 'A', line: 'Look at one thing.' }, { who: 'B', line: 'And anyone else can try their own.' }]
    const s = parseVennJson(JSON.stringify({ ...raw, turns: closing }), 44)!
    expect(s.turns.filter(t => t.line === 'Look at one thing.')).toHaveLength(1)
    expect(parseVennJson(script('A fact.'), 44)!.turns.at(-1)!.line).toBe('Look at one thing.')
  })
  it('refuses a script too short to be an episode', () => {
    expect(parseVennJson(JSON.stringify({ turns: turns.slice(0, 4) }), 44)).toBeNull()
  })
})

describe('lensVerdict', () => {
  const s = parseVennJson(script('A fact.'), 44)!
  it('ships only a true fact', () => {
    expect(lensVerdict(s, { verdict: 'true' })).toBe('ship')
    expect(lensVerdict(s, { verdict: 'unsure' })).toBe('redraft')
    expect(lensVerdict(s, null)).toBe('redraft')
  })
  it('ships a script with no outside fact', () => {
    expect(lensVerdict({ ...s, outside_fact: '' }, null)).toBe('ship')
  })
})

describe('draftCheckedScript', () => {
  it('ships a checked fact and shows that line, not the looser summary', async () => {
    const { d } = deps([script('Factory Records numbered its posters.')], ['true'])
    const s = await draftCheckedScript('P', opts(), d)
    expect(s.outside_lens).toBe('Factory Records numbered its posters.')
  })

  it('redrafts once, telling the model what failed', async () => {
    const { d, prompts } = deps([script('Registrars have a strict rule.'), script('Imprimatura is a stain.')], ['false', 'true'])
    const s = await draftCheckedScript('P', opts(), d)
    expect(s.outside_fact).toBe('Imprimatura is a stain.')
    expect(prompts[1]).toContain('Registrars have a strict rule.')
    expect(prompts[1]).toContain('overstated')
  })

  it('falls back to their own favourite after two failed facts', async () => {
    const { d, prompts, checked } = deps([script('A'), script('B'), script('')], ['false', 'unsure'])
    const s = await draftCheckedScript('P', opts(), d)
    expect(s.outside_fact).toBe('')
    expect(prompts[2]).toContain(OWN_LENS_NOTE)
    expect(checked).toEqual(['A', 'B'])
  })

  it('never ships an unchecked fact: no favourites, two failures, it gives up', async () => {
    const { d } = deps([script('A'), script('B'), script('C')], ['false', 'false', 'true'])
    await expect(draftCheckedScript('P', opts(false), d)).rejects.toThrow(/check/)
  })

  it('gives up after two unreadable drafts', async () => {
    const { d } = deps(['nope', '{"turns": []}'], [])
    await expect(draftCheckedScript('P', opts(), d)).rejects.toThrow(/clean script/)
  })

  it('stops when there is no time left for audio', async () => {
    const { d, prompts } = deps([script('A')], ['true'])
    await expect(draftCheckedScript('P', { ...opts(), deadline: Date.now() + 10_000 }, d)).rejects.toThrow()
    expect(prompts).toHaveLength(0)
  })
})

describe('the same question as a past episode', () => {
  const past = [{ title: 'Why every project wants its own container', summary: null }, { title: 'When logging off needs an audience', summary: null }]

  it('names the past episode at or above the line, closest first', () => {
    expect(sameQuestionAs([0.81, 0.71], past)).toBe('Why every project wants its own container')
    expect(sameQuestionAs([0.80, 0.85], past)).toBe('When logging off needs an audience')
    expect(sameQuestionAs([SAME_EPISODE_SIM - 0.01, 0.6], past)).toBeNull()
  })

  it('redrafts once when it repeats, telling the model which one', async () => {
    const { d, prompts } = deps([script(''), script('')], [])
    let asked = 0
    d.repeats = async () => (asked++ === 0 ? 'Why every project wants its own container' : null)
    const s = await draftCheckedScript('P', opts(), d)
    expect(s.title).toBe('T')
    expect(prompts).toHaveLength(2)
    expect(prompts[1]).toContain('SAME QUESTION AS A PAST EPISODE: "Why every project wants its own container"')
  })

  it('never redrafts twice for a repeat, and records rather than run out of time', async () => {
    const { d, prompts } = deps([script(''), script('')], [])
    d.repeats = async () => 'Why every project wants its own container'
    await draftCheckedScript('P', opts(), d)
    expect(prompts).toHaveLength(2)

    const tight = deps([script('')], [])
    tight.d.repeats = async () => 'Why every project wants its own container'
    await draftCheckedScript('P', { ...opts(), deadline: Date.now() + 100_000 }, tight.d)
    expect(tight.prompts).toHaveLength(1)
  })
})

describe('the picked book', () => {
  const bookTurns = (line: string) => [...turns.slice(0, 11), { who: 'B', line }]
  const withLine = (line: string) =>
    JSON.stringify({ title: 'T', summary: 'S', threads: [], outside_lens: '', outside_fact: 'A fact.', carry: 'Look at one thing.', turns: bookTurns(line) })

  it('reads the title out of a list line', () => {
    expect(bookTitle('A monster calls (on their "Books to read" list)')).toBe('A monster calls')
    expect(bookTitle('Flowers for Algernon (on their "Books" list, rated 5/5)')).toBe('Flowers for Algernon')
  })
  it('knows when the script names it, give or take "the" and case', () => {
    expect(namesBook(parseVennJson(withLine('In A Monster Calls, the yew tree tells three stories.'), 44)!, 'A monster calls')).toBe(true)
    expect(namesBook(parseVennJson(withLine('In Flowers for Algernon, Charlie writes reports.'), 44)!, 'A monster calls')).toBe(false)
  })
  it('a draft that swaps the book gets one redraft told which book', async () => {
    const { d, prompts } = deps([withLine('Flowers for Algernon is told in reports.'), withLine('A Monster Calls has a yew tree.')], ['true'])
    const s = await draftCheckedScript('P', { ...opts(), book: 'A monster calls' }, d)
    expect(prompts).toHaveLength(2)
    expect(prompts[1]).toContain('"A monster calls"')
    expect(s.turns.some(t => t.line.includes('yew'))).toBe(true)
  })
})

describe('the book note sticks', () => {
  it('a later redraft for a failed fact is still told which book', async () => {
    const line = (l: string) => JSON.stringify({ title: 'T', summary: 'S', threads: [], outside_lens: '', outside_fact: 'A fact.', carry: 'Look at one thing.', turns: [...turns.slice(0, 11), { who: 'B', line: l }] })
    const { d, prompts } = deps([line('Another book.'), line('Range by David Epstein.'), line('Range again.')], ['false', 'true'])
    await draftCheckedScript('P', { ...opts(), book: 'Range' }, d)
    expect(prompts).toHaveLength(3)
    expect(prompts[2]).toContain('"Range"')
    expect(prompts[2]).toContain('FAILED A WEB CHECK')
  })
})

describe('quotes in a pattern episode', () => {
  const said = ['Mar 2026: "I keep ending the chapter on a quiet note and it feels right"', 'Sep 2026: "the mix needs to finish quiet, like the last page"']
  const withLine = (line: string) =>
    JSON.stringify({ title: 'T', summary: 'S', threads: [], outside_lens: '', outside_fact: 'A fact.', carry: 'Look at one thing.', turns: [...turns.slice(0, 11), { who: 'B', line }] })
  it('lets through words they said, give or take case and punctuation', () => {
    const sc = parseVennJson(withLine('In March: "I keep ending the chapter on a quiet note". Then in September, "the mix needs to finish quiet".'), 44)!
    expect(strayQuote(sc, said)).toBeNull()
  })
  it('flags quoted words they never said, but not a short title', () => {
    expect(strayQuote(parseVennJson(withLine('You said "I always run away from loud endings in everything".'), 44)!, said)).toMatch(/run away/)
    expect(strayQuote(parseVennJson(withLine('It is like "Dazzle Ships" on that sleeve.'), 44)!, said)).toBeNull()
  })
  it('a draft with an invented quote gets one redraft told so', async () => {
    const { d, prompts } = deps([withLine('You said "I always run away from loud endings in everything".'), withLine('In March, "I keep ending the chapter on a quiet note".')], ['true'])
    const out = await draftCheckedScript('P', { ...opts(), captures: said }, d)
    expect(prompts).toHaveLength(2)
    expect(prompts[1]).toContain('QUOTED WORDS THEY NEVER SAID')
    expect(out.turns.some(t => t.line.includes('keep ending'))).toBe(true)
  })
})

describe('stagedFight', () => {
  const sc = (line: string) => parseVennJson(JSON.stringify({ title: 't', summary: 's', outside_fact: '', outside_lens: '', carry: 'c', carry_project: '', turns: Array.from({ length: 44 }, (_, i) => ({ speaker: i % 2 ? 'B' : 'A', line: i === 3 ? line : 'Okay so what does that look like.' })) }), 44)!
  it('flags scripted disagreement', () => {
    expect(stagedFight(sc('I disagree. A tint is a commitment.'))).toMatch(/disagree/)
    expect(stagedFight(sc("Okay, that is fair. It has to stay visible."))).toMatch(/fair/)
  })
  it('lets real talk through', () => {
    expect(stagedFight(sc('No, a tint is a commitment, and the paint shows it.'))).toBeNull()
  })
})

describe('mindReading', () => {
  const sc = (line: string) => parseVennJson(JSON.stringify({ title: 't', summary: 's', outside_fact: '', outside_lens: '', carry: 'c', carry_project: '', turns: Array.from({ length: 44 }, (_, i) => ({ speaker: i % 2 ? 'B' : 'A', line: i === 3 ? line : 'Okay so what does that look like.' })) }), 44)!
  it('flags what only they could say', () => {
    expect(mindReading(sc('Snow taught you that light comes from the ground.'))).toMatch(/taught/)
    expect(mindReading(sc('When you wait weeks you race to the end just to mark it down.'))).toMatch(/race/)
  })
  it('flags an invented cause or plan', () => {
    expect(mindReading(sc('Austria was white everywhere, and two months later the plan is to drop white.'))).toMatch(/plan is/)
    expect(mindReading(sc('What went off in mix eight might just be that the blend ran early.'))).toMatch(/might just be/)
  })
  it('flags a deed they only wondered about', () => {
    const said = ['Dec: "I wonder if saying less would make things more interesting."']
    expect(mindReading(sc('You kept the structure, but you started paring the text back.'), said)).toMatch(/paring/)
    expect(mindReading(sc('You said you wonder if saying less would help.'), said)).toBeNull()
  })
  it('lets plain talk through', () => {
    expect(mindReading(sc('In November you said chapter one is done.'))).toBeNull()
  })
})

describe('strayFigure', () => {
  const sc = (line: string) => parseVennJson(JSON.stringify({ title: 't', summary: 's', outside_fact: '', outside_lens: '', carry: 'c', carry_project: '', turns: Array.from({ length: 44 }, (_, i) => ({ speaker: i % 2 ? 'B' : 'A', line: i === 3 ? line : 'Okay so what does that look like.' })) }), 44)!
  const fact = 'The Millau Viaduct opened in 2004 and its tallest pier is 343 metres.'
  it('flags a figure the checked fact lacks', () => {
    expect(strayFigure(sc('The shortest pier is under two hundred feet.'), [fact])).toMatch(/two hundred/)
    expect(strayFigure(sc('The tallest pier is 343 metres.'), [fact])).toBeNull()
  })
  it('flags made-up durations and units', () => {
    expect(strayFigure(sc("You don't toss an hour of sound over four bars."), [fact])).toBeTruthy()
    expect(strayFigure(sc('Air carries zero pounds of gravel, ten pounds at most.'), [fact])).toMatch(/pounds/)
  })
  it('lets small counts and their own words through', () => {
    expect(strayFigure(sc('Do it in ten minutes on chapter 2.'), [fact])).toBeNull()
    expect(strayFigure(sc('You said 19 pages and 123 pages.'), ['19 pages done out of 123 pages'])).toBeNull()
  })
})

import { isChecked, scriptWords, tooShortNote, parseVennJson as parseJson, draftCheckedScript as draft } from './venn-script.js'
import { episodeSize } from './venn-arc.js'

describe('thread episodes (20 Dec 2026)', () => {
  const turn = (i: number) => ({ who: i % 2 ? 'B' : 'A', line: `This is turn number ${i} and it says a few plain things about the work.` })
  const json = (extra: Record<string, unknown>) => JSON.stringify({ title: 'T', summary: 'S', carry: 'Do a thing.', turns: Array.from({ length: 12 }, (_, i) => turn(i)), ...extra })

  it('reads several outside facts, and a single one as before', () => {
    const many = parseJson(json({ outside_facts: ['One fact here.', 'Two fact here.'] }), 44)!
    expect(many.outside_facts).toEqual(['One fact here.', 'Two fact here.'])
    expect(many.outside_fact).toBe('One fact here.')
    const one = parseJson(json({ outside_fact: 'Only one.' }), 44)!
    expect(one.outside_facts).toEqual(['Only one.'])
    expect(parseJson(json({}), 44)!.outside_facts).toEqual([])
  })

  it('knows a claim it already checked, give or take a word', () => {
    const k = ['In 1854 John Snow mapped cholera deaths on Broad Street in London and traced them to one water pump.']
    expect(isChecked('In 1854 John Snow mapped the cholera deaths on Broad Street in London and traced them to a water pump.', k)).toBe(true)
    expect(isChecked('In 1912 a tailor jumped from the Eiffel Tower.', k)).toBe(false)
  })

  it('sizes a thread episode at about four minutes, shorter with no outside case', () => {
    expect(episodeSize(false, 'thread').words).toBe(620)
    expect(episodeSize(false, 'thread').minutes).toBe('4-minute')
    expect(episodeSize(false, 'thread', 0).words).toBe(380)
    expect(episodeSize(false, 'question').words).toBe(720)
  })

  it('redrafts once when the script is too short, then lets it through', async () => {
    const short = parseJson(json({}), 44)!
    expect(scriptWords(short)).toBeGreaterThan(100)
    expect(tooShortNote(200, 600)).toMatch(/200 WORDS/)
    let drafts = 0
    const out = await draft('p', { maxTurns: 44, maxTokens: 1000, deadline: Date.now() + 300_000, hasTaste: false, trace: [], minWords: 5000 }, {
      draft: async () => { drafts++; return json({}) },
      check: async () => ({ verdict: 'true' }),
    })
    expect(drafts).toBe(2)
    expect(out.turns.length).toBeGreaterThan(10)
  })

  it('checks only the facts it has not already checked, all together, and ships when all hold', async () => {
    const checked: string[] = []
    const out = await draft('p', { maxTurns: 44, maxTokens: 1000, deadline: Date.now() + 300_000, hasTaste: false, trace: [], known: ['Snow mapped cholera deaths on Broad Street in London in 1854.'] }, {
      draft: async () => json({ outside_facts: ['Snow mapped cholera deaths on Broad Street in London in 1854.', 'A brand new claim about bridges.'] }),
      check: async c => { checked.push(c); return { verdict: 'true' } },
    })
    expect(checked).toEqual(['A brand new claim about bridges.'])
    expect(out.outside_lens).toMatch(/Snow/)
    expect(out.outside_lens).toMatch(/bridges/)
  })

  it('falls back to no outside facts after two failed checks', async () => {
    let n = 0
    const notes: string[] = []
    const out = await draft('p', { maxTurns: 44, maxTokens: 1000, deadline: Date.now() + 300_000, hasTaste: false, trace: [], known: [] }, {
      draft: async p => { notes.push(p); n++; return n < 3 ? json({ outside_facts: ['A bad claim number ' + n] }) : json({}) },
      check: async () => ({ verdict: 'false', why: 'no' }),
    })
    expect(n).toBe(3)
    expect(notes[2]).toMatch(/THEIR THINGS above alone/)
    expect(out.outside_facts).toEqual([])
  })
})

describe('mind-reading, second pass (20 Dec 2026)', () => {
  const mk = (line: string) => ({ title: 'T', summary: '', threads: [], outside_lens: null, outside_fact: '', outside_facts: [], carry: '', carry_project: '', turns: [{ who: 'A' as const, line }] })
  it('catches told feelings and invented deeds', () => {
    expect(mindReading(mk("It makes total sense why you'd want twenty hours to be the number."))).toBeTruthy()
    expect(mindReading(mk('You mentally draw a boundary around where it stops.'))).toBeTruthy()
    expect(mindReading(mk('You figured that meant another twenty hours.'), ['I did eleven pages'])).toBeTruthy()
  })
  it('lets their own words through', () => {
    expect(mindReading(mk('You figured it out in March.'), ['I figured it out'])).toBeNull()
  })
})
