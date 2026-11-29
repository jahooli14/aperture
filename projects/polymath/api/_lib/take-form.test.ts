import { describe, it, expect } from 'vitest'
import { TAKE_FORMS, readForm, leadFormFor, formSpread, readsANoteBack, endsOnAChoice, orderByForm, circlesOf, type TakeForm } from './take-form.js'

const DAY = 86_400_000

describe('readForm', () => {
  it('reads the four, forgiving case and spaces', () => {
    expect(readForm('fact')).toBe('fact')
    expect(readForm('Thought Experiment')).toBe('thought_experiment')
    expect(readForm('thought-experiment')).toBe('thought_experiment')
  })
  it('refuses anything else rather than guessing', () => {
    expect(readForm('riddle')).toBeUndefined()
    expect(readForm(null)).toBeUndefined()
    expect(readForm(3)).toBeUndefined()
  })
})

describe('leadFormFor', () => {
  it('rotates through all four, one a day', () => {
    const start = Date.UTC(2026, 10, 28)
    const four = [0, 1, 2, 3].map(i => leadFormFor(new Date(start + i * DAY)))
    expect(new Set(four).size).toBe(4)
    expect(leadFormFor(new Date(start + 4 * DAY))).toBe(four[0])
  })
  it('is the same all day', () => {
    const d = Date.UTC(2026, 10, 28)
    expect(leadFormFor(new Date(d + 1000))).toBe(leadFormFor(new Date(d + DAY - 1000)))
  })
})

describe('formSpread', () => {
  it('asks for the lead first, and for every form somewhere', () => {
    const s = formSpread('fact', 4, 2)
    expect(s[0][0]).toBe('fact')
    expect(new Set(s.flat())).toEqual(new Set(TAKE_FORMS))
    expect(s.every(c => c.length === 2 && c[0] !== c[1])).toBe(true)
  })
  it('one draft of four gets all four, lead first', () => {
    expect(formSpread('idea', 4, 4)[0]).toEqual(['idea', 'thought_experiment', 'constraint', 'fact'])
  })
})

describe('readsANoteBack', () => {
  it('catches the live riddle shape', () => {
    expect(readsANoteBack('You spend weeks researching comfortable shoes. In your dream book notes, you describe drifting off. Does comfort let someone sleep?')).toMatch(/you spend/)
    expect(readsANoteBack('You noted zebras are like dazzle ships.')).toMatch(/you noted/)
    expect(readsANoteBack("You've said the glue never sets.")).toMatch(/you said/)
  })
  it('catches "In your ..., you" as any sentence', () => {
    expect(readsANoteBack('Zebras are striped. In your painting project, you use stripes too.')).toMatch(/in your/)
  })
  it('lets the four forms through', () => {
    for (const t of [
      'What if every object in your house was replaced, one a day? On which day would it stop being your house?',
      'Describe this morning\'s walk using only sounds.',
      'Dazzle paint never hid a ship. It made its heading hard to read.',
      'A rag rug woven only from shirts on the lost property list.',
      'Your walk past the castle took the long way.',
    ]) expect(readsANoteBack(t)).toBeNull()
  })
})

describe('endsOnAChoice', () => {
  it('catches the either/or ending', () => {
    expect(endsOnAChoice('Does comfort let someone sleep, or does it take an escape?')).toBe(true)
    expect(endsOnAChoice('Is a stripe hiding or showing?')).toBe(true)
  })
  it('lets an open question, "or not", and a statement through', () => {
    expect(endsOnAChoice('On which day would it stop being your house?')).toBe(false)
    expect(endsOnAChoice('Would anyone notice or not?')).toBe(false)
    expect(endsOnAChoice('Walk home using sounds or smells only.')).toBe(false)
  })
})

describe('orderByForm', () => {
  type T = { id: string; form?: TakeForm; rank: number }
  const order = (ts: T[], lead: TakeForm) => orderByForm(ts, t => t.form, lead, t => t.rank, 12).map(t => t.id)

  it("puts today's form first when it is close to the best", () => {
    expect(order([{ id: 'a', form: 'fact', rank: 40 }, { id: 'b', form: 'idea', rank: 32 }], 'idea')).toEqual(['b', 'a'])
  })
  it('never buries a much better one for the rotation', () => {
    expect(order([{ id: 'a', form: 'fact', rank: 40 }, { id: 'b', form: 'idea', rank: 20 }], 'idea')).toEqual(['a', 'b'])
  })
  it('varies the form after the first, within reach of the best left', () => {
    const ts: T[] = [
      { id: 'a', form: 'fact', rank: 40 }, { id: 'b', form: 'fact', rank: 38 }, { id: 'c', form: 'constraint', rank: 35 },
    ]
    expect(order(ts, 'fact')).toEqual(['a', 'c', 'b'])
  })
  it('keeps the order of takes with no form', () => {
    expect(order([{ id: 'a', rank: 1 }, { id: 'b', rank: 9 }], 'fact')).toEqual(['a', 'b'])
  })
})

describe('circlesOf', () => {
  const now = new Date(Date.UTC(2026, 10, 28))
  const ago = (d: number) => new Date(now.getTime() - d * DAY).toISOString()
  it('names the circles a take draws on', () => {
    expect(circlesOf([{ kind: 'project' }, { kind: 'list_item' }], now)).toEqual(new Set(['project', 'taste']))
    expect(circlesOf([{ kind: 'memory', at: ago(3) }, { kind: 'memory', at: ago(400) }], now)).toEqual(new Set(['recent', 'older']))
  })
  it('two notes from the same month are one circle', () => {
    expect(circlesOf([{ kind: 'memory', at: ago(3) }, { kind: 'fragment', at: ago(10) }], now).size).toBe(1)
  })
})
