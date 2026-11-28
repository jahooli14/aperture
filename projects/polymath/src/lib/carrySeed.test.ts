import { describe, it, expect } from 'vitest'
import { splitSeed } from './carrySeed'

describe('splitSeed', () => {
  it('splits a thought experiment into set-up and question', () => {
    const r = splitSeed('Picture your house with one object swapped each day. On which day does it stop being yours?', 'thought_experiment')
    expect(r.seed).toBe('Picture your house with one object swapped each day.')
    expect(r.question).toBe('On which day does it stop being yours?')
  })
  it('splits an exercise too', () => {
    expect(splitSeed('Walk the Lewes road. Describe it in sounds only.', 'constraint').question).toBe('Describe it in sounds only.')
  })
  it('leaves a fact or an idea whole', () => {
    expect(splitSeed('Dazzle paint hid nothing. It hid the heading.', 'fact').question).toBeNull()
    expect(splitSeed('A rug from lost property shirts. Woven small.', 'idea').question).toBeNull()
  })
  it('leaves one sentence whole', () => {
    expect(splitSeed('Just one sentence?', 'constraint').question).toBeNull()
  })
})
