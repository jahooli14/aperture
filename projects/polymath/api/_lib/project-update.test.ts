import { describe, it, expect, vi } from 'vitest'

vi.mock('./process-memory.js', () => ({ processMemory: () => new Promise(() => {}) }))
vi.mock('./project-catchup-routes.js', () => ({ refreshThemes: () => new Promise(() => {}) }))
vi.mock('./move-say.js', () => ({ moveFromUpdate: () => new Promise(() => {}) }))
vi.mock('./project-parts.js', () => ({ tickFromSaid: async () => [], readParts: () => [] }))

import { isRepeatSend, saveProjectUpdate } from './project-update.js'

function fakeSupabase() {
  const chain: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'update', 'insert', 'filter', 'like', 'gte', 'order']) chain[m] = () => chain
  chain.limit = async () => ({ data: [], error: null })
  chain.single = async () => ({ data: { id: 'p1' }, error: null })
  return { from: () => chain } as never
}

describe('saveProjectUpdate', () => {
  it('still answers ok when the model steps never finish', async () => {
    vi.useFakeTimers()
    const done = saveProjectUpdate(fakeSupabase(), 'u1', 'p1', 'did chapter two')
    await vi.advanceTimersByTimeAsync(46_000)
    const out = await done
    vi.useRealTimers()
    expect(out.ok).toBe(true)
  })
})

/** Records what was written where; the first .limit() is the recent-updates read. */
function recordingSupabase(recent: { id: string; orig_transcript: string }[]) {
  const writes: { table: string; op: string; row: unknown }[] = []
  let limits = 0
  const from = (table: string) => {
    const chain: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'filter', 'like', 'gte', 'order']) chain[m] = () => chain
    chain.insert = (row: unknown) => { writes.push({ table, op: 'insert', row }); return chain }
    chain.update = (row: unknown) => { writes.push({ table, op: 'update', row }); return chain }
    chain.limit = async () => ({ data: limits++ === 0 ? recent : [], error: null })
    chain.single = async () => ({ data: { id: table === 'memories' ? 'm1' : 'p1', title: 'Going Analogue', metadata: {} }, error: null })
    return chain
  }
  return { supabase: { from } as never, writes }
}

describe('saveProjectUpdate with a corrected resend', () => {
  const said = "I've gone back to the start and am rewriting each line that comes across as AI, on page 3 out of 147 currently."
  it('replaces the first note instead of adding a second (the book, 12 Dec)', async () => {
    vi.useFakeTimers()
    const { supabase, writes } = recordingSupabase([{ id: 'm0', orig_transcript: said.replace('147', '1_7') }])
    const done = saveProjectUpdate(supabase, 'u1', 'p1', said)
    await vi.advanceTimersByTimeAsync(46_000)
    expect((await done).ok).toBe(true)
    vi.useRealTimers()
    const mem = writes.filter(w => w.table === 'memories')
    expect(mem.map(w => w.op)).toEqual(['update'])
    expect((mem[0].row as { orig_transcript: string }).orig_transcript).toBe(said)
  })
  it('a different update is a new note', async () => {
    vi.useFakeTimers()
    const { supabase, writes } = recordingSupabase([{ id: 'm0', orig_transcript: 'Finished chapter one and started on the second chapter tonight after work.' }])
    const done = saveProjectUpdate(supabase, 'u1', 'p1', said)
    await vi.advanceTimersByTimeAsync(46_000)
    await done
    vi.useRealTimers()
    expect(writes.filter(w => w.table === 'memories').map(w => w.op)).toEqual(['insert'])
  })
})

describe('isRepeatSend', () => {
  it('the same words sent twice are one update', () => {
    expect(isRepeatSend('On page 3 of 17.  ', 'on page 3 of 17.')).toBe(true)
  })
  it('different words are a new update', () => {
    expect(isRepeatSend('On page 3 of 17.', 'On page 4 of 17.')).toBe(false)
    expect(isRepeatSend(null, 'On page 4 of 17.')).toBe(false)
  })
})
