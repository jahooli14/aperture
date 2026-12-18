import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const get = vi.fn()
const post = vi.fn()
vi.mock('../../lib/apiClient', () => ({ api: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) } }))
vi.mock('../VoiceInput', () => ({ VoiceInput: () => null }))
vi.mock('../../utils/haptics', () => ({ haptic: { light: vi.fn(), medium: vi.fn(), success: vi.fn(), error: vi.fn() } }))

let themes: { text: string; at: string }[] = []
const fetchProjects = vi.fn()
vi.mock('../../stores/useProjectStore', () => {
  const useProjectStore: any = (sel: (s: unknown) => unknown) =>
    sel({ allProjects: [{ id: 'p1', title: 'The book', metadata: { themes } }] })
  useProjectStore.getState = () => ({ fetchProjects })
  return { useProjectStore, useFocusProject: () => null }
})

const { StandingQuestion } = await import('./StandingQuestion')

const TAKE = 'You rewrote chapter nine four times. You said a recording only works in one take. I think chapter nine needs one slow sitting.'

beforeEach(() => {
  localStorage.clear()
  get.mockReset(); post.mockReset(); fetchProjects.mockReset(); themes = []
  get.mockResolvedValue({ spark: { id: 's1', type: 'mull', text: TAKE, project_id: 'p1', projects: { title: 'The book' }, sources: [], stake: 'Chapter nine gets one slow sitting.' } })
  post.mockResolvedValue({ project_title: 'The book' })
})

async function answer(stance: string) {
  render(<MemoryRouter><StandingQuestion /></MemoryRouter>)
  await screen.findByText(/one slow sitting/)
  fireEvent.click(screen.getByText('say what you think'))
  fireEvent.click(await screen.findByText(stance))
  fireEvent.click(await screen.findByText('Done'))
}

describe('keeping a yes', () => {
  it('offers the stake after a yes and keeps it as a theme in one tap', async () => {
    await answer('yes')
    const keep = await screen.findByText(/Add as a thread:/)
    fireEvent.click(keep)
    await waitFor(() => expect(post).toHaveBeenCalledWith('utilities?resource=themes', {
      project_id: 'p1', action: 'set', themes: ['Chapter nine gets one slow sitting'],
    }))
    expect(await screen.findByText(/It's on The book now/)).toBeTruthy()
    expect(fetchProjects).toHaveBeenCalled()
  })

  it('adds to the themes already there', async () => {
    themes = [{ text: 'Every chapter in the new voice', at: '2026-10-01T00:00:00Z' }]
    await answer('yes')
    fireEvent.click(await screen.findByText(/Add as a thread:/))
    await waitFor(() => expect(post).toHaveBeenCalledWith('utilities?resource=themes', {
      project_id: 'p1', action: 'set', themes: ['Every chapter in the new voice', 'Chapter nine gets one slow sitting'],
    }))
  })

  it('offers nothing after a no', async () => {
    await answer('no')
    await screen.findByText(/Wrong is useful too/)
    expect(screen.queryByText(/Add as a thread:/)).toBeNull()
  })

  it('offers nothing when the project already has three', async () => {
    themes = ['a', 'b', 'c'].map(t => ({ text: t, at: '2026-10-01T00:00:00Z' }))
    await answer('yes')
    await screen.findByText(/Noted/)
    expect(screen.queryByText(/Add as a thread:/)).toBeNull()
  })

  it('says so when keeping fails, and the line stays', async () => {
    await answer('yes')
    post.mockRejectedValueOnce(new Error('nope'))
    fireEvent.click(await screen.findByText(/Add as a thread:/))
    expect(await screen.findByText(/Couldn't keep that/)).toBeTruthy()
    expect(screen.getByText('Chapter nine gets one slow sitting')).toBeTruthy()
  })
})

describe('when the reroll comes back empty', () => {
  it('quietly asks once more and never says the notes are empty or that it failed', async () => {
    get.mockResolvedValue({ spark: null })
    post.mockResolvedValue({ rerolled: false, reason: 'did not land', slow: true })
    render(<MemoryRouter><StandingQuestion /></MemoryRouter>)
    fireEvent.click(await screen.findByText('give me something to think about'))
    await waitFor(() => expect(post.mock.calls.filter(c => String(c[0]).includes('reroll-spark'))).toHaveLength(2))
    expect(screen.queryByText(/Nothing else worth asking/)).toBeNull()
    expect(screen.queryByText(/Couldn't land one/)).toBeNull()
    expect(screen.queryByText(/Really nothing to work with/)).toBeNull()
  })
})

describe('the score', () => {
  it('is never shown on the card (8 Dec 2026: noise)', async () => {
    get.mockResolvedValue({ spark: { id: 's3', type: 'mull', text: TAKE, project_id: 'p1', projects: { title: 'The book' }, score: 82 } })
    render(<MemoryRouter><StandingQuestion /></MemoryRouter>)
    await screen.findByText(/one slow sitting/)
    expect(screen.queryByText('82%')).toBeNull()
  })
})

describe('where a take came from', () => {
  it('shows on the card, and in full in the full-screen view', async () => {
    get.mockResolvedValue({ spark: { id: 's2', type: 'mull', text: TAKE, project_id: 'p1', projects: { title: 'The book' }, sources: [{ title: 'Greenhouse note' }, { title: 'The book' }], stake: 'x' } })
    render(<MemoryRouter><StandingQuestion /></MemoryRouter>)
    const take = await screen.findByText(/one slow sitting/)
    // The header already names the book, so the card names the rest.
    expect(screen.getByText('From “Greenhouse note”')).toBeTruthy()
    fireEvent.click(take)
    expect(await screen.findByText(/Greenhouse note \+ The book/)).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0])
    await waitFor(() => expect(screen.queryByText(/Greenhouse note \+ The book/)).toBeNull())
  })
})

describe('carrying and full-screen actions', () => {
  it('shows a Carrying indicator after tapping Carry this', async () => {
    render(<MemoryRouter><StandingQuestion /></MemoryRouter>)
    const take = await screen.findByText(/one slow sitting/)
    expect(screen.queryByText('Carrying')).toBeNull()
    fireEvent.click(take)
    fireEvent.click(await screen.findByText('Carry this'))
    expect(await screen.findByText('Carrying')).toBeTruthy()
  })

  it('opens the answering panel from Say something in full-screen view', async () => {
    render(<MemoryRouter><StandingQuestion /></MemoryRouter>)
    const take = await screen.findByText(/one slow sitting/)
    fireEvent.click(take)
    fireEvent.click(await screen.findByText('Say something'))
    expect(await screen.findByText('yes')).toBeTruthy()
  })
})
