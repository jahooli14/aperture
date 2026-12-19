import { describe, it, expect } from 'vitest'
import { readTakeAct, buildTakeActPrompt } from './take-act.js'
import { readStuckDraft } from './stuck-fix.js'
import { readLedger, ledgerHash } from './ledger.js'
import { readFirstMakes, buildFirstMakePrompt } from './first-make.js'

const actIn = { take: 'Old maps left blanks where nobody had been.', title: 'Paint again', description: 'I used to paint at uni', said: null, made: null }

describe('take-act', () => {
  it('keeps a small hands-on act', () => {
    const a = readTakeAct({ kind: 'act', act: 'On a scrap of paper, paint the sea and leave one corner blank', minutes: 12 }, actIn)
    expect(a).toEqual({ act: 'On a scrap of paper, paint the sea and leave one corner blank.', minutes: 10 })
  })
  it('says none honestly', () => {
    expect(readTakeAct({ kind: 'none', act: '' }, actIn)).toBeNull()
  })
  it('drops thinking dressed as doing', () => {
    expect(readTakeAct({ kind: 'act', act: 'Reflect on what you would leave blank', minutes: 10 }, actIn)).toBeNull()
    expect(readTakeAct({ kind: 'act', act: 'Imagine a painting with a blank corner', minutes: 10 }, actIn)).toBeNull()
  })
  it('drops a name nobody said', () => {
    expect(readTakeAct({ kind: 'act', act: 'Paint a blank corner the way Turner did', minutes: 10 }, actIn)).toBeNull()
  })
  it('caps the time at half an hour', () => {
    expect(readTakeAct({ kind: 'act', act: 'Paint one small sea on a scrap', minutes: 90 }, actIn)?.minutes).toBe(30)
  })
  it('tells a thin corpus to keep it tiny', () => {
    const p = buildTakeActPrompt(actIn)
    expect(p).toContain('Nothing made for it yet.')
    expect(p).not.toContain('Do NOT suggest studio crafts')
  })
  it('steers 0-project take-act prompts toward zero-setup 5-10 minute mediums', () => {
    const p = buildTakeActPrompt({ take: 'Old maps left blanks.', title: 'Something small of your own', description: null, said: null, made: null, thoughts: ['the walk to the shop'] })
    expect(p).toContain('5 to 10 minutes with zero gear')
    expect(p).toContain('60-second voice clip')
    expect(p).toContain('one phone photo')
    expect(p).toContain('3 sentences or a short list of questions')
    expect(p).toContain('3-item curation')
    expect(p).toContain('Do NOT suggest studio crafts')
  })
})

const stuckIn = { problem: 'the scarf joint split when I bent it', title: 'Wooden canoe', description: 'a strip canoe', made: null }

describe('stuck-fix', () => {
  it('keeps a fix with a checkable claim, and a grounded step', () => {
    const d = readStuckDraft({ fix: 'Re-cut it at a longer taper.', claim: 'Scarf joints are cut at about 8:1.', step: 'Sand the split joint faces flat' }, stuckIn)
    expect(d.fix).toBe('Re-cut it at a longer taper.')
    expect(d.step).toBe('Sand the split joint faces flat.')
  })
  it('drops cheering and a fix with nothing to check', () => {
    expect(readStuckDraft({ fix: "Don't worry, everyone struggles with this!", claim: 'x is y', step: '' }, stuckIn).fix).toBeNull()
    expect(readStuckDraft({ fix: 'Re-cut it.', claim: '', step: '' }, stuckIn).fix).toBeNull()
  })
  it('drops a step that is not work', () => {
    expect(readStuckDraft({ fix: '', claim: '', step: 'Take a break and think about it' }, stuckIn).step).toBeNull()
  })
})

const ledgerIn = {
  title: 'Stripes', description: 'DJ mixes',
  pieces: [{ n: 5, line: 'Mix 5 — slow start, long blend' }, { n: 7, line: 'Mix 7 — key matched transitions' }],
  notes: ['the drops still feel rushed, I come in too early'],
}

describe('ledger', () => {
  it('keeps calm lines tied to real pieces', () => {
    const l = readLedger({ can: [{ text: 'Holds a long blend at the start', pieces: [5, 99] }], still: 'the drops still feel rushed', size_up: '', size_up_title: '' }, ledgerIn)
    expect(l?.can).toEqual([{ text: 'Holds a long blend at the start', pieces: [5] }])
    expect(l?.still).toBe('the drops still feel rushed')
  })
  it('drops praise and lines no piece proves', () => {
    expect(readLedger({ can: [{ text: 'Shows a real talent for blends', pieces: [5] }, { text: 'Mixes in key', pieces: [] }] }, ledgerIn)).toBeNull()
  })
  it('only quotes "still working on" from their own notes', () => {
    expect(readLedger({ can: [], still: 'struggles with confidence' }, ledgerIn)).toBeNull()
  })
  it('keeps a size up only when it is calm', () => {
    expect(readLedger({ can: [], size_up: 'Mixes 5 and 7 open slow: one set of both', size_up_title: 'One slow set' }, ledgerIn)?.size_up_title).toBe('One slow set')
    expect(readLedger({ can: [], size_up: 'A world-class festival set' }, ledgerIn)).toBeNull()
  })
  it('drops a size up the pieces never mention', () => {
    // Live, from a shelf of untitled paintings: nothing in the pieces says any of it.
    expect(readLedger({ can: [], size_up: 'A small series of canvases built entirely around single, forbidden visual rules.' }, ledgerIn)).toBeNull()
  })
  it('hashes what it read', () => {
    expect(ledgerHash(ledgerIn)).toBe(ledgerHash({ ...ledgerIn }))
    expect(ledgerHash(ledgerIn)).not.toBe(ledgerHash({ ...ledgerIn, notes: [] }))
  })
})

describe('first-make', () => {
  const thoughts = ['My nan kept every bus ticket she ever had', 'the light on the kitchen tiles at 7am is orange']
  it('keeps a small thing quoted from their thought', () => {
    const m = readFirstMakes({ makes: [{ title: 'A wall of bus tickets', first: 'Lay out ten tickets on the table.', quote: 'kept every bus ticket' }] }, thoughts)
    expect(m).toHaveLength(1)
  })
  it('drops a quote they never said, and clichés', () => {
    expect(readFirstMakes({ makes: [
      { title: 'A tile photo', first: 'Take one photo at 7am.', quote: 'the morning sun is gold' },
      { title: 'A podcast about nan', first: 'Record one minute.', quote: 'kept every bus ticket' },
    ] }, thoughts)).toEqual([])
  })
  it('steers first-make prompts toward zero-setup mediums and bans unmentioned studio crafts', () => {
    const p = buildFirstMakePrompt(thoughts)
    expect(p).toContain('zero-setup mediums doable in 5 to 10 minutes with zero gear')
    expect(p).toContain('60-second voice clip')
    expect(p).toContain('one phone photo')
    expect(p).toContain('3 sentences or a short list of questions')
    expect(p).toContain('3-item curation')
    expect(p).toContain('Do NOT suggest studio crafts')
  })
})

describe('gate fixes (13 Dec 2026)', () => {
  it('ledger drops a line the cited pieces do not back, and speed claims', () => {
    const inp = { title: 'Stripes', description: null, pieces: [{ n: 8, line: 'Stripe 8 by Zebra Crossing' }, { n: 5, line: 'Mix 5 — long blend' }], notes: [] }
    expect(readLedger({ can: [{ text: 'Records a longer continuous DJ mix', pieces: [8] }] }, inp)).toBeNull()
    expect(readLedger({ can: [{ text: 'Holds a long blend in a week', pieces: [5] }] }, inp)).toBeNull()
  })
  it('first-make talks to you, not about you', () => {
    expect(readFirstMakes({ makes: [{ title: 'Tickets in order', first: 'Lay them out in the order she got them.', quote: 'kept every bus ticket' }] }, ['My nan kept every bus ticket she ever had'])).toEqual([])
  })
  it('stuck keeps their own earlier fix only when they said it', () => {
    const inp = { problem: 'the mix is muddy again', title: 'EP', description: null, made: null, past: ['On demo 7 I fixed the mud by cutting 250Hz on the guitars.'] }
    expect(readStuckDraft({ before: 'I fixed the mud by cutting 250Hz on the guitars', fix: '', claim: '', step: '' }, inp).before).toBe('I fixed the mud by cutting 250Hz on the guitars')
    expect(readStuckDraft({ before: 'I always use a reference track', fix: '', claim: '', step: '' }, inp).before).toBeNull()
  })
  it('a take with no project yet starts something, written to you', () => {
    const inp = { take: 'Old maps left blanks.', title: 'Something small of your own', description: null, said: null, made: null, thoughts: ['the walk to the shop is the best bit of my day'] }
    expect(readTakeAct({ kind: 'act', act: 'Draw the walk to the shop and leave one stretch blank', minutes: 15, title: 'A map of the shop walk' }, inp)?.title).toBe('A map of the shop walk')
    expect(readTakeAct({ kind: 'act', act: 'Draw the walk she takes to the shop', minutes: 15, title: 'Her walk' }, inp)).toBeNull()
  })
})

