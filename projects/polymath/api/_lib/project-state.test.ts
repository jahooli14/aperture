import { describe, it, expect } from 'vitest'
import { isGraveyarded } from './project-state.js'

describe('isGraveyarded', () => {
  it('catches the harvested state (completion, or drift-decay letting a project go)', () => {
    expect(isGraveyarded({ state: 'harvested', status: 'active' })).toBe(true)
  })

  it('catches a project sent to the graveyard -- state stays "mull", only status changes', () => {
    // The real leak: burying a project (projects.ts) sets status:
    // 'abandoned' and leaves state at 'mull'. Every existing
    // `.neq('state', 'harvested')` guard in the codebase misses this.
    expect(isGraveyarded({ state: 'mull', status: 'abandoned' })).toBe(true)
  })

  it('leaves a live or dormant project alone -- dormant is explicitly not waste', () => {
    expect(isGraveyarded({ state: 'mull', status: 'dormant' })).toBe(false)
    expect(isGraveyarded({ state: 'live', status: 'active' })).toBe(false)
  })

  it('does not treat a missing status as abandoned', () => {
    expect(isGraveyarded({ state: 'mull', status: null })).toBe(false)
    expect(isGraveyarded({ state: 'mull' })).toBe(false)
  })
})

describe('the owner sort keeps drift-decay off', () => {
  it('reads the four stages and nothing else', async () => {
    const { readStage } = await import('./project-state.js')
    expect(readStage({ stage: 'idea' })).toBe('idea')
    expect(readStage({ stage: 'build' })).toBe('build')
    expect(readStage({ stage: 'merged' })).toBeNull()
    expect(readStage(null)).toBeNull()
  })
  it('never lets decay harvest a sorted project', async () => {
    const { driftMayHarvest } = await import('./project-state.js')
    expect(driftMayHarvest({ metadata: { stage: 'idea' } })).toBe(false)
    expect(driftMayHarvest({ metadata: { stage: 'build' } })).toBe(false)
    expect(driftMayHarvest({ metadata: {} })).toBe(true)
  })
})

describe('isOutOfCorpus and the owner sort', () => {
  it('keeps ideas and the build list in the Venn, dormant or not', async () => {
    const { isOutOfCorpus } = await import('./project-state.js')
    expect(isOutOfCorpus({ status: 'dormant', state: 'mull', metadata: { stage: 'idea' } })).toBe(false)
    expect(isOutOfCorpus({ status: 'active', state: 'harvested', metadata: { stage: 'idea' } })).toBe(false)
    expect(isOutOfCorpus({ status: 'abandoned', state: 'mull', metadata: { stage: 'build' } })).toBe(false)
    expect(isOutOfCorpus({ status: 'completed', state: 'harvested', metadata: { stage: 'done' } })).toBe(false)
  })
  it('still drops an unsorted buried project', async () => {
    const { isOutOfCorpus } = await import('./project-state.js')
    expect(isOutOfCorpus({ status: 'abandoned', state: 'mull' })).toBe(true)
    expect(isOutOfCorpus({ status: 'dormant', state: 'mull' })).toBe(false)
  })
})
