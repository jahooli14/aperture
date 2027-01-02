import { describe, it, expect } from 'vitest'
import {
  shapeOf, isFormula, shapePenalty, freshShapes, shapesForDraft,
  ASKED_SHAPES, FORMULA_PENALTY, RECENT_SHAPE_PENALTY,
} from './take-shape.js'

describe('shapeOf: the formula, as it shipped', () => {
  it('a set-up, then a question', () => {
    expect(shapeOf('In 1925, Ernest Hemingway wrote Big Two-Hearted River about shell shock without mentioning the war once. If Going Analogue cuts deeper into saying less, which clue about his endless sleep works best left completely unwritten?')).toBe('setup_question')
    expect(shapeOf('A synthesizer loop runs until the battery dies. If your sleeping insomniac never wakes up, what is the last human voice he hears before the rhythm carries on alone?')).toBe('setup_question')
    expect(shapeOf('Woodworking forces you to measure twice before cutting once. What happens if Aperture only lets you record once the thought fits into a single breath?')).toBe('setup_question')
  })
  it('a premise and a question in one breath', () => {
    expect(shapeOf('If saying less makes the book hit harder, how many chapters can you let the protagonist go before anyone in town asks him his name?')).toBe('if_question')
  })
  it('a fact, then a sentence tying it back', () => {
    expect(shapeOf('Samuel Beckett chose to write in French to keep sentences bare. Stripping out machine prose is the exact same discipline.')).toBe('bridge')
    expect(shapeOf('In 1964, a researcher cut down a pine and counted 4,862 rings. It was the oldest known tree. Like the maze, you only measure the span once the lines stop growing.')).toBe('bridge')
    expect(shapeOf('Organ music in Halberstadt will play until 2640. A piece a month is the same idea, just faster.')).toBe('bridge')
    expect(shapeOf("In 2001, Basinski looped tapes until the oxide fell off. Memory works like tape: parts flake away on every replay.")).toBe('bridge')
  })
  it('only robotic bridges and if-questions are penalized as formulaic', () => {
    for (const sh of ['if_question', 'bridge'] as const) expect(isFormula(sh)).toBe(true)
    expect(isFormula('setup_question')).toBe(false)
  })
})

describe('shapeOf: the other shapes', () => {
  it('a bare question', () => {
    expect(shapeOf('Which part of the cello is the oldest now?')).toBe('bare_question')
  })
  it('one plain line', () => {
    expect(shapeOf('The comfiest shoes are the ones you stop noticing.')).toBe('one_line')
    expect(shapeOf('In 2019, farmers in Japan painted stripes on black cows, and fly bites halved.', 'fact', 'cows striped in Japan')).toBe('plain_fact')
  })
  it('a fact told straight in two sentences', () => {
    expect(shapeOf('Dazzle paint never hid a ship. It made it hard to tell which way the ship was heading.', 'fact', 'dazzle')).toBe('plain_fact')
  })
  it('an idea', () => {
    expect(shapeOf('A rag rug woven only from the shirts on the Lost Property list.', 'idea')).toBe('idea')
  })
  it('none of those is a formula', () => {
    for (const sh of ASKED_SHAPES) expect(isFormula(sh)).toBe(false)
  })
})

describe('shapePenalty', () => {
  it('marks the formula down, never out', () => {
    expect(shapePenalty('bridge', [])).toBe(FORMULA_PENALTY)
    expect(shapePenalty('if_question', [])).toBe(FORMULA_PENALTY)
    expect(shapePenalty('setup_question', [])).toBe(0)
    expect(shapePenalty('plain_fact', [])).toBe(0)
  })
  it('marks down a shape they saw in the last few', () => {
    expect(shapePenalty('idea', ['plain_fact', 'idea'])).toBe(RECENT_SHAPE_PENALTY)
    expect(shapePenalty('idea', ['plain_fact', 'one_line', 'bare_question', 'idea'])).toBe(0)
  })
})

describe('freshShapes and shapesForDraft', () => {
  it('puts shapes not seen lately first, oldest seen last-but-one', () => {
    const f = freshShapes(['one_line', 'bare_question'])
    expect(f.slice(0, 2)).toEqual(['plain_fact', 'side_by_side'])
    expect(f.slice(2)).toEqual(['bare_question', 'one_line'])
  })
  it('deals the shapes round parallel drafts so all are covered', () => {
    const f = freshShapes([])
    const dealt = [0, 1, 2, 3].flatMap(c => shapesForDraft(f, c, 2))
    expect(new Set(dealt).size).toBe(ASKED_SHAPES.length)
    for (const c of [0, 1, 2, 3]) {
      const one = shapesForDraft(f, c, 2)
      expect(one).toHaveLength(2)
      expect(one[0]).not.toBe(one[1])
    }
  })
  it('keeps a shape off a draft that cannot honour it', () => {
    const f = freshShapes([])
    for (const c of [0, 1, 2]) {
      const s = shapesForDraft(f, c, 2, ['one_line', 'side_by_side'])
      expect(s).not.toContain('one_line')
      expect(s).not.toContain('side_by_side')
    }
  })
})
