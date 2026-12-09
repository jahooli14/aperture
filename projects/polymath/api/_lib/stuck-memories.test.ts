import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { processStuckMemories, healStuckOnOpen, shouldHeal, HEAL_EVERY_MS } from './stuck-memories'

function fakeSupabase(rows: { id: string }[], error: { message: string } | null = null) {
  const calls: Record<string, unknown[]> = {}
  const eqs: unknown[][] = []
  const q: any = {}
  for (const m of ['from', 'select', 'eq', 'or', 'lt', 'order']) {
    q[m] = (...args: unknown[]) => { calls[m] = args; if (m === 'eq') eqs.push(args); return q }
  }
  q.limit = (n: number) => { calls.limit = [n]; return Promise.resolve({ data: error ? null : rows.slice(0, n), error }) }
  return { client: q as SupabaseClient, calls, eqs }
}

describe('processStuckMemories', () => {
  it('processes each stuck note and counts failures without stopping', async () => {
    const { client, calls } = fakeSupabase([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
    const seen: string[] = []
    const run = await processStuckMemories(client, {
      limit: 3,
      budgetMs: 30_000,
      process: async id => { seen.push(id); if (id === 'b') throw new Error('bad json') },
    })
    expect(seen).toEqual(['a', 'b', 'c'])
    expect(run).toMatchObject({ success: true, found: 3, processed: 2, failed: 1 })
    expect(run.failures).toEqual([{ id: 'b', error: 'bad json' }])
    expect(calls.limit).toEqual([3])
    expect(calls.or).toEqual(['process_attempts.is.null,process_attempts.lt.5'])
  })

  it('stops starting new notes once the budget is spent', async () => {
    const { client } = fakeSupabase([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
    let t = 0
    const seen: string[] = []
    const run = await processStuckMemories(client, {
      limit: 3,
      budgetMs: 10_000,
      now: () => t,
      process: async id => { seen.push(id); t += 11_000 },
    })
    expect(seen).toEqual(['a'])
    expect(run.processed).toBe(1)
    expect(run.found).toBe(3)
  })

  it('reports a query error instead of reading it as nothing stuck', async () => {
    const { client } = fakeSupabase([], { message: 'timeout' })
    const run = await processStuckMemories(client, { limit: 3, budgetMs: 1000, process: async () => {} })
    expect(run).toMatchObject({ success: false, error: 'timeout', found: 0 })
  })
})

describe('healStuckOnOpen', () => {
  it('retries only this person\'s notes, two at most', async () => {
    const { client, calls, eqs } = fakeSupabase([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
    const seen: string[] = []
    const run = await healStuckOnOpen(client, 'user-1', { now: () => 1e12, process: async id => { seen.push(id) } })
    expect(seen).toEqual(['a', 'b'])
    expect(run).toMatchObject({ processed: 2 })
    expect(calls.limit).toEqual([2])
    expect(eqs).toContainEqual(['user_id', 'user-1'])
  })

  it('is throttled per person between opens', async () => {
    const { client } = fakeSupabase([{ id: 'a' }])
    const t0 = 2e12
    const process = async () => {}
    expect(await healStuckOnOpen(client, 'user-2', { now: () => t0, process })).not.toBeNull()
    expect(await healStuckOnOpen(client, 'user-2', { now: () => t0 + 60_000, process })).toBeNull()
    expect(await healStuckOnOpen(client, 'user-3', { now: () => t0 + 60_000, process })).not.toBeNull()
    expect(await healStuckOnOpen(client, 'user-2', { now: () => t0 + HEAL_EVERY_MS, process })).not.toBeNull()
  })

  it('shouldHeal', () => {
    expect(shouldHeal(undefined, 5)).toBe(true)
    expect(shouldHeal(0, HEAL_EVERY_MS - 1)).toBe(false)
  })
})
