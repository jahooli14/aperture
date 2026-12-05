import { describe, it, expect } from 'vitest'
import type { Project } from '../types'
import {
  projectStage, stageWrite, groupByStage, waitingLine, ideaLine, mayNag,
  noteProjectId, thumbnailsByProject, isUpNext, newIdeaInput, buildListMeta,
} from './projectStage'

const p = (over: Partial<Project>): Project => ({
  id: over.id ?? 'p', user_id: 'u', title: over.title ?? 'T', description: null,
  status: 'active', last_active: '2026-01-01T00:00:00Z', created_at: '2026-01-01T00:00:00Z',
  ...over,
})

describe('projectStage', () => {
  it('reads the stored stage', () => {
    expect(projectStage(p({ status: 'dormant', metadata: { stage: 'idea' } }))).toBe('idea')
    expect(projectStage(p({ metadata: { stage: 'build' } }))).toBe('build')
    expect(projectStage(p({ state: 'live', metadata: { stage: 'active' } }))).toBe('active')
  })
  it('lets finishing and going live by older routes win over what is stored', () => {
    expect(projectStage(p({ status: 'completed', metadata: { stage: 'build' } }))).toBe('done')
    expect(projectStage(p({ state: 'live', metadata: { stage: 'build' } }))).toBe('active')
    // Another project is on Today: this one is still Making now.
    expect(projectStage(p({ state: 'on-deck', metadata: { stage: 'active' } }))).toBe('active')
    expect(projectStage(p({ state: 'mull', metadata: { stage: 'active' } }))).toBe('active')
  })
  it('falls back for unsorted projects so every one lands somewhere', () => {
    expect(projectStage(p({ state: 'live' }))).toBe('active')
    expect(projectStage(p({ status: 'completed', state: 'harvested' }))).toBe('done')
    expect(projectStage(p({ status: 'abandoned' }))).toBe('idea')
    expect(projectStage(p({ status: 'active', state: 'harvested' }))).toBe('idea')
    expect(projectStage(p({ status: 'dormant' }))).toBe('build')
    expect(projectStage(p({ status: 'active' }))).toBe('build')
  })
  it('ignores a stage it does not know', () => {
    expect(projectStage(p({ state: 'live', metadata: { stage: 'someday' } }))).toBe('active')
  })
})

describe('stageWrite', () => {
  it('writes the matching status and state', () => {
    expect(stageWrite('idea')).toEqual({ status: 'dormant', state: 'mull' })
    expect(stageWrite('build')).toEqual({ status: 'active', state: 'mull' })
    expect(stageWrite('active')).toEqual({ status: 'active', state: 'live' })
    expect(stageWrite('done')).toEqual({ status: 'completed', state: 'harvested' })
  })
})

describe('groupByStage', () => {
  it('puts up next first on the build list, then the most recently touched', () => {
    const g = groupByStage([
      p({ id: 'a', metadata: { stage: 'build' }, last_active: '2026-03-01T00:00:00Z' }),
      p({ id: 'b', metadata: { stage: 'build', up_next: true }, last_active: '2026-01-01T00:00:00Z' }),
      p({ id: 'c', metadata: { stage: 'build' }, last_active: '2026-05-01T00:00:00Z' }),
      p({ id: 'i', metadata: { stage: 'idea' } }),
      p({ id: 'l', state: 'live' }),
      p({ id: 'd', status: 'completed' }),
    ])
    expect(g.build.map(x => x.id)).toEqual(['b', 'c', 'a'])
    expect(g.idea.map(x => x.id)).toEqual(['i'])
    expect(g.active.map(x => x.id)).toEqual(['l'])
    expect(g.done.map(x => x.id)).toEqual(['d'])
  })
  it('orders ideas newest first', () => {
    const g = groupByStage([
      p({ id: 'old', metadata: { stage: 'idea' }, created_at: '2025-01-01T00:00:00Z' }),
      p({ id: 'new', metadata: { stage: 'idea' }, created_at: '2026-06-01T00:00:00Z' }),
    ])
    expect(g.idea.map(x => x.id)).toEqual(['new', 'old'])
  })
})

describe('lines', () => {
  it('reads what it is waiting on, own field before the season tag', () => {
    expect(waitingLine({ metadata: { waiting: ' the wood ' } })).toBe('the wood')
    expect(waitingLine({ metadata: { season: { role: 'also', waiting: 'glue' } } })).toBe('glue')
    expect(waitingLine({ metadata: {} })).toBeNull()
  })
  it('uses their description as the idea line', () => {
    expect(ideaLine({ description: ' a toy that rolls ' })).toBe('a toy that rolls')
    expect(ideaLine({ description: null })).toBeNull()
  })
  it('knows up next', () => {
    expect(isUpNext({ metadata: { up_next: true } })).toBe(true)
    expect(isUpNext({ metadata: { up_next: 'yes' } })).toBe(false)
  })
  it('never nags ideas or the build list', () => {
    expect(mayNag(p({ metadata: { stage: 'idea' } }))).toBe(false)
    expect(mayNag(p({ metadata: { stage: 'build' } }))).toBe(false)
    expect(mayNag(p({ state: 'live', metadata: { stage: 'active' } }))).toBe(true)
  })
})

describe('thumbnails', () => {
  it('finds the project a note is filed under', () => {
    expect(noteProjectId({ source_reference: 'project:abc' })).toBe('abc')
    expect(noteProjectId({ source_reference: { type: 'project', id: 'xyz' } })).toBe('xyz')
    expect(noteProjectId({ source_reference: { type: 'article', id: 'x' }, triage: { project_id: 'tri' } })).toBe('tri')
    expect(noteProjectId({})).toBeNull()
  })
  it('takes the newest image per project', () => {
    const m = thumbnailsByProject([
      { image_urls: ['old.jpg'], source_reference: 'project:a', created_at: '2026-01-01T00:00:00Z' },
      { image_urls: ['new.jpg'], source_reference: 'project:a', created_at: '2026-02-01T00:00:00Z' },
      { image_urls: [], source_reference: 'project:b', created_at: '2026-03-01T00:00:00Z' },
      { image_urls: ['loose.jpg'], created_at: '2026-03-01T00:00:00Z' },
    ])
    expect(m.get('a')).toBe('new.jpg')
    expect(m.has('b')).toBe(false)
    expect(m.size).toBe(1)
  })
})

describe('newIdeaInput', () => {
  it('files a dormant idea with their words and no plan', () => {
    expect(newIdeaInput('  Memory house ', ' a house of found rooms ')).toEqual({
      title: 'Memory house',
      description: 'a house of found rooms',
      status: 'dormant',
      metadata: { stage: 'idea', is_shaped: false },
    })
  })
})

describe('buildListMeta', () => {
  it('says what it waits on, or where it sits, never how long', () => {
    expect(buildListMeta({ metadata: { waiting: 'the wood', up_next: true } })).toBe('waiting on the wood')
    expect(buildListMeta({ metadata: { up_next: true } })).toBe('up next')
    expect(buildListMeta({ metadata: {} })).toBe('on the build list')
  })
})
