import { describe, it, expect } from 'vitest'
import { projectRhythm, rhythmMeta, RHYTHMS } from './projectRhythm'
import { isFinishable, pickFinishNext } from './finishNext'

describe('projectRhythm', () => {
  it('always respects explicit metadata.rhythm over heuristics', () => {
    expect(
      projectRhythm({
        title: 'Oil painting on canvas',
        description: 'Waiting on holiday location',
        metadata: { rhythm: 'dip_in', waiting: 'the wood' },
      }),
    ).toBe('dip_in')

    expect(
      projectRhythm({
        title: 'Novel draft',
        description: 'A few pages a day',
        metadata: { rhythm: 'timebox' },
      }),
    ).toBe('timebox')

    expect(
      projectRhythm({
        title: 'Quick CSS tweak',
        description: '',
        metadata: { rhythm: 'slow_burn' },
      }),
    ).toBe('slow_burn')
  })

  it('ignores invalid metadata.rhythm and falls back to inference', () => {
    expect(
      projectRhythm({
        title: 'Abstract painting for Mike',
        description: '',
        metadata: { rhythm: 'sprint' },
      }),
    ).toBe('timebox')
  })

  it('infers slow_burn when waitingLine is present', () => {
    expect(
      projectRhythm({
        title: 'Carved wooden duck',
        description: '',
        metadata: { waiting: 'the wood' },
      }),
    ).toBe('slow_burn')

    expect(
      projectRhythm({
        title: 'Garden bench',
        description: '',
        metadata: { season: { waiting: 'spring weather' } },
      }),
    ).toBe('slow_burn')
  })

  it('infers slow_burn from slow-burn keywords in title or description', () => {
    expect(projectRhythm({ title: 'Petrol station zine', description: '', metadata: {} })).toBe('slow_burn')
    expect(projectRhythm({ title: 'Photo series', description: 'Shots from each holiday', metadata: {} })).toBe('slow_burn')
    expect(projectRhythm({ title: 'Found typography', description: 'Collect signs over the year', metadata: {} })).toBe('slow_burn')
    expect(projectRhythm({ title: 'Field recordings', description: 'Location dependent', metadata: {} })).toBe('slow_burn')
    expect(projectRhythm({ title: 'Sourdough notes', description: 'A slow burn experiment', metadata: {} })).toBe('slow_burn')
  })

  it('infers timebox from studio/setup keywords in title, description, or tags', () => {
    expect(projectRhythm({ title: 'Painting for Mike', description: '', metadata: {} })).toBe('timebox')
    expect(projectRhythm({ title: 'Stripes', description: 'Next DJ mix on the decks', metadata: {} })).toBe('timebox')
    expect(projectRhythm({ title: 'Willow spoon', description: 'Carve from green wood', metadata: {} })).toBe('timebox')
    expect(projectRhythm({ title: 'Bowl set', description: '', metadata: { tags: ['ceramics'] } })).toBe('timebox')
    expect(projectRhythm({ title: 'Untitled #4', description: '', metadata: { tags: ['abstract', 'canvas'] } })).toBe('timebox')
  })

  it('defaults to dip_in when no slow_burn or timebox signals match', () => {
    expect(
      projectRhythm({
        title: 'Analogue novel',
        description: 'Chapter 3 rough draft',
        metadata: { tags: ['writing'] },
      }),
    ).toBe('dip_in')

    expect(
      projectRhythm({
        title: 'Custom t-shirts',
        description: null,
        metadata: undefined,
      }),
    ).toBe('dip_in')
  })

  it('exposes RHYTHMS metadata and rhythmMeta lookup', () => {
    expect(RHYTHMS.map(r => r.id)).toEqual(['dip_in', 'timebox', 'slow_burn'])
    expect(rhythmMeta('dip_in').short).toBe('Dip in · 20m')
    expect(rhythmMeta('timebox').short).toBe('1h+ · setup')
    expect(rhythmMeta('slow_burn').short).toBe('Slow burn')
  })

  it('skips slow_burn projects in finishNext', () => {
    const slowExplicit = {
      id: 's1',
      title: 'Quick note cleanup',
      status: 'active' as const,
      state: 'mull' as const,
      is_priority: false,
      description: '',
      metadata: { stage: 'build', rhythm: 'slow_burn' },
    }
    const slowInferred = {
      id: 's2',
      title: 'Holiday photo book',
      status: 'active' as const,
      state: 'mull' as const,
      is_priority: false,
      description: 'Collect shots over the summer',
      metadata: { stage: 'build' },
    }
    const dipIn = {
      id: 'd1',
      title: 'Custom t-shirt',
      status: 'active' as const,
      state: 'mull' as const,
      is_priority: false,
      description: '',
      metadata: { stage: 'build' },
    }
    expect(isFinishable(slowExplicit)).toBe(false)
    expect(isFinishable(slowInferred)).toBe(false)
    expect(pickFinishNext([slowExplicit, slowInferred])?.project.id ?? null).toBeNull()
    expect(pickFinishNext([slowExplicit, slowInferred, dipIn])?.project.id).toBe('d1')
  })
})
