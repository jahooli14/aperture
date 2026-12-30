import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const post = vi.fn()
vi.mock('../../lib/apiClient', () => ({ api: { post: (...a: unknown[]) => post(...a), get: vi.fn() } }))
const updateProject = vi.fn()
const startNextCycle = vi.fn()
vi.mock('../../stores/useProjectStore', () => ({ useProjectStore: { getState: () => ({ fetchProjects: vi.fn(), updateProject, allProjects: [] }), setState: vi.fn() } }))
const addToast = vi.fn(() => 'toast-1')
const updateToast = vi.fn()
vi.mock('../ui/toast', () => ({ useToast: () => ({ addToast, updateToast }) }))
vi.mock('../VoiceInput', () => ({ VoiceInput: () => <button aria-label="mic" />, InFieldMic: () => <button aria-label="mic" /> }))

import { UpdateSheet } from './UpdateSheet'
import type { Project } from '../../types'

const project = { id: 'p1', title: 'Going Analogue', metadata: { themes: [{ text: 'Do the full trim', at: '2026-10-01T00:00:00Z' }] } } as unknown as Project

describe('UpdateSheet', () => {
  beforeEach(() => {
    try { localStorage.clear() } catch { /* */ }
    post.mockReset()
    updateProject.mockReset()
    startNextCycle.mockReset()
    addToast.mockReset().mockReturnValue('toast-1')
    updateToast.mockReset()
  })

  it('keeps an unsent update for next time, and ignores a tap outside while there is one', () => {
    try { localStorage.removeItem('update-draft:p1') } catch { /* */ }
    const onClose = vi.fn()
    const first = render(<UpdateSheet project={project} onClose={onClose} />)
    fireEvent.change(screen.getByPlaceholderText(/slow blend/), { target: { value: 'Half a thought' } })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    first.unmount()
    render(<UpdateSheet project={project} onClose={() => {}} />)
    expect((screen.getByPlaceholderText(/slow blend/) as HTMLTextAreaElement).value).toBe('Half a thought')
    try { localStorage.removeItem('update-draft:p1') } catch { /* */ }
  })

  it('closes at once, shows a live saving toast, and updates it when saved behind the sheet', async () => {
    post.mockResolvedValue({ ticked: ['Chapter 2'] })
    const onClose = vi.fn()
    render(<UpdateSheet project={project} onClose={onClose} />)
    expect(screen.getByText('How did it go?')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText(/slow blend/), { target: { value: 'Pasted the comments into Claude' } })
    fireEvent.click(screen.getByText('Save update'))
    expect(onClose).toHaveBeenCalled()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Saving to Going Analogue…', loading: true,
    }))
    expect(post).toHaveBeenCalledWith(
      'utilities?resource=project-update', { project_id: 'p1', text: 'Pasted the comments into Claude' }, expect.anything(),
    )
    await waitFor(() => expect(updateToast).toHaveBeenCalledWith('toast-1', expect.objectContaining({
      title: 'Saved to Going Analogue', description: 'Ticked off: Chapter 2.', variant: 'success',
    })))
    expect(localStorage.getItem('update-draft:p1')).toBeNull()
  })

  it('keeps what you said when the save fails, for the next open', async () => {
    post.mockRejectedValue(new Error('no'))
    const first = render(<UpdateSheet project={project} onClose={() => {}} />)
    fireEvent.change(screen.getByPlaceholderText(/slow blend/), { target: { value: 'Some words' } })
    fireEvent.click(screen.getByText('Save update'))
    await waitFor(() => expect(updateToast).toHaveBeenCalledWith('toast-1', expect.objectContaining({ variant: 'destructive' })))
    first.unmount()
    render(<UpdateSheet project={project} onClose={() => {}} />)
    expect((screen.getByPlaceholderText(/slow blend/) as HTMLTextAreaElement).value).toBe('Some words')
  })

  it('does not save nothing', () => {
    render(<UpdateSheet project={project} onClose={() => {}} />)
    expect((screen.getByText('Save update') as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('UpdateSheet on a one-off project', () => {
  const oneOff = { id: 'c1', title: 'Graham coaster', metadata: { next_move: { text: 'Cut the cork square. Done when it sits flat.', kind: 'move' } } } as unknown as Project
  beforeEach(() => {
    try { localStorage.clear() } catch { /* */ }
    post.mockReset()
    updateProject.mockReset()
    addToast.mockReset().mockReturnValue('toast-1')
    updateToast.mockReset()
  })

  it('offers to finish in the toast when it sounds finished, and does it in one tap', async () => {
    post.mockResolvedValue({ logged: 'Glue the felt on.', project_done: true })
    render(<UpdateSheet project={oneOff} onClose={() => {}} />)
    fireEvent.change(screen.getByPlaceholderText(/Trimmed chapter two/), { target: { value: 'All done, they look great' } })
    fireEvent.click(screen.getByText('Save update'))
    await waitFor(() => expect(updateToast).toHaveBeenCalled())
    const t = updateToast.mock.calls[0][1] as { description: string; action: { label: string; onClick: () => void } }
    expect(t.description).toBe('Logged as done. Sounds finished.')
    expect(t.action.label).toBe('Mark it done')
    t.action.onClick()
    expect(updateProject).toHaveBeenCalledWith('c1', { status: 'completed' })
  })
})

describe('UpdateSheet with a fork the app wrote alone', () => {
  it('never asks it: the sheet is a plain Update', async () => {
    const waiting = { id: 'c2', title: 'Pole lamp', metadata: { next_move: { text: 'The pole, or the wires?', kind: 'fork', from: 'start' } } } as unknown as Project
    render(<UpdateSheet project={waiting} onClose={() => {}} />)
    expect(screen.queryByText('The pole, or the wires?')).toBeNull()
    expect(screen.queryByText('Save answer')).toBeNull()
  })
})

describe('UpdateSheet hints by project shape', () => {
  it('invites loose session thoughts for big projects and practice/output for ongoing ones', () => {
    const big = { id: 'b1', title: 'Going Analogue', metadata: { shape: 'big' } } as unknown as Project
    const { unmount } = render(<UpdateSheet project={big} onClose={() => {}} />)
    expect(screen.getByText(/what worked, what didn’t, any hunches/i)).toBeTruthy()
    expect(screen.getByPlaceholderText(/The landlord’s good/)).toBeTruthy()
    unmount()

    const ongoing = { id: 'o1', title: 'DJing', metadata: { shape: 'ongoing' } } as unknown as Project
    render(<UpdateSheet project={ongoing} onClose={() => {}} />)
    expect(screen.getByText(/What you practised, a piece you finished/i)).toBeTruthy()
  })
})

