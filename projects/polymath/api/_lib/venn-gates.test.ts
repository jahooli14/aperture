import { describe, it, expect } from 'vitest'
import {
  echoFiller, eitherOrEnding, genericProjectEnding,
  draftInsightScript, inventedSpecific, judgeNote, judgeShips, ownComparison, parseJudge, readsBack,
  scriptProblem, strayName, type InsightDraftDeps, type JudgeResult,
} from './venn-gates.js'
import { parseVennJson, type ParsedVennScript } from './venn-script.js'

const script = (lines: string[]): ParsedVennScript => ({
  title: 't', summary: 's', threads: [], outside_lens: 'Two views.', outside_fact: '', outside_facts: [], carry: 'Is it a clue?', carry_project: '',
  turns: lines.map((line, i) => ({ who: i % 2 ? 'B' : 'A', line })),
})

describe('readsBack', () => {
  const note = 'Yeah so the bit referencing the dog in the first two chapters needs to show up earlier like it is just really hard'
  it('catches a run of their own words, with or without quote marks', () => {
    expect(readsBack(script(['You said the bit referencing the dog in the first two chapters needs work.']), [note])).not.toBeNull()
    expect(readsBack(script(['You said "the dog needs to show up earlier, really hard" back then.']), [note])).not.toBeNull()
  })
  it('lets a paraphrase, a short fragment, and unrelated quoted titles through', () => {
    expect(readsBack(script([
      'You want the dog to show up sooner in the book.',
      'You called it "really hard".',
      'He wrote "The Architecture of Community Spaces" in 1962.',
    ]), [note])).toBeNull()
  })
})

describe('ownComparison', () => {
  it('catches the stock analogy that sank the last episode and other made-up comparisons', () => {
    for (const bad of [
      "It's like polishing the front door when the plumbing's not even done.",
      'Imagine a baker who never tastes the dough.',
      'That is a bit like building a house on sand.',
      'Honestly, that is the tip of the iceberg.',
      'Think of it as a slow burn.',
      'The insight here is that the tool can alter your attention.',
      'All three come down to capturing ideas.',
    ]) expect(ownComparison(script([bad]))).not.toBeNull()
  })
  it('lets craft words through that the stock phrase list would have caught', () => {
    expect(ownComparison(script(['Is the tone of the opening lines what builds the book, or is polishing sentences first the better order?']))).toBeNull()
  })
  it('lets plain talk through, including normal spoken "sounds like a / looks like a"', () => {
    expect(ownComparison(script([
      'Chekhov said a gun in act one has to go off. Another writer did the opposite.',
      'What would the dog do if it came in late?',
      'That sounds like a faster way to break it.',
      'On paper it looks like a trap.',
    ]))).toBeNull()
    expect(ownComparison(script(['That sounds like someone polishing the brass before the roof is on.']))).not.toBeNull()
  })
})

describe('inventedSpecific', () => {
  const allowed = ['Chapter 1 done, 19 of 123 pages. Chapter two next.', 'A novel about a man gathering fragments of a life in a house.']
  it('catches a chapter nobody mentioned and a count nobody gave', () => {
    expect(inventedSpecific(script(['You moved on to chapter five.']), allowed)).not.toBeNull()
    expect(inventedSpecific(script(['You finished the first four chapters.']), allowed)).not.toBeNull()
  })
  it('lets what they said through, in numerals or words', () => {
    expect(inventedSpecific(script(['Chapter two is next.', 'You are 19 pages in.', 'Chapter 2 it is.']), allowed)).toBeNull()
    expect(inventedSpecific(script(['Take one chapter at a time.', 'There are two parts to this.']), allowed)).toBeNull()
  })
})

describe('strayName', () => {
  it('catches a name that is in no source and lets sources and sentence starts through', () => {
    const allowed = ['A novel with a dog. Oscar is asleep.', 'In 1890 Chekhov wrote about a gun.']
    expect(strayName(script(['You mean the dog, Fluffy, right?']), allowed)).not.toBeNull()
    expect(strayName(script(['Chekhov wrote about a gun.', 'Fluffy is a good name though.', 'In March you said so.']), allowed)).toBeNull()
  })
})

describe('scriptProblem', () => {
  it('finds the first problem and nothing in a clean script', () => {
    const ctx = { theirWords: ['the dog needs to show up earlier'], allowed: ['the dog needs to show up earlier', 'Chapter 2 next'] }
    expect(scriptProblem(script(['Imagine a dog at a door.']), ctx)?.kind).toBe('comparison')
    expect(scriptProblem(script(['The dog could come in sooner.', 'One writer planted it early; another left it late.']), ctx)).toBeNull()
  })
})

describe('the judge', () => {
  it('reads the verdict and ships only a clean one', () => {
    const j = parseJudge('{"unsupported": [{"line": 3, "why": "no chapter five"}], "filler": [], "contradicts": [], "new_view": 7}')!
    expect(j.unsupported[0].line).toBe(3)
    expect(judgeShips(j)).toBe(false)
    const clean: JudgeResult = { unsupported: [], filler: [], contradicts: [], newView: 6, contrast: 7 }
    expect(judgeShips(clean)).toBe(true)
    expect(judgeShips({ ...clean, newView: 2 })).toBe(false)
    expect(judgeShips({ ...clean, contrast: 3 })).toBe(false)
    expect(judgeShips({ ...clean, contrast: null })).toBe(true)
    expect(parseJudge('garbage')).toBeNull()
  })
  it('tells the redraft which lines', () => {
    const j: JudgeResult = { unsupported: [{ line: 2, why: 'chapter five' }], filler: [], contradicts: [], newView: 6, contrast: 7 }
    expect(judgeNote(j, script(['one', 'You are on chapter five.']))).toMatch(/chapter five/)
  })
})

describe('draftInsightScript', () => {
  const goodLines = [
    'The dog shows up early in the draft.',
    'One writer leaves clues before anyone notices.',
    'Another waits until the final scene to reveal the stake.',
    'Both choices change how tension builds across pages.',
    'Readers forgive a late turn when the rhythm holds.',
    'Early signals create dread instead of surprise.',
    'Cutting back setup forces sharper dialogue.',
    'Keeping the setup lets quiet details carry weight.',
    'Neither method saves a flat ending.',
    'Timing decides whether the reveal lands.',
    'The middle bends around whichever clock you pick.',
    'Why would a reader forgive a late clue?',
  ]
  const good = JSON.stringify({
    title: 'T', summary: 'S', threads: ['a'], outside_lens: 'Two views on it.', outside_facts: [], carry: 'Why would a reader forgive a late clue?', carry_project: '',
    turns: goodLines.map((line, i) => ({ who: i % 2 ? 'B' : 'A', line })),
  })
  const bad = JSON.stringify({
    title: 'T', summary: 'S', threads: [], outside_lens: '', outside_facts: [], carry: 'Is it a clue?', carry_project: '',
    turns: goodLines.map((line, i) => ({ who: i % 2 ? 'B' : 'A', line: i === 4 ? "It's like polishing the front door when the plumbing's not done." : line })),
  })
  const opts = () => ({
    maxTurns: 40, deadline: Date.now() + 200_000, trace: [] as string[], theirWords: ['the dog'], allowed: ['the dog'], known: [],
    sources: { things: ['the dog'], state: null, outside: [] },
  })
  const clean: JudgeResult = { unsupported: [], filler: [], contradicts: [], newView: 7, contrast: 7 }
  const deps = (drafts: string[], judge: JudgeResult | null = clean): InsightDraftDeps & { calls: number } => {
    const d = { calls: 0 } as InsightDraftDeps & { calls: number }
    d.draft = async () => drafts[Math.min(d.calls++, drafts.length - 1)]
    d.judge = async () => judge
    d.check = async () => ({ verdict: 'true' })
    return d
  }
  it('redrafts a made-up comparison once, then ships the clean one', async () => {
    const d = deps([bad, good])
    const o = opts()
    const out = await draftInsightScript('p', o, d)
    expect(d.calls).toBe(2)
    expect(out.turns.length).toBeGreaterThanOrEqual(12)
    expect(o.trace.join('|')).toMatch(/comparison/)
  })
  it('records nothing when the comparison comes back, or the judge keeps failing', async () => {
    await expect(draftInsightScript('p', opts(), deps([bad, bad, bad]))).rejects.toThrow()
    const failing: JudgeResult = { unsupported: [{ line: 2, why: 'x' }], filler: [], contradicts: [], newView: 7, contrast: 7 }
    await expect(draftInsightScript('p', opts(), deps([good, good, good], failing))).rejects.toThrow()
  })
  it('ships on the code checks when the judge cannot run', async () => {
    const out = await draftInsightScript('p', opts(), deps([good], null))
    expect(out.title).toBe('T')
  })
  it('sanity: the fixture parses', () => {
    expect(parseVennJson(good, 40)).not.toBeNull()
  })
})

describe('eitherOrEnding', () => {
  const s = (carry: string): ParsedVennScript => ({ title: 't', summary: null, threads: [], outside_lens: null, outside_facts: [], carry, carry_project: '', turns: [{ who: 'A', line: 'Something.' }, { who: 'B', line: carry }] } as unknown as ParsedVennScript)
  it('catches a this-or-that closing question', () => {
    expect(eitherOrEnding(s('Is the dog a clue the reader should find, or a weight they should only feel?'))).toMatch(/or a weight/)
  })
  it('lets an open question through', () => {
    expect(eitherOrEnding(s('Why would a writer plant nothing early and still trust the reader to notice it late?'))).toBeNull()
  })
  it('ignores an earlier "or" when the last sentence is open', () => {
    expect(eitherOrEnding(s('You can plant early or late. Why does the reader forgive one and not the other?'))).toBeNull()
  })
})

describe('genericProjectEnding', () => {
  const s = (carry: string): ParsedVennScript => ({ title: 't', summary: null, threads: [], outside_lens: null, outside_facts: [], carry, carry_project: '', turns: [{ who: 'A', line: 'Something.' }, { who: 'B', line: carry }] } as unknown as ParsedVennScript)
  it('catches "your project" and "your work" in closing questions', () => {
    expect(genericProjectEnding(s('What would that cost your project?'))).toMatch(/your project/)
    expect(genericProjectEnding(s('Why does that matter for your work?'))).toMatch(/your work/)
  })
  it('lets named things through', () => {
    expect(genericProjectEnding(s('What would that cost the willow block?'))).toBeNull()
  })
})

describe('echoFiller', () => {
  it('catches short middle turns that echo the previous turn or drop empty reactions', () => {
    expect(echoFiller(script([
      'He cut half the words in one edit before publishing the book.',
      'Half the words gone in one edit?',
      'Why does cutting that deep change who owns the voice?',
    ]))).toMatch(/Half the words/)
    expect(echoFiller(script([
      'The bridge closed four months after opening.',
      'That has to sting.',
      'What would the builders have seen if they tested the deck first?',
    ]))).toMatch(/has to sting/)
  })
  it('lets substantive follow-ups through and never flags opening or closing turns', () => {
    expect(echoFiller(script([
      'He cut half the words in one edit before publishing the book.',
      'Wait, did the stories still sound like Carver after that?',
      'Why does cutting that deep change who owns the voice?',
    ]))).toBeNull()
  })
})

describe('judge pull scoring', () => {
  it('reads pull and rejects stiff briefings', () => {
    const j = parseJudge('{"unsupported": [], "filler": [], "contradicts": [], "contrast": 7, "new_view": 6, "pull": 3}')!
    expect(j.pull).toBe(3)
    expect(judgeShips(j)).toBe(false)
    expect(judgeNote(j, script(['one', 'two']))).toMatch(/STIFF BRIEFING/)
    expect(judgeShips({ ...j, pull: 7 })).toBe(true)
  })
})

describe('table-read punch-up pass', () => {
  const baseLines = [
    'The dog shows up early in the draft.',
    'One writer leaves clues before anyone notices.',
    'Another waits until the final scene to reveal the stake.',
    'Both choices change how tension builds across pages.',
    'Readers forgive a late turn when the rhythm holds.',
    'Early signals create dread instead of surprise.',
    'Cutting back setup forces sharper dialogue.',
    'Keeping the setup lets quiet details carry weight.',
    'Neither method saves a flat ending.',
    'Timing decides whether the reveal lands.',
    'The middle bends around whichever clock you pick.',
    'Why would a reader forgive a late clue?',
  ]
  const base = JSON.stringify({
    title: 'T', summary: 'S', threads: ['a'], outside_lens: 'Two views.', outside_facts: [], carry: 'Why would a reader forgive a late clue?', carry_project: '',
    turns: baseLines.map((line, i) => ({ who: i % 2 ? 'B' : 'A', line })),
  })
  const opts = () => ({
    maxTurns: 40, deadline: Date.now() + 200_000, trace: [] as string[], theirWords: ['the dog'], allowed: ['the dog'], known: [],
    sources: { things: ['the dog'], state: null, outside: [] },
  })
  const clean: JudgeResult = { unsupported: [], filler: [], contradicts: [], newView: 7, contrast: 7, pull: 7 }

  it('applies a clean punch-up and falls back if punch-up introduces a violation', async () => {
    const polished = JSON.stringify({
      carry: 'What breaks if the clue lands late?',
      turns: baseLines.map((line, i) => ({
        who: i % 2 ? 'B' : 'A',
        line: i === 0 ? 'So the dog shows up right at the start.' : i === 11 ? 'What breaks if the clue lands late?' : line,
      })),
    })
    const o1 = opts()
    const out1 = await draftInsightScript('p', o1, {
      draft: async () => base,
      judge: async () => clean,
      check: async () => ({ verdict: 'true' }),
      punchUp: async () => polished,
    })
    expect(out1.turns[0].line).toBe('So the dog shows up right at the start.')
    expect(o1.trace).toContain('punchup: applied')

    const broken = JSON.stringify({
      carry: 'What breaks if the clue lands late?',
      turns: baseLines.map((line, i) => ({
        who: i % 2 ? 'B' : 'A',
        line: i === 2 ? 'Imagine a house on sand.' : line,
      })),
    })
    const o2 = opts()
    const out2 = await draftInsightScript('p', o2, {
      draft: async () => base,
      judge: async () => clean,
      check: async () => ({ verdict: 'true' }),
      punchUp: async () => broken,
    })
    expect(out2.turns[2].line).toBe(baseLines[2])
    expect(o2.trace.some(t => t.startsWith('punchup skipped'))).toBe(true)
  })

  it('allows mid-sentence proper nouns in scriptProblem and preserves host_question through punch-up', async () => {
    const ctx = { theirWords: ['the mix'], allowed: ['the mix'] }
    expect(scriptProblem(script(['A clockmaker in Geneva put it on SoundCloud.']), ctx)).toBeNull()

    const withQ = JSON.stringify({
      title: 'T',
      summary: 'S',
      threads: ['a'],
      outside_lens: 'Two views.',
      outside_facts: [],
      carry: 'Why would a reader forgive a late clue?',
      carry_project: '',
      host_question: 'Which chapter still feels too guarded?',
      turns: baseLines.map((line, i) => ({ who: i % 2 ? 'B' : 'A', line })),
    })
    const polishedNoQ = JSON.stringify({
      carry: 'What breaks if the clue lands late?',
      turns: baseLines.map((line, i) => ({
        who: i % 2 ? 'B' : 'A',
        line: i === 0 ? 'So the dog shows up right at the start.' : i === 11 ? 'What breaks if the clue lands late?' : line,
      })),
    })
    const out = await draftInsightScript('p', opts(), {
      draft: async () => withQ,
      judge: async () => clean,
      check: async () => ({ verdict: 'true' }),
      punchUp: async () => polishedNoQ,
    })
    expect(out.host_question).toBe('Which chapter still feels too guarded?')
  })
})
