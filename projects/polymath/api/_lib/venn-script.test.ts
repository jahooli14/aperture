import { describe, it, expect } from 'vitest'
import { parseVennJson, draftCheckedScript, lensVerdict, OWN_LENS_NOTE, type DraftDeps } from './venn-script'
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
