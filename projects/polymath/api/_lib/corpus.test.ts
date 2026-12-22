import { describe, it, expect } from 'vitest'
import { loadProjectNotes, loadBrainContext, formatBrainContextBlock } from './corpus.js'

function fakeDb(tables: Record<string, any[]>) {
  return {
    from: (name: string) => {
      const rows = [...(tables[name] ?? [])]
      const q: any = {
        select: () => q,
        eq: (k: string, v: unknown) => {
          return { ...q, _rows: rows.filter(r => r[k] === v) }
        },
        or: () => q,
        overlaps: () => q,
        order: () => q,
        limit: () => q,
        then: (resolve: (v: unknown) => void) => resolve({ data: rows, error: null }),
      }
      // Make chaining preserve simple filtering on `eq`
      let current = rows
      const chain: any = {
        select: () => chain,
        eq: (k: string, v: unknown) => { current = current.filter(r => r[k] === v); return chain },
        or: () => chain,
        overlaps: (k: string, vals: string[]) => {
          current = current.filter(r => Array.isArray(r[k]) && r[k].some((t: string) => vals.includes(t)))
          return chain
        },
        order: () => chain,
        limit: (n: number) => { current = current.slice(0, n); return chain },
        then: (resolve: (v: unknown) => void) => resolve({ data: current, error: null }),
      }
      return chain
    },
  } as any
}

describe('loadProjectNotes', () => {
  it('filters out app-authored, elicited, and sensitive rows while keeping user words', async () => {
    const db = fakeDb({
      memories: [
        { id: '1', user_id: 'u1', title: 'Good note', body: 'Tidied', orig_transcript: 'My real words about chapter two', tags: [], created_at: '2026-12-20T10:00:00Z' },
        { id: '2', user_id: 'u1', title: 'Spark reply', body: 'Answering prompt', tags: ['spark-response'], created_at: '2026-12-20T09:00:00Z' },
        { id: '3', user_id: 'u1', title: 'Health', body: 'Dad had a heart attack at hospital', tags: [], created_at: '2026-12-20T08:00:00Z' },
      ],
    })
    const notes = await loadProjectNotes(db, 'u1', 'p1')
    expect(notes).toHaveLength(1)
    expect(notes[0].id).toBe('1')
    expect(notes[0].said).toBe('My real words about chapter two')
  })
})

describe('loadBrainContext & formatBrainContextBlock', () => {
  it('unifies corrections, negative taste, active project briefs, and reading gists', async () => {
    const db = fakeDb({
      user_settings: [],
      memories: [
        { user_id: 'u1', body: 'Stop assuming I want to publish a newsletter', tags: ['spark-correction'] },
        { user_id: 'u1', body: 'That analogy felt too corporate', tags: ['podcast-reaction'] },
      ],
      reading_queue: [
        { user_id: 'u1', title: 'Hustle Culture 101', resonance: 'not_for_me', metadata: {} },
        { user_id: 'u1', title: 'Quiet Craft', resonance: 'good', metadata: { gist: { bullets: ['Small batches preserve attention'] } } },
      ],
      list_items: [
        { user_id: 'u1', content: 'Overhyped thriller', reaction: 'off' },
      ],
      projects: [
        {
          user_id: 'u1',
          id: 'p1',
          title: 'The Quiet House',
          status: 'active',
          metadata: {
            summary: { text: 'A coastal winter novel' },
            next_move: { text: 'Trim chapter two without losing the silence' },
            update_insight: { text: 'Cut 30% of chapter two' },
          },
        },
      ],
    })

    const snap = await loadBrainContext(db, 'u1')
    expect(snap.corrections).toHaveLength(2)
    expect(snap.negativeTaste).toEqual(['Hustle Culture 101', 'Overhyped thriller'])
    expect(snap.activeProjectsBrief[0].nextMove).toBe('Trim chapter two without losing the silence')
    expect(snap.recentGists[0].bullets).toEqual(['Small batches preserve attention'])

    const block = formatBrainContextBlock(snap)
    expect(block).toContain('USER CORRECTIONS & PUSHBACK')
    expect(block).toContain('NOT FOR THEM')
    expect(block).toContain('The Quiet House')
    expect(block).toContain('Small batches preserve attention')
  })
})
