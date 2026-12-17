import { describe, it, expect } from 'vitest'
import { readTurn, stepText, sharesAWord, wantsTurn } from './thread-turn'

const book = {
  anchor: 'The mention of the dog in chapter two is meant to hold all the way through.\nGoing Analogue — Your novel follows an insomniac man who goes analogue in a town',
  theirs: '',
  hasProject: true,
}
const fact = 'Daphne du Maurier never named the heroine of Rebecca, but she named the family cocker spaniel Jasper.'

describe('the turn after a thread step', () => {
  it('keeps a plain line said to them about their thing', () => {
    expect(readTurn('Naming the dog in your manuscript could make the unnamed man seem even further removed.', fact, book))
      .toBe('Naming the dog in your manuscript could make the unnamed man seem even further removed.')
    expect(readTurn('The slips in your mix belong to the take instead of ruining it', 'Grandmaster Flash recorded Wheels of Steel live in 1981.', { anchor: 'I have done mix eight, some transitions were a bit off', theirs: '', hasProject: true }))
      .toBe('The slips in your mix belong to the take instead of ruining it.')
  })

  it('drops a second claim about the world that is not said to them', () => {
    // Live dry run, 17 Dec 2026: an unchecked fact dressed as a turn.
    expect(readTurn('A vocal sample repeated over a loop can lock into a key without tuning software.', 'Diana Deutsch found looping speech makes it sound sung.', book)).toBeNull()
  })

  it('drops advice, orders and questions', () => {
    expect(readTurn('You should leave the dog in your book unnamed until the end.', fact, book)).toBeNull()
    expect(readTurn('Try leaving the dog in your book unnamed.', fact, book)).toBeNull()
    expect(readTurn('Could the dog in your book stay nameless the whole way?', fact, book)).toBeNull()
  })

  it('drops a name or number nobody checked', () => {
    expect(readTurn('Your dog could be your Lassie, gone by 1943.', fact, book)).toBeNull()
    expect(readTurn('Your dog could keep its name hidden like Jasper never was.', fact, book)).not.toBeNull()
  })

  it('drops a turn that only says the fact again', () => {
    expect(readTurn('Your Rebecca heroine was never named.', fact, book)).toBeNull()
  })

  it('with no project, has to land on the note itself', () => {
    const note = { anchor: 'They said: "Sometimes you just have to be happy with what you have"', theirs: '- [P1] "Zebra Crossing": a DJ mix series', hasProject: false }
    const satisficing = 'In 1956, Herbert Simon coined satisficing for picking an option that is good enough.'
    expect(readTurn('Your DJ mix could stop at the track that works instead of chasing the perfect one.', satisficing, note)).toBeNull()
    expect(readTurn('Being happy with what you have is your own word for good enough.', satisficing, note)).not.toBeNull()
  })

  it('refuses anything that is not a line', () => {
    expect(readTurn(undefined, fact, book)).toBeNull()
    expect(readTurn('Your book.', fact, book)).toBeNull()
    expect(readTurn(Array(30).fill('your').join(' '), fact, book)).toBeNull()
  })

  it('shows the fact, then the turn', () => {
    expect(stepText({ take: 'A fact.', turn: 'Your thing.' })).toBe('A fact. Your thing.')
    expect(stepText({ take: 'A fact.' })).toBe('A fact.')
  })

  it('counts short real words, not little ones', () => {
    expect(sharesAWord('the slips in your mix', 'done mix eight')).toBe(true)
    expect(sharesAWord('your one way', 'the one way')).toBe(false)
  })
})

describe('wantsTurn', () => {
  it('never turns two steps in a row', () => {
    expect(wantsTurn(2, 'Horseflies avoid striped hides.', 'a novel about sleep')).toBe(false)
  })
  it('skips the turn when the fact already names their thing', () => {
    expect(wantsTurn(1, 'Zebra stripes confuse horseflies.', 'zebra stripes painting')).toBe(false)
  })
  it('turns when the link is not plain', () => {
    expect(wantsTurn(1, 'Horseflies avoid striped hides.', 'a novel about sleep')).toBe(true)
  })
})
