import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('../../lib/apiClient', () => ({ api: { post: vi.fn().mockResolvedValue({}) } }))
vi.mock('../home/MoveTweak', () => ({ MoveTweak: () => null }))

const { ProjectBrief } = await import('./ProjectBrief')

const project = (over: object = {}) => ({
  id: 'p', title: 'Petrol stations', status: 'active', state: 'mull',
  last_active: new Date().toISOString(), metadata: {}, ...over,
}) as any

describe('ProjectBrief', () => {
  it('asks where they got to when nothing of theirs is there yet', () => {
    render(<ProjectBrief project={project()} updates={[]} onUpdate={() => {}} oneOff={false} />)
    expect(screen.getByRole('button', { name: /Where did you get to\?/ })).toBeTruthy()
    expect(screen.queryByText('Where you are')).toBeNull()
  })
  it('never shows an app-written move, and still asks', () => {
    render(<ProjectBrief project={project({ metadata: { next_move: { text: 'Take photo No 5', kind: 'move', from: 'start' } } })} updates={[]} onUpdate={() => {}} oneOff />)
    expect(screen.queryByText('Take photo No 5')).toBeNull()
    expect(screen.getByRole('button', { name: /Where did you get to\?/ })).toBeTruthy()
  })
  it('says Update once their words are there', () => {
    render(<ProjectBrief project={project({ last_closeout_text: 'Shot No 4 on the A30 at dusk, the light was right' })} updates={[]} onUpdate={() => {}} oneOff={false} />)
    expect(screen.getByText('“Shot No 4 on the A30 at dusk, the light was right”')).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Update$/ })).toBeTruthy()
  })
})
