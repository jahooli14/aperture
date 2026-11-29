import { describe, it, expect } from 'vitest'
import { stageRowUpdate, demotedMetadata, parseStage, mayHaveMove } from './project-stage.js'
import { preserveServerOwned } from './server-owned-metadata.js'

describe('stageRowUpdate', () => {
  it('files an idea as dormant, never live', () => {
    const u = stageRowUpdate('idea', { tags: ['wood'], up_next: true })
    expect(u).toMatchObject({ status: 'dormant', state: 'mull', is_priority: false })
    expect(u.metadata).toEqual({ tags: ['wood'], stage: 'idea' })
  })
  it('keeps up next only on the build list', () => {
    expect(stageRowUpdate('build', { up_next: true }).metadata).toEqual({ up_next: true, stage: 'build' })
    expect(stageRowUpdate('build', null)).toMatchObject({ status: 'active', state: 'mull' })
  })
  it('makes an active project live and takes it out of the queue', () => {
    const u = stageRowUpdate('active', { up_next: true })
    expect(u).toMatchObject({ status: 'active', state: 'live', is_priority: true, up_next_position: null })
    expect(u.metadata.up_next).toBeUndefined()
  })
  it('finishes a done project', () => {
    expect(stageRowUpdate('done', {})).toMatchObject({ status: 'completed', state: 'harvested', is_priority: false })
  })
})

describe('demotedMetadata', () => {
  it('puts the old active project back on the build list', () => {
    expect(demotedMetadata({ stage: 'active', x: 1 })).toEqual({ stage: 'build', x: 1 })
  })
  it('leaves an unsorted or other-stage project alone', () => {
    expect(demotedMetadata({ x: 1 })).toEqual({ x: 1 })
    expect(demotedMetadata({ stage: 'idea' })).toEqual({ stage: 'idea' })
  })
})

describe('parseStage', () => {
  it('accepts the four stages only', () => {
    expect(parseStage('build')).toBe('build')
    expect(parseStage('someday')).toBeNull()
    expect(parseStage(undefined)).toBeNull()
  })
})

describe('stage is server-owned', () => {
  it('a stale PATCH cannot wipe the stage', () => {
    const out = preserveServerOwned({ title: 'x' }, { stage: 'idea', up_next: true })
    expect(out).toEqual({ title: 'x', stage: 'idea', up_next: true })
  })
})

describe('mayHaveMove', () => {
  it('never writes a move for an idea or a finished project', () => {
    expect(mayHaveMove({ stage: 'idea' })).toBe(false)
    expect(mayHaveMove({ stage: 'done' })).toBe(false)
    expect(mayHaveMove({ stage: 'build' })).toBe(true)
    expect(mayHaveMove(null)).toBe(true)
  })
})
