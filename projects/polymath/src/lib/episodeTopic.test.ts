import { describe, expect, it } from 'vitest'
import { noteTopicPrompt, topicChoices } from './episodeTopic'
import type { Memory, Project } from '../types'

const proj = (id: string, title: string, stage: string, status = 'active') =>
  ({ id, title, description: '', status, metadata: { stage } }) as unknown as Project
const note = (id: string, body: string, created_at: string, tags: string[] = []) =>
  ({ id, title: '', body, created_at, tags }) as unknown as Memory

describe('topicChoices', () => {
  it('puts what they are making first and leaves out the graveyard and app answers', () => {
    const out = topicChoices(
      [proj('b', 'Duck', 'build'), proj('a', 'Book', 'active'), proj('g', 'Old', 'build', 'abandoned')],
      [note('n1', 'An older note about tides', '2026-01-01'), note('n2', 'A newer note about trains', '2026-06-01'), note('n3', 'My answer to the app', '2026-07-01', ['spark-response'])],
      '', Date.parse('2026-12-01'),
    )
    expect(out.map(c => c.id)).toEqual(['a', 'b', 'n2', 'n1'])
  })
  it('filters by what they type', () => {
    const out = topicChoices([proj('a', 'Book', 'active')], [note('n1', 'Notes about trains and stations', '2026-01-01')], 'train')
    expect(out.map(c => c.id)).toEqual(['n1'])
  })
})

describe('noteTopicPrompt', () => {
  it('quotes the note and stays under 300 characters', () => {
    const p = noteTopicPrompt('word '.repeat(200))
    expect(p.length).toBeLessThanOrEqual(300)
    expect(p.startsWith('About this note of mine: “')).toBe(true)
  })
})
