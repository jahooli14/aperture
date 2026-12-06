import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const post = vi.fn()
vi.mock('../../lib/apiClient', () => ({ api: { post: (...a: unknown[]) => post(...a), get: vi.fn() } }))
const updateProject = vi.fn()
const startNextCycle = vi.fn()
vi.mock('../../stores/useProjectStore', () => ({ useProjectStore: { getState: () => ({ fetchProjects: vi.fn(), updateProject, allProjects: [] }), setState: vi.fn() } }))
vi.mock('../VoiceInput', () => ({ VoiceInput: () => <button aria-label="mic" />, InFieldMic: () => <button aria-label="mic" /> }))

import { UpdateSheet } from './UpdateSheet'
import type { Project } from '../../types'

const project = { id: 'p1', title: 'Going Analogue', metadata: { themes: [{ text: 'Do the full trim', at: '2026-10-01T00:00:00Z' }] } } as unknown as Project

describe('UpdateSheet', () => {
  beforeEach(() => { try { localStorage.clear() } catch { /* */ } post.mockReset(); updateProject.mockReset(); startNextCycle.mockReset() })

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

  it('asks how it went and saves what you say to this project', async () => {
    post.mockResolvedValue({ themes: [{ text: 'Do the full trim', at: 'x' }], changed: false })
    render(<UpdateSheet project={project} onClose={() => {}} />)
    expect(screen.getByText('How did it go?')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText(/slow blend/), { target: { value: 'Pasted the comments into Claude' } })
    fireEvent.click(screen.getByText('Save update'))
    await waitFor(() => expect(post).toHaveBeenCalledWith(
      'utilities?resource=project-update', { project_id: 'p1', text: 'Pasted the comments into Claude' }, expect.anything(),
    ))
    expect(await screen.findByText('Your threads still hold.')).toBeTruthy()
  })

  it('shows the new lines when they changed, and Undo puts the old ones back', async () => {
    post.mockResolvedValueOnce({ themes: [{ text: 'The voice is close now', at: 'x' }], changed: true, previous: ['Do the full trim'] })
    post.mockResolvedValueOnce({})
    render(<UpdateSheet project={project} onClose={() => {}} />)
    fireEvent.change(screen.getByPlaceholderText(/slow blend/), { target: { value: 'Voice is close now' } })
    fireEvent.click(screen.getByText('Save update'))
    expect(await screen.findByText('The voice is close now')).toBeTruthy()
    fireEvent.click(screen.getByText('Undo that'))
    await waitFor(() => expect(post).toHaveBeenLastCalledWith('utilities?resource=themes', { project_id: 'p1', action: 'set', themes: ['Do the full trim'] }))
    expect(await screen.findByText('Put your old threads back.')).toBeTruthy()
  })

  it('keeps what you wrote when saving fails', async () => {
    post.mockRejectedValue(new Error('no'))
    render(<UpdateSheet project={project} onClose={() => {}} />)
    const box = screen.getByPlaceholderText(/slow blend/) as HTMLTextAreaElement
    fireEvent.change(box, { target: { value: 'Some words' } })
    fireEvent.click(screen.getByText('Save update'))
    expect(await screen.findByText(/What you wrote is still here/)).toBeTruthy()
    expect(box.value).toBe('Some words')
  })

  it('does not save nothing', () => {
    render(<UpdateSheet project={project} onClose={() => {}} />)
    expect((screen.getByText('Save update') as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('UpdateSheet on a one-off project', () => {
  const oneOff = { id: 'c1', title: 'Graham coaster', metadata: { next_move: { text: 'Cut the cork square. Done when it sits flat.', kind: 'move' } } } as unknown as Project
  beforeEach(() => { try { localStorage.clear() } catch { /* */ } post.mockReset(); updateProject.mockReset() })

  it('logs what you did and shows the next move', async () => {
    post.mockResolvedValue({ themes: [], changed: false, logged: 'Cut the cork square. Done when it sits flat.', move: { text: 'Glue the felt on. Done when it holds.', kind: 'move' } })
    render(<UpdateSheet project={oneOff} onClose={() => {}} />)
    fireEvent.change(screen.getByPlaceholderText(/Trimmed chapter two/), { target: { value: 'Cut the cork' } })
    fireEvent.click(screen.getByText('Save update'))
    expect(await screen.findByText(/Logged as done: Cut the cork square\./)).toBeTruthy()
    expect(screen.getByText('Glue the felt on.')).toBeTruthy()
    expect(screen.getByText('Done when it holds.')).toBeTruthy()
  })

  it('offers to finish when it sounds finished, and does it in one tap', async () => {
    post.mockResolvedValue({ themes: [], changed: false, logged: 'Glue the felt on.', project_done: true })
    const onClose = vi.fn()
    render(<UpdateSheet project={oneOff} onClose={onClose} />)
    fireEvent.change(screen.getByPlaceholderText(/Trimmed chapter two/), { target: { value: 'All done, they look great' } })
    fireEvent.click(screen.getByText('Save update'))
    fireEvent.click(await screen.findByText('Mark it done'))
    await waitFor(() => expect(updateProject).toHaveBeenCalledWith('c1', { status: 'completed' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })
})

describe('UpdateSheet on a project waiting for its first move', () => {
  it('asks the fork as the question and sends the answer as an answer', async () => {
    const waiting = { id: 'c2', title: 'Pole lamp', metadata: { next_move: { text: 'The pole, or the wires?', kind: 'fork' } } } as unknown as Project
    render(<UpdateSheet project={waiting} onClose={() => {}} />)
    expect(screen.getByText('The pole, or the wires?')).toBeTruthy()
    expect(screen.getByText('Save answer')).toBeTruthy()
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

describe('UpdateSheet daily_slot push loop confirmation', () => {
  beforeEach(() => { try { localStorage.clear() } catch { /* */ } post.mockReset() })

  it('shows tomorrow push confirmation with saved breadcrumb when daily_slot is enabled', async () => {
    const slotted = {
      id: 's1',
      title: 'Going Analogue',
      metadata: {
        daily_slot: { enabled: true, hour: 7, minute: 30, days: 'weekdays', timezone: 'Europe/London' },
      },
    } as unknown as Project
    post.mockResolvedValue({ themes: [], changed: false })
    render(<UpdateSheet project={slotted} onClose={() => {}} />)
    fireEvent.change(screen.getByPlaceholderText(/Trimmed chapter two/), {
      target: { value: 'Re-read the pay phone scene and tighten the ending' },
    })
    fireEvent.click(screen.getByText('Save update'))
    expect(await screen.findByText("Tomorrow's 07:30 push will start with:")).toBeTruthy()
    expect(screen.getByText('Re-read the pay phone scene and tighten the ending')).toBeTruthy()
  })

  it('uses nextMove.move when present for the daily_slot confirmation', async () => {
    const slotted = {
      id: 's2',
      title: 'Graham coaster',
      metadata: {
        daily_slot: { enabled: true, hour: 8, minute: 0, days: 'daily', timezone: 'UTC' },
      },
    } as unknown as Project
    post.mockResolvedValue({
      themes: [],
      changed: false,
      logged: 'Cut the cork square.',
      move: { text: 'Glue the felt on. Done when it holds.', kind: 'move' },
    })
    render(<UpdateSheet project={slotted} onClose={() => {}} />)
    fireEvent.change(screen.getByPlaceholderText(/Trimmed chapter two/), { target: { value: 'Cut the cork' } })
    fireEvent.click(screen.getByText('Save update'))
    expect(await screen.findByText("Tomorrow's 08:00 push will start with:")).toBeTruthy()
    expect(screen.getAllByText('Glue the felt on.').length).toBeGreaterThanOrEqual(2)
  })
})
