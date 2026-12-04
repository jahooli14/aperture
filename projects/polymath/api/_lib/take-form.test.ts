import { describe, it, expect } from 'vitest'
import { readForm, readsANoteBack, endsOnAChoice, varyForms, circlesOf, sourceOf, formMisfits, formPenalty, COLD_FORM_PENALTY, type TakeForm } from './take-form.js'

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

describe('sourceOf: what a take is built from', () => {
  const now = new Date(Date.UTC(2026, 11, 4))
  const ago = (d: number) => new Date(now.getTime() - d * DAY).toISOString()
  it('the live project wins, by its row or a note filed under it', () => {
    expect(sourceOf([{ kind: 'project', id: 'p1' }, { kind: 'memory', id: 'm1', at: ago(2) }], 'a fact', 'p1', now)).toBe('live')
    expect(sourceOf([{ kind: 'memory', id: 'm1', projectId: 'p1', at: ago(2) }], null, 'p1', now)).toBe('live')
  })
  it('then a fact from outside, then the long-ago, then two of theirs', () => {
    expect(sourceOf([{ kind: 'memory', id: 'm1', at: ago(2) }], 'Beck dropped the distances.', 'p1', now)).toBe('the_world')
    expect(sourceOf([{ kind: 'memory', id: 'm1', at: ago(400) }, { kind: 'list_item', id: 'l1' }], null, 'p1', now)).toBe('long_ago')
    expect(sourceOf([{ kind: 'memory', id: 'm1', at: ago(20) }, { kind: 'list_item', id: 'l1' }], null, null, now)).toBe('two_of_yours')
  })
})

describe('formMisfits: empty cells stay empty', () => {
  it('a "try this" with no project behind it is the forced one', () => {
    // Live, Dec 2026: "Walk past the next body of water without breaking stride..."
    expect(formMisfits('constraint', [{ kind: 'memory', id: 'm1' }, { kind: 'list_item', id: 'l1' }])).toMatch(/no project/)
  })
  it('a "try this" for a project, cited or filed, stands', () => {
    expect(formMisfits('constraint', [{ kind: 'project', id: 'p1' }])).toBeNull()
    expect(formMisfits('constraint', [{ kind: 'memory', id: 'm1', projectId: 'p1' }])).toBeNull()
  })
  it('the other forms need no project', () => {
    for (const f of ['fact', 'idea', 'thought_experiment'] as TakeForm[]) {
      expect(formMisfits(f, [{ kind: 'memory', id: 'm1' }])).toBeNull()
    }
  })
})

describe('formPenalty', () => {
  it('marks down a form shown plenty that never landed', () => {
    expect(formPenalty('constraint', { constraint: { shown: 8, hits: 0 } })).toBe(COLD_FORM_PENALTY)
  })
  it('leaves a form not shown enough to judge, or one that lands', () => {
    expect(formPenalty('constraint', { constraint: { shown: 3, hits: 0 } })).toBe(0)
    expect(formPenalty('fact', { fact: { shown: 10, hits: 4 } })).toBe(0)
    expect(formPenalty(undefined, {})).toBe(0)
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

describe('varyForms', () => {
  type T = { id: string; form?: TakeForm; rank: number }
  const order = (ts: T[]) => varyForms(ts, t => t.form, t => t.rank, 12).map(t => t.id)

  it('the best always goes first, whatever its form', () => {
    expect(order([{ id: 'a', form: 'fact', rank: 32 }, { id: 'b', form: 'constraint', rank: 40 }])).toEqual(['b', 'a'])
  })
  it('varies the form after the first, within reach of the best left', () => {
    const ts: T[] = [
      { id: 'a', form: 'fact', rank: 40 }, { id: 'b', form: 'fact', rank: 38 }, { id: 'c', form: 'constraint', rank: 35 },
    ]
    expect(order(ts)).toEqual(['a', 'c', 'b'])
  })
  it('never lifts a much worse one just for variety', () => {
    expect(order([{ id: 'a', form: 'fact', rank: 40 }, { id: 'b', form: 'fact', rank: 38 }, { id: 'c', form: 'idea', rank: 10 }])).toEqual(['a', 'b', 'c'])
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
