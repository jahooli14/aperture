import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

const get = vi.fn()
const post = vi.fn()
vi.mock('../../lib/apiClient', () => ({
  api: {
    get: (...a: unknown[]) => get(...a),
    post: (...a: unknown[]) => post(...a),
  },
}))
vi.mock('../home/YearAgo', () => ({ YearAgo: () => <div data-testid="year-ago" /> }))
vi.mock('../../stores/useProjectStore', () => ({
  useProjectStore: (sel: (s: { allProjects: unknown[]; fetchProjects: () => void }) => unknown) =>
    sel({ allProjects: [], fetchProjects: vi.fn() }),
}))

const { YourYearView } = await import('./YourYearView')
const { WhatItKnowsPage } = await import('../../pages/WhatItKnowsPage')

beforeEach(() => {
  get.mockReset()
  post.mockReset()
  sessionStorage.clear()
})

describe('YourYearView unified room', () => {
  it('renders YearLedger once, no Year insights stats, and Portrait sections with refresh', async () => {
    get.mockImplementation(async (url: string) => {
      if (url.startsWith('utilities?resource=mirror&span=year')) {
        return {
          year: {
            from: '2025-12-07',
            to: '2026-12-06',
            days: ['2026-12-05', '2026-12-06'],
            projects: [{ project_id: 'p1', title: 'Field Notes', days: 2, first: '2026-12-05', last: '2026-12-06' }],
            comebacks: [],
            busiest_month: { month: '2026-12', days: 2 },
          },
        }
      }
      if (url === 'utilities?resource=portrait') {
        return {
          portrait: {
            shifts: ['You shifted from planning to making.'],
            lines: [
              {
                name: 'Small tools for attention',
                first: '2026-01-10T00:00:00Z',
                rows: [{ kind: 'memory', id: 'm1', title: 'Drafted the capture loop' }],
              },
            ],
          },
        }
      }
      return { postcard: null }
    })
    post.mockResolvedValue({
      portrait: {
        shifts: ['Updated shift note.'],
        lines: [],
      },
    })

    const note = {
      id: 'n1',
      title: 'Morning walk',
      body: 'Thought about attention.',
      created_at: new Date().toISOString(),
      tags: ['attention'],
      themes: [],
    } as never

    render(
      <MemoryRouter>
        <YourYearView notes={[note]} onOpen={vi.fn()} />
      </MemoryRouter>,
    )

    // Single 52-week grid comes from YearLedger
    expect(await screen.findByText('The days you made or worked on something, this past year.')).toBeTruthy()
    expect(screen.queryByLabelText('52-week activity heatmap')).toBeNull()

    // No stats (Dec 2026): days touched is the only number shown
    expect(screen.queryByText('Year insights')).toBeNull()
    expect(screen.queryByText(/% voice/)).toBeNull()
    expect(screen.queryByText('What Theseus knows about you')).toBeNull()

    // Portrait sections embedded directly
    expect(await screen.findByText('You shifted from planning to making.')).toBeTruthy()
    expect(screen.getByText('Small tools for attention')).toBeTruthy()

    // Expand thread row
    fireEvent.click(screen.getByText('Small tools for attention'))
    expect(screen.getByText('Drafted the capture loop')).toBeTruthy()

    // Refresh portrait
    fireEvent.click(screen.getByLabelText('Refresh portrait'))
    await waitFor(() => expect(post).toHaveBeenCalledWith('utilities?resource=portrait', {}, { timeout: 60_000 }))
    expect(await screen.findByText('Updated shift note.')).toBeTruthy()
    // An empty picture is hidden, never a "Nothing yet" box
    await waitFor(() => expect(screen.queryByLabelText('What you keep coming back to')).toBeNull())
  })
})

describe('WhatItKnowsPage redirect', () => {
  it('redirects /you to /memories?tab=year', () => {
    function LocationProbe() {
      const loc = useLocation()
      return <div data-testid="loc">{`${loc.pathname}${loc.search}`}</div>
    }

    render(
      <MemoryRouter initialEntries={['/you']}>
        <Routes>
          <Route path="/you" element={<WhatItKnowsPage />} />
          <Route path="/memories" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByTestId('loc').textContent).toBe('/memories?tab=year')
  })
})
