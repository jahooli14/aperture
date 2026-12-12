import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const post = vi.fn().mockResolvedValue({})
vi.mock('../../lib/apiClient', () => ({ api: { post: (...a: unknown[]) => post(...a) } }))
vi.mock('../home/MoveTweak', () => ({ MoveTweak: () => null }))
vi.mock('../VoiceInput', () => ({ InFieldMic: () => <button aria-label="mic" /> }))
vi.mock('../ui/toast', () => ({ useToast: () => ({ addToast: vi.fn() }) }))
vi.mock('../../stores/useProjectStore', () => ({ useProjectStore: { getState: () => ({ fetchProjects: vi.fn(), allProjects: [] }) } }))

const { ProjectBrief } = await import('./ProjectBrief')

const project = (over: object = {}) => ({
  id: 'p', title: 'Petrol stations', status: 'active', state: 'mull',
  last_active: new Date().toISOString(), metadata: {}, ...over,
}) as any

describe('ProjectBrief', () => {
  it('asks where they got to when nothing of theirs is there yet', () => {
    render(<ProjectBrief project={project()} updates={[]} onUpdate={() => {}} oneOff={false} />)
    expect(screen.getByLabelText(/Where did you get to\?/)).toBeTruthy()
    expect(screen.queryByText('Where you are')).toBeNull()
  })
  it('never shows an app-written move, and still asks', () => {
    render(<ProjectBrief project={project({ metadata: { next_move: { text: 'Take photo No 5', kind: 'move', from: 'start' } } })} updates={[]} onUpdate={() => {}} oneOff />)
    expect(screen.queryByText('Take photo No 5')).toBeNull()
    expect(screen.getByLabelText(/Where did you get to\?/)).toBeTruthy()
  })
  it('shows their last update and a box to type or say the next one', () => {
    render(<ProjectBrief project={project({ last_closeout_text: 'Shot No 4 on the A30 at dusk, the light was right' })} updates={[]} onUpdate={() => {}} oneOff={false} />)
    expect(screen.getByText('“Shot No 4 on the A30 at dusk, the light was right”')).toBeTruthy()
    expect(screen.getByLabelText('Where did you get to?')).toBeTruthy()
    expect(screen.getByLabelText('mic')).toBeTruthy()
    // Nothing to save until something is typed or said.
    expect(screen.queryByText('Save update')).toBeNull()
    fireEvent.change(screen.getByLabelText('Where did you get to?'), { target: { value: 'Shot No 5' } })
    expect(screen.getByText('Save update')).toBeTruthy()
  })
  it('saves the update from the box and empties it', () => {
    post.mockResolvedValue({})
    render(<ProjectBrief project={project({ last_closeout_text: 'Shot No 4' })} updates={[]} onUpdate={() => {}} oneOff={false} />)
    fireEvent.change(screen.getByLabelText('Where did you get to?'), { target: { value: 'Shot No 5 at the Esso' } })
    fireEvent.click(screen.getByText('Save update'))
    expect(post).toHaveBeenCalledWith('utilities?resource=project-update', { project_id: 'p', text: 'Shot No 5 at the Esso' }, expect.anything())
    expect((screen.getByLabelText('Where did you get to?') as HTMLTextAreaElement).value).toBe('')
  })
  it('edits the last update in place', async () => {
    post.mockResolvedValue({ ok: true })
    render(<ProjectBrief project={project({ last_closeout_text: 'Shot No 4 on the A3 at dusk, light right' })} updates={[]} onUpdate={() => {}} oneOff={false} />)
    fireEvent.click(screen.getByLabelText('Edit your last update'))
    fireEvent.change(screen.getByLabelText('Your last update'), { target: { value: 'Shot No 4 on the A30' } })
    fireEvent.click(screen.getByText('Save'))
    await waitFor(() => expect(post).toHaveBeenCalledWith('utilities?resource=project-update', { project_id: 'p', action: 'edit', text: 'Shot No 4 on the A30' }))
  })
})
