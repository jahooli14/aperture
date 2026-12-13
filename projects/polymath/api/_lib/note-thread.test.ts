import { describe, it, expect } from 'vitest'
import { noteSeedLine, canPullNote } from './note-thread'

describe('noteSeedLine', () => {
  it('prefers what they said over the tidied body', () => {
    expect(noteSeedLine({ id: 'n', body: 'Tidied.', orig_transcript: 'my nan kept every bus ticket' })).toBe('my nan kept every bus ticket')
  })
  it('cuts a long note at a sentence', () => {
    const long = 'Zebras are like dazzle ships, they break up the outline. ' + 'x '.repeat(200)
    expect(noteSeedLine({ id: 'n', body: long })).toBe('Zebras are like dazzle ships, they break up the outline.')
  })
})

describe('canPullNote', () => {
  it('lets an ordinary thought through', () => {
    expect(canPullNote({ id: 'n', body: 'My nan kept every bus ticket she ever had' }).ok).toBe(true)
  })
  it('refuses answers to the app, scraps and health', () => {
    expect(canPullNote({ id: 'n', body: 'I think it was the deadline really', tags: ['spark-response'] }).ok).toBe(false)
    expect(canPullNote({ id: 'n', body: 'milk' }).ok).toBe(false)
    expect(canPullNote({ id: 'n', body: 'Dad had a heart attack on Tuesday and is in hospital' }).ok).toBe(false)
  })
})
