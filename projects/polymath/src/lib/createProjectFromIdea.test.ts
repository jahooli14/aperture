import { describe, it, expect, vi, beforeEach } from 'vitest'

const post = vi.fn()
vi.mock('./apiClient', () => ({ api: { post: (...a: unknown[]) => post(...a) } }))

import { createProjectFromIdea } from './createProjectFromIdea'
import { useProjectIdeasStore, type ProjectIdea } from '../stores/useProjectIdeasStore'
import type { Project } from '../types'

const sampleIdea: ProjectIdea = {
  id: 'idea-1',
  batch_id: 'batch-1',
  rank: 0,
  status: 'pending',
  title: 'Tape loop ambient mix',
  pitch: 'Record a 20-minute mix using only two decks and one delay pedal.',
  why_now: 'You have been practising transitions all month.',
  next_step: 'Pick four tracks in the same key.',
  evidence: [],
  mode: 'crossover',
  confidence: 80,
  generated_at: '2026-12-01T00:00:00Z',
}

describe('createProjectFromIdea', () => {
  beforeEach(() => {
    post.mockReset()
    post.mockResolvedValue({})
    useProjectIdeasStore.setState({ ideas: [sampleIdea], loaded: true })
  })

  it('saves directly into Ideas with no task shaping when asIdea is true', async () => {
    const createProject = vi.fn(async (data: Partial<Project>) => ({ id: 'p-idea', ...data } as Project))

    await createProjectFromIdea(sampleIdea, createProject, { asIdea: true })

    expect(createProject).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Tape loop ambient mix',
      status: 'dormant',
      metadata: expect.objectContaining({
        stage: 'idea',
        is_shaped: false,
        from_idea: 'idea-1',
      }),
    }))
    // Never calls shape-project for a no-pressure idea
    expect(post).not.toHaveBeenCalledWith('utilities?resource=shape-project', expect.anything())
    expect(post).toHaveBeenCalledWith('utilities?resource=project-ideas-feedback', { id: 'idea-1', status: 'built' })
    expect(useProjectIdeasStore.getState().ideas).toHaveLength(0)
  })

  it('starts it as Making now and keeps the first step as their move', async () => {
    post.mockImplementation(async (url: string) => (url === 'utilities?resource=shape-project' ? { tasks: [] } : {}))
    const createProject = vi.fn(async (data: Partial<Project>) => ({ id: 'p-new', ...data } as Project))

    await createProjectFromIdea(sampleIdea, createProject)

    expect(createProject).toHaveBeenCalledWith(expect.objectContaining({
      status: 'active',
      metadata: expect.objectContaining({ stage: 'active', from_idea: 'idea-1' }),
    }))
    expect(post).toHaveBeenCalledWith('utilities?resource=move', { project_id: 'p-new', action: 'set', text: 'Pick four tracks in the same key.' })
    expect(post).toHaveBeenCalledWith('utilities?resource=project-ideas-feedback', { id: 'idea-1', status: 'built' })
  })
})
