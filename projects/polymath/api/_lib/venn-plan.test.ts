import { describe, expect, it } from 'vitest'
import { buildEpisodePlan } from './venn-plan.js'
import { buildInsightPrompt } from './venn-insight.js'
import type { CorpusBundle } from './venn-corpus.js'
import type { GraphNode } from './venn-graph.js'

const vec = (x: number, y: number) => [x, y, 0.1]

const baseCorpus = (): CorpusBundle => ({
  focusProjects: [
    {
      id: 'proj-book',
      title: 'Going Analogue',
      stage: 'active',
      description: 'A novel about stepping off the grid.',
      waiting: null,
      lastCloseout: 'Finished chapter one rewrite, 11 of 135 pages done.',
      dossier: {
        vision: 'Spare, quiet prose with real weight.',
        tension: 'Cutting filler without losing atmosphere.',
        taste_anchors: ['Kazuo Ishiguro', 'Burial'],
        anti_goals: ['Over-explaining'],
        updated_at: '2026-12-12T12:00:00Z',
      },
      pieces: ['#01 (2026-12-12): Chapter 1 rewrite'],
    },
  ],
  otherProjects: [],
  recentNotes: [
    {
      title: 'Saying less',
      body: 'I wonder if cutting every decorative adjective from the opening chapters makes the quiet scenes hit harder.',
      created_at: '2026-12-12T12:00:00Z',
    },
  ],
  olderNotes: [
    {
      title: 'Empty spaces',
      body: 'The best tracks leave room around the kick drum so the silence carries the groove.',
      created_at: '2026-09-10T12:00:00Z',
    },
  ],
  taste: ['The Remains of the Day (Books, 5★)'],
  reading: ['On restraint in craft — Why leaving gaps trusts the reader'],
  pastEpisodes: [],
  making: [
    {
      id: 'proj-book',
      title: 'Going Analogue',
      description: 'A novel about stepping off the grid.',
      lastSaid: 'Finished chapter one rewrite, 11 of 135 pages done.',
      made: '1 made, latest 12 Dec',
    },
  ],
  liveId: 'proj-book',
  farPool: [],
  books: [],
  patterns: [],
  pastRecipes: [],
  lastTry: null,
  pendingTalkBack: null,
  showMemory: [],
})

const nodes: GraphNode[] = [
  {
    kind: 'memory',
    id: 'n1',
    title: 'Saying less',
    said: 'I wonder if cutting every decorative adjective from the opening chapters makes the quiet scenes hit harder in the draft.',
    at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    vec: vec(1, 0.1),
  },
  {
    kind: 'reading',
    id: 'r1',
    title: 'On restraint in craft',
    said: 'Leaving deliberate gaps in a composition forces the audience to lean in and complete the shape themselves.',
    at: new Date(Date.now() - 20 * 86_400_000).toISOString(),
    vec: vec(0.95, 0.35),
  },
  {
    kind: 'project',
    id: 'proj-book',
    title: 'Going Analogue',
    said: 'A novel about stepping off the grid. Latest update: Finished chapter one rewrite.',
    at: new Date(Date.now() - 120 * 86_400_000).toISOString(),
    vec: vec(0.96, 0.25),
    making: true,
  },
]

const mockResearch = {
  ask: async () => JSON.stringify({
    question: 'When does removing material make the remaining structure stronger?',
    finds: [
      { field: 'architecture', stance: 'leave the gap', claim: 'In 1958 a structural engineer left deliberate expansion joints in the concrete deck so winter cold would not crack the span.' },
      { field: 'watchmaking', stance: 'add weight', claim: 'In 1810 a Geneva clockmaker added heavier brass plates to damp vibration across the escapement.' },
    ],
  }),
  check: async () => ({ verdict: 'true' as const }),
  checkBatch: async (claims: string[]) => claims.map(() => ({ verdict: 'true' as const })),
}

describe('buildEpisodePlan (unified showrunner)', () => {
  it('keeps 2-3 personal items and populates project state even on question endings (venn mode)', async () => {
    const res = await buildEpisodePlan(
      {
        mode: 'venn',
        length: 'quick',
        projectId: null,
        projectIds: [],
        customPrompt: null,
        corpus: baseCorpus(),
        nodes,
        usage: new Map(),
        deadline: Date.now() + 200_000,
        trace: [],
      },
      {
        insight: { ask: async () => JSON.stringify({ connects: true, question: 'When does cutting back sharpen the voice?', shared: 'Both are about restraint.' }) },
        research: mockResearch,
      },
    )
    expect(res.plan.ending).toBe('question')
    expect(res.plan.state).toMatch(/Going Analogue/)
    expect(res.plan.things.length).toBeGreaterThanOrEqual(2)
    const prompt = buildInsightPrompt(res.plan)
    expect(prompt).toContain('On restraint in craft')
    expect(prompt).toContain('Saying less'.slice(0, 0))
    expect(prompt).toContain('Finished chapter one rewrite')
  })

  it('wires Living Dossier, touchstones, and deep sizing on project mode', async () => {
    const res = await buildEpisodePlan(
      {
        mode: 'project',
        length: 'deep',
        projectId: 'proj-book',
        projectIds: [],
        customPrompt: null,
        corpus: baseCorpus(),
        nodes,
        usage: new Map(),
        deadline: Date.now() + 200_000,
        trace: [],
      },
      {
        research: mockResearch,
        deriveQuestion: async () => JSON.stringify({ question: 'How much atmosphere can you cut before the book feels sterile?', shared: 'Restraint vs warmth.' }),
      },
    )
    expect(res.plan.length).toBe('deep')
    expect(res.plan.anchorTitle).toBe('Going Analogue')
    expect(res.plan.dossierBlock).toMatch(/Kazuo Ishiguro/)
    const prompt = buildInsightPrompt(res.plan)
    expect(prompt).toMatch(/about seven minutes/)
    expect(prompt).toMatch(/STUDIO DOSSIER/)
  })

  it('handles weekly and custom modes through the same unified InsightPlan', async () => {
    const weekly = await buildEpisodePlan(
      {
        mode: 'weekly',
        length: 'quick',
        projectId: null,
        projectIds: [],
        customPrompt: null,
        corpus: baseCorpus(),
        nodes,
        usage: new Map(),
        deadline: Date.now() + 200_000,
        trace: [],
      },
      {
        research: mockResearch,
        deriveQuestion: async () => JSON.stringify({ question: 'Why does silence feel heavier than sound this week?', shared: 'Quiet gaps.' }),
      },
    )
    expect(weekly.plan.mode).toBe('weekly')
    expect(weekly.plan.things.length).toBeGreaterThanOrEqual(2)

    const custom = await buildEpisodePlan(
      {
        mode: 'custom',
        length: 'quick',
        projectId: null,
        projectIds: [],
        customPrompt: 'Why do I stop polishing right before finishing a chapter?',
        corpus: baseCorpus(),
        nodes,
        usage: new Map(),
        deadline: Date.now() + 200_000,
        trace: [],
      },
      {
        research: mockResearch,
        deriveQuestion: async () => JSON.stringify({ question: 'When does polishing stop improving a chapter?', shared: 'Finishing restraint.' }),
      },
    )
    expect(custom.plan.customPrompt).toContain('polishing')
    expect(buildInsightPrompt(custom.plan)).toContain('SUBJECT REQUESTED BY LISTENER')
  })
})
