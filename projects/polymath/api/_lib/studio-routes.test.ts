import { describe, it, expect } from 'vitest'
import { formatDossierForPrompt, matchCreativeFuel, readDossier } from './studio-routes.js'
import { isQuotaMove } from './next-move.js'
import { readLedger } from './ledger.js'

describe('isQuotaMove', () => {
  it('rejects mechanical page, word, and time quotas', () => {
    expect(isQuotaMove('Write the next 3 pages.')).toBe(true)
    expect(isQuotaMove('Rewrite the next three pages of chapter five.')).toBe(true)
    expect(isQuotaMove('Draft 500 words before dinner.')).toBe(true)
    expect(isQuotaMove('Work for 30 minutes on the canvas.')).toBe(true)
    expect(isQuotaMove('Sketch for 15 mins.')).toBe(true)
  })

  it('allows concrete creative tensions and specific moves', () => {
    expect(isQuotaMove('Decide whether chapter four reveals the letter or keeps it quiet.')).toBe(false)
    expect(isQuotaMove('Test a longer bass transition between track 3 and track 4.')).toBe(false)
  })
})

describe('matchCreativeFuel', () => {
  it('matches relevant reading and list items by project keywords', () => {
    const fuel = matchCreativeFuel(
      'Ambient DJ mixes and field recordings',
      [
        { id: 'r1', title: 'How ambient field recordings shape tension', url: 'https://example.com/1' },
        { id: 'r2', title: 'Sourdough hydration ratios', url: 'https://example.com/2' },
      ],
      [
        { id: 'l1', content: 'Brian Eno — Ambient 1', metadata: { creator: 'Brian Eno' } },
        { id: 'l2', content: 'Best espresso grinders', metadata: {} },
      ],
    )
    expect(fuel.map(f => f.id)).toEqual(['r1', 'l1'])
  })
})

describe('readLedger arc trajectory', () => {
  it('parses a grounded 3-beat arc (started, shifted, emerging) and drops boastful arcs', () => {
    const input = {
      title: 'DJ Mixes',
      description: 'Ongoing house and ambient sets',
      pieces: [
        { n: 1, line: '2026-10-01: Mix 1 — slow ambient opener' },
        { n: 2, line: '2026-12-01: Mix 2 — tighter percussion blends' },
      ],
      notes: ['trying to hold tension across long transitions'],
    }
    const ok = readLedger(
      {
        can: [],
        still: '',
        size_up: '',
        size_up_title: '',
        arc: {
          started: 'Early mixes opened slowly with long ambient stretches.',
          shifted: 'Recent sets tightened the percussion transitions.',
          emerging: 'A focus on holding tension across longer blends.',
        },
      },
      input,
    )
    expect(ok?.arc?.started).toContain('ambient')
    expect(ok?.arc?.shifted).toContain('percussion')
    expect(ok?.arc?.emerging).toContain('tension')

    const boastful = readLedger(
      {
        can: [],
        still: '',
        size_up: '',
        size_up_title: '',
        arc: {
          started: 'You are a brilliant natural DJ.',
          shifted: 'Amazing mastery of the decks.',
          emerging: 'World-class perfection.',
        },
      },
      input,
    )
    expect(boastful).toBeNull()
  })
})

describe('ProjectDossier helpers', () => {
  it('reads and formats a Living Project Dossier cleanly', () => {
    const dossier = readDossier({
      dossier: {
        vision: 'Late-night motorway petrol stations photographed like Edward Hopper paintings.',
        tension: 'Deciding whether to keep people out of frame or let a lone figure anchor the scale.',
        taste_anchors: ['Edward Hopper', 'Wim Wenders'],
        anti_goals: ['Instagram neon clichés'],
        host_question: 'Does a lone figure break the stillness or prove it?',
      },
    })
    expect(dossier?.vision).toContain('Edward Hopper')
    expect(dossier?.host_question).toContain('lone figure')
    const prompt = formatDossierForPrompt(dossier)
    expect(prompt).toContain('What it really is in their head:')
    expect(prompt).toContain('Live creative tension:')
    expect(prompt).toContain('Taste DNA / touchstones: Edward Hopper, Wim Wenders')
    expect(prompt).toContain('Refuses to become: Instagram neon clichés')
  })
})
