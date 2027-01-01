import { describe, it, expect } from 'vitest'
import {
  quoteIsReal, resolveEvidence, specifics, unsupportedSpecifics, ordinalSupported,
  offersAChoice, isClosed, checkCandidate, crossesLiveProject, crossingDepth, judgePercent, judgeRank, parseJudgeScores, readsAnInnerState,
  rowNaming, pickSeeds, pickLinePairs, type Candidate, type JudgeScore,
} from './mull.js'
import type { Corpus, CorpusRow } from './mull-corpus.js'

const row = (ref: string, text: string, extra: Partial<CorpusRow> = {}): CorpusRow =>
  ({ kind: 'memory', id: ref.toLowerCase(), captureId: ref.toLowerCase(), ref, projectId: null, title: '', text, meta: '', ...extra })

const ROWS = [
  row('N1', 'Ten more proper conversations with dad, probably, and we spend them on the greenhouse.', { meta: '14 March 2025' }),
  row('N2', "It only works if it's one take. The second take is always worse.", { meta: '2 June 2025' }),
  row('P1', 'A novel where characters get swapped out partway through', { kind: 'project', title: 'The book', meta: 'active, started 10 January 2024' }),
]
const CORPUS: Corpus = { rows: ROWS, byRef: new Map(ROWS.map(r => [r.ref, r])), projectIdByTitle: new Map(), text: '' }

const candidate = (question: string, evidence = [
  { ref: 'N2', quote: "it only works if it's one take" },
  { ref: 'P1', quote: 'characters get swapped out partway through' },
]): Candidate => ({ question, evidence, noticing: '', stake: '', project: null })

describe('quoteIsReal', () => {
  it('matches across retyped punctuation, case and person', () => {
    expect(quoteIsReal('It only works if it is one take', ROWS[1].text)).toBe(true)
    expect(quoteIsReal('ten more proper conversations with your dad', ROWS[0].text)).toBe(true)
  })
  it('refuses words that are not there, and anything too short to mean anything', () => {
    expect(quoteIsReal('the third take is always worse', ROWS[1].text)).toBe(false)
    expect(quoteIsReal('dad', ROWS[0].text)).toBe(false)
  })
})

describe('resolveEvidence', () => {
  it('resolves a real quote to its cited row', () => {
    expect(resolveEvidence([{ ref: 'N1', quote: 'spend them on the greenhouse' }], CORPUS).rows.map(r => r.ref)).toEqual(['N1'])
  })
  it('finds the right row when the ref is wrong but the quote is real', () => {
    expect(resolveEvidence([{ ref: 'P1', quote: 'spend them on the greenhouse' }], CORPUS).rows.map(r => r.ref)).toEqual(['N1'])
  })
  it('reports a quote found nowhere, and counts one row once', () => {
    const r = resolveEvidence([
      { ref: 'N1', quote: 'spend them on the greenhouse' },
      { ref: 'N1', quote: 'ten more proper conversations' },
      { ref: 'N2', quote: 'nobody said this sentence ever' },
    ], CORPUS)
    expect(r.rows).toHaveLength(1)
    expect(r.bad).toHaveLength(1)
  })
})

describe('specifics', () => {
  it('picks out numbers and mid-sentence names, not sentence openers', () => {
    expect(specifics('Since March 2023 you rewrote Lena twice. What changed?')).toEqual(['march', '2023', 'lena'])
  })
  it('an ordinal is supported by the bare number', () => {
    expect(ordinalSupported('10th', 'on 10 january')).toBe(true)
    expect(ordinalSupported('11th', 'on 10 january')).toBe(false)
  })
  it('flags what no evidence row contains', () => {
    expect(unsupportedSpecifics('In March you said one take. What would Abbey Road say?', ['14 March 2025 one take'])).toEqual(['abbey', 'road'])
  })
})

describe('a real name the draft forgot to cite', () => {
  const FRIEND = row('N9', 'Mocked Alex Foley for wearing all black again, then felt bad.', { meta: '3 May 2025' })
  const rows = [...ROWS, FRIEND]
  const corpus: Corpus = { rows, byRef: new Map(rows.map(r => [r.ref, r])), projectIdByTitle: new Map(), text: '' }
  const take = 'One take, and the book swaps characters out. You mocked Alex Foley for all black.'

  it('adds the one row that holds the name, so the judge can read it', () => {
    const r = checkCandidate(candidate(take), corpus)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.grounded.rows.map(x => x.ref)).toContain('N9')
  })
  it('still rejects a name that is in no note', () => {
    const r = checkCandidate(candidate(take.replace('Alex Foley', 'Gordon Ramsay')), corpus)
    expect(r.ok).toBe(false)
  })
  it('never guesses a source for a number or a date', () => {
    expect(rowNaming(['2025'], ROWS.slice(0, 2), corpus)).toBeNull()
    expect(rowNaming(['alex', 'foley'], ROWS, corpus)?.ref).toBe('N9')
  })
})

describe('pickSeeds', () => {
  const mk = (n: number, kind: CorpusRow['kind']) => Array.from({ length: n }, (_, i) => row(`${kind[0].toUpperCase()}${i}`, `row ${kind} ${i}`, { kind, id: `${kind}${i}`, captureId: `${kind}${i}` }))
  const rows = [...mk(4, 'project'), ...mk(40, 'memory'), ...mk(3, 'list_item')]
  const corpus: Corpus = { rows, byRef: new Map(rows.map(r => [r.ref, r])), projectIdByTitle: new Map(), text: '' }
  let k = 0
  const rand = () => ((k = (k * 7 + 3) % 11) / 11)

  it('spreads over recent notes, older notes and list items, all different, never a project', () => {
    const seeds = pickSeeds(corpus, new Set(), 3, rand)
    expect(seeds).toHaveLength(3)
    expect(new Set(seeds.map(s => s.id)).size).toBe(3)
    expect(seeds.some(s => s.kind === 'list_item')).toBe(true)
    expect(seeds.some(s => s.kind === 'project')).toBe(false)
  })
  it('never starts from a row a recent take used', () => {
    const avoid = new Set(rows.filter(r => r.kind === 'list_item').map(r => r.id))
    expect(pickSeeds(corpus, avoid, 6, rand).every(s => s.kind === 'memory')).toBe(true)
  })
  it('returns fewer when the corpus is small', () => {
    const tiny: Corpus = { ...corpus, rows: rows.slice(0, 2) }
    expect(pickSeeds(tiny, new Set(), 4, rand).length).toBeLessThanOrEqual(2)
  })
})

describe('question shape', () => {
  it('a yes/no question is closed; an open one is not', () => {
    expect(isClosed('One take. Should the book be one take too?')).toBe(true)
    expect(isClosed('One take. What would the book look like in one take?')).toBe(false)
  })
  it('offersAChoice needs the opener and the alternative', () => {
    expect(offersAChoice('Does it stay, or does it go?')).toBe(true)
    expect(offersAChoice('What would it take to finish it, or to admit it is finished?')).toBe(false)
  })
})

describe('checkCandidate', () => {
  it('passes an honest two-row open question', () => {
    const r = checkCandidate(candidate("It only works if it's one take. The book swaps its characters out partway through. What would one take look like for the book?"), CORPUS)
    expect(r.ok).toBe(true)
  })
  it('counts dates and titles from the rows it cites as evidence', () => {
    const r = checkCandidate(candidate("In June you said it only works if it's one take. The book has been going since January 2024. What would one take look like for it?"), CORPUS)
    expect(r.ok).toBe(true)
  })
  it('refuses a date that is only in a row it does NOT cite', () => {
    const r = checkCandidate(candidate("In March you said it only works if it's one take. What would one take look like for the book?"), CORPUS)
    expect(r.ok).toBe(false)
  })
  it('one row of evidence is enough', () => {
    const r = checkCandidate(candidate('What would one take look like for the book?', [{ ref: 'N2', quote: "it only works if it's one take" }]), CORPUS)
    expect(r.ok).toBe(true)
  })
  it('refuses no evidence at all', () => {
    const r = checkCandidate(candidate('What would one take look like for the book?', []), CORPUS)
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/needs 1 real rows/) })
  })
  it('lets in the names from the outside fact it declares, and no others', () => {
    const ev = [{ ref: 'N2', quote: "it only works if it's one take" }]
    const take = 'One take only. Glenn Gould spliced his records from many takes. Is one take a rule or a mood?'
    expect(checkCandidate({ ...candidate(take, ev), outside: 'Glenn Gould spliced his records from many takes.' }, CORPUS).ok).toBe(true)
    expect(checkCandidate(candidate(take, ev), CORPUS).ok).toBe(false)
  })
  it('refuses the model explaining its own pattern', () => {
    const r = checkCandidate(candidate("One take, which mirrors how the book swaps characters. What would that look like?"), CORPUS)
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/explains the pattern/) })
  })
  it('passes a take: facts, then one committed claim, no question mark', () => {
    const r = checkCandidate(candidate("It only works if it's one take. The book swaps its characters out partway through. I think the book is not one take."), CORPUS)
    expect(r.ok).toBe(true)
  })
  it('refuses a take that hedges its claim', () => {
    const r = checkCandidate(candidate("It only works if it's one take. The book swaps its characters out partway through. Maybe the book could be one take."), CORPUS)
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/hedges/) })
  })
  it('does not blame a hedge that is only in their own quoted words', () => {
    const r = checkCandidate(candidate("It only works if it's one take, maybe. The book swaps its characters out partway through. I think the book is not one take."), CORPUS)
    expect(r.ok).toBe(true)
  })
  it('refuses a take that reads a feeling off the evidence, even when loose', () => {
    const t = "It only works if it's one take. The book swaps its characters out partway through. I think you're afraid of one take."
    expect(checkCandidate(candidate(t), CORPUS).ok).toBe(false)
    expect(checkCandidate(candidate(t), CORPUS, true).ok).toBe(false)
  })
  it('refuses "but secretly" -- the app cannot see what they secretly want', () => {
    const t = "It only works if it's one take. The book swaps its characters out partway through. I think you preach one take but secretly want a labyrinth."
    expect(checkCandidate(candidate(t), CORPUS).ok).toBe(false)
  })
  it('refuses a take that says what they value -- the live overreach', () => {
    const t = "It only works if it's one take. The book swaps its characters out partway through. I think you value starting things far more than finishing them."
    expect(checkCandidate(candidate(t), CORPUS)).toMatchObject({ ok: false, reason: expect.stringMatching(/feel or value/) })
    expect(checkCandidate(candidate(t), CORPUS, true).ok).toBe(false)
  })
  it('refuses "let yourself" -- permission is a motive', () => {
    const t = "It only works if it's one take. The book swaps its characters out partway through. I think you only let yourself do one take."
    expect(checkCandidate(candidate(t), CORPUS).ok).toBe(false)
  })
  it('refuses opening on a plan, as the live "For Going Analogue, you planned..." did', () => {
    const t = "For the book, you planned to swap characters out partway through. It only works if it's one take. I think the book is not one take."
    expect(checkCandidate(candidate(t), CORPUS)).toMatchObject({ ok: false, reason: 'opens by reciting a plan' })
  })
  it('refuses "probably" in the claim, and a claim long enough to be a theory', () => {
    const base = "It only works if it's one take. The book swaps its characters out partway through. "
    expect(checkCandidate(candidate(`${base}I think the book is probably not one take.`), CORPUS).ok).toBe(false)
    const long = `${base}I think the book is the one place where you keep going back and changing what you already did before anyone reads it.`
    expect(checkCandidate(candidate(long), CORPUS)).toMatchObject({ ok: false, reason: expect.stringMatching(/theory/) })
  })
  it('loose skips the shape gates but never the honesty ones', () => {
    expect(checkCandidate(candidate('One take. Should the book be one take?'), CORPUS, true).ok).toBe(true)
    expect(checkCandidate(candidate('One take at Abbey Road. Should the book be one take?'), CORPUS, true).ok).toBe(false)
  })
})

describe('the judge', () => {
  const s = (o: Partial<JudgeScore>): JudgeScore =>
    ({ n: 1, revelation: 8, truth: 8, specific: 8, answerable: 8, verdict: 'ship', reason: '', ...o })

  it('turns the four scores into a percentage', () => {
    expect(judgePercent(s({}))).toBe(80)
    expect(judgePercent(s({ revelation: 10, truth: 10, specific: 10, answerable: 10 }))).toBe(100)
    expect(judgePercent(s({ revelation: 2, truth: 4, specific: 2, answerable: 4 }))).toBe(30)
  })
  it('marks an overreaching take down hard and ranks it last, but never removes it', () => {
    expect(judgePercent(s({ overreach: true }))).toBe(40)
    expect(judgeRank(s({ overreach: true }))).toBeLessThan(judgeRank(s({ revelation: 3, truth: 3, specific: 3, answerable: 3 })))
    expect(parseJudgeScores({ scores: [{ n: 1, revelation: 8, truth: 8, specific: 8, answerable: 8, overreach: true, verdict: 'ship' }] }, 1).get(1)?.overreach).toBe(true)
  })
  it('revelation outweighs everything else', () => {
    expect(judgeRank(s({ revelation: 10, specific: 6 }))).toBeGreaterThan(judgeRank(s({ revelation: 8, specific: 9 })))
  })
  it('refuses malformed scores rather than inventing them', () => {
    const scores = parseJudgeScores({ scores: [
      { n: 1, revelation: 8, truth: 8, specific: 8, answerable: 8, verdict: 'ship', reason: 'ok' },
      { n: 2, revelation: 11, truth: 8, specific: 8, answerable: 8, verdict: 'ship' },
      { n: 3, revelation: 8, truth: 8, specific: 8, verdict: 'ship' },
      { n: 9, revelation: 8, truth: 8, specific: 8, answerable: 8, verdict: 'ship' },
    ] }, 3)
    expect([...scores.keys()]).toEqual([1])
  })
})

describe('readsAnInnerState', () => {
  it('lets a want through when it is their own word', () => {
    expect(readsAnInnerState('I think you want a table you never have to clear.', ['I want the tools out all the time'])).toBeNull()
    expect(readsAnInnerState("I think you'd rather keep it.", ["I'd rather not show anyone"])).toBeNull()
  })
  it('names one that is not', () => {
    expect(readsAnInnerState('I think you want an audience.', ['four songs demoed, never sent'])).toBe('you want')
    expect(readsAnInnerState("I think you don't care about the ending.", ['wrote the ending twice'])).toBe('you care about')
  })
  it('leaves behaviour alone', () => {
    expect(readsAnInnerState('I think your projects stop the moment someone could see them.', [])).toBeNull()
  })
})


describe('crossesLiveProject', () => {
  const row = (over: Partial<CorpusRow> & { ref: string }): CorpusRow => ({
    kind: 'memory', id: over.ref, captureId: over.ref, projectId: null, title: '', text: 'x', meta: '', ...over,
  })
  const book = row({ ref: 'P1', kind: 'project', id: 'p-book', captureId: 'p-book', projectId: 'p-book' })
  const chapter = row({ ref: 'F1', kind: 'fragment', projectId: 'p-book' })
  const cutFrom = row({ ref: 'N9', captureId: 'F1' }) // the note chapter was cut from
  const dad = row({ ref: 'N1' })
  const otherFrag = row({ ref: 'F2', kind: 'fragment', projectId: 'p-mural' })
  const mural = row({ ref: 'P2', kind: 'project', id: 'p-mural', captureId: 'p-mural', projectId: 'p-mural' })
  const film = row({ ref: 'L1', kind: 'list_item' })
  const all = [book, chapter, cutFrom, dad, otherFrag, mural, film]
  const corpus: Corpus = { rows: all, byRef: new Map(all.map(r => [r.ref, r])), projectIdByTitle: new Map(), text: '' }

  it('crosses when it leans on the live project and a note about something else', () => {
    expect(crossesLiveProject([chapter, dad], corpus, 'p-book')).toBe(true)
    expect(crossesLiveProject([book, otherFrag], corpus, 'p-book')).toBe(true)
  })

  it('does not cross with nothing live, or staying inside the live project', () => {
    expect(crossesLiveProject([chapter, dad], corpus, null)).toBe(false)
    expect(crossesLiveProject([book, chapter], corpus, 'p-book')).toBe(false)
  })

  it('a note cut into the live project is not "outside" it', () => {
    expect(crossesLiveProject([chapter, cutFrom], corpus, 'p-book')).toBe(false)
  })

  it('a list item is an outside half too: taste they chose', () => {
    expect(crossesLiveProject([chapter, film], corpus, 'p-book')).toBe(true)
  })

  it("another project's plan is not an outside half: it's what they mean to make", () => {
    expect(crossesLiveProject([chapter, mural], corpus, 'p-book')).toBe(false)
  })

  it('the trifecta is the live project, a note about something else AND a list item', () => {
    expect(crossingDepth([chapter, dad, film], corpus, 'p-book')).toBe(2)
    expect(crossingDepth([book, otherFrag, film], corpus, 'p-book')).toBe(2)
    expect(crossingDepth([chapter, dad], corpus, 'p-book')).toBe(1)
    expect(crossingDepth([chapter, film], corpus, 'p-book')).toBe(1)
    expect(crossingDepth([chapter, cutFrom, film], corpus, 'p-book')).toBe(1)
    expect(crossingDepth([chapter, book], corpus, 'p-book')).toBe(0)
  })

  it('never crosses without the live project in it', () => {
    expect(crossesLiveProject([dad, otherFrag], corpus, 'p-book')).toBe(false)
  })
})

describe('pickLinePairs', () => {
  it('uses every line once before reusing any, and never pairs a line with itself', () => {
    const pairs = pickLinePairs(['a', 'b', 'c', 'd'], 2, () => 0.3)
    expect(pairs).toHaveLength(2)
    expect(new Set(pairs.flat()).size).toBe(4)
  })
  it('every pair touches a project when some line does', () => {
    const pairs = pickLinePairs(['shoes', 'sleep', 'the book', 'loops'], 3, () => 0.5, new Set(['the book']))
    expect(pairs.length).toBeGreaterThan(0)
    expect(pairs.every(p => p.includes('the book'))).toBe(true)
  })
  it('nothing to cross with fewer than two lines', () => {
    expect(pickLinePairs(['a'], 3)).toEqual([])
  })
})

describe('a name from the world the draft forgot to put in "outside"', () => {
  const take = 'Charlie Gordon keeps a diary that loses its grammar as he slips back. The book could lose a swapped character the same way, one sentence at a time.'
  it('ships only as part of the claim the web check reads', () => {
    const c = { ...candidate(take), outside: 'In Flowers for Algernon the diary entries lose their spelling as the narrator regresses.' }
    const r = checkCandidate(c, CORPUS)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.grounded.outside).toMatch(/Charlie Gordon keeps a diary/)
  })
  it('with no outside fact at all, it is still invented', () => {
    const r = checkCandidate(candidate(take), CORPUS)
    expect(r.ok).toBe(false)
  })
  it('never folds in a sentence about them: that is their notes, not the world', () => {
    const r = checkCandidate({ ...candidate('You rewrote chapter nine at Abbey Road. What would one take look like?'), outside: 'Abbey Road is a studio in London.' }, CORPUS)
    expect(r.ok).toBe(true) // Abbey Road is in the declared fact, so it may be named...
    const r2 = checkCandidate({ ...candidate('You rewrote chapter nine in Paris. What would one take look like?'), outside: 'Abbey Road is a studio in London.' }, CORPUS)
    expect(r2.ok).toBe(false) // ...but an invented detail about them is not sent to the web.
  })
})

describe('awe in the judge', () => {
  const base: JudgeScore = { n: 1, revelation: 7, truth: 8, specific: 7, answerable: 7, verdict: 'ship', reason: '' }
  it('counts in rank, and genuine insight outranks plainly-written trivia', () => {
    expect(judgeRank({ ...base, awe: 8 })).toBe(judgeRank(base) + 8)
    expect(parseJudgeScores({ scores: [{ ...base, awe: 9 }] }, 1).get(1)?.awe).toBe(9)
    const bareTrivia: JudgeScore = { n: 1, revelation: 2, truth: 10, specific: 2, answerable: 2, plain: 10, awe: 2, verdict: 'kill', reason: 'bare trivia' }
    const realInsight: JudgeScore = { n: 2, revelation: 8, truth: 9, specific: 8, answerable: 7, plain: 6, awe: 5, verdict: 'ship', reason: 'sharp' }
    expect(judgeRank(realInsight)).toBeGreaterThan(judgeRank(bareTrivia))
  })
  it('an older judge without it is scored as before', () => {
    expect(parseJudgeScores({ scores: [base] }, 1).get(1)?.awe).toBeUndefined()
    expect(judgePercent(base)).toBe(73)
  })
})
