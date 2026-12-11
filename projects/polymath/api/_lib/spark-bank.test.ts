import { describe, it, expect, vi, beforeEach } from 'vitest'

const bakeMull = vi.fn()
vi.mock('./mull-generator.js', () => ({ bakeMull: (...a: unknown[]) => bakeMull(...a), NIGHTLY_BUDGET_MS: 30_000 }))
vi.mock('./portrait.js', () => ({ buildPortrait: async () => null }))

import { restockDryBanks, lastBakeOnOpen } from './spark-bank'

type Row = Record<string, unknown>
/** A fake client: every select on sparks returns `rows`, inserts are kept. */
function fakeClient(rows: Row[]) {
  const inserted: Row[] = []
  const query = () => {
    const q: Record<string, unknown> = {}
    const chain = () => q
    for (const k of ['select', 'eq', 'is', 'gt', 'order', 'limit']) q[k] = chain
    q.then = (ok: (v: unknown) => unknown) => ok({ data: rows, error: null })
    q.insert = (payload: Row[]) => {
      inserted.push(...payload)
      return { select: () => Promise.resolve({ data: payload, error: null }) }
    }
    return q
  }
  return { client: { from: query } as never, inserted }
}

const NOW = Date.parse('2026-12-11T12:00:00Z')
const DAY = 86_400_000

beforeEach(() => { bakeMull.mockReset(); lastBakeOnOpen.clear() })

describe('restockDryBanks', () => {
  it('bakes when nothing unseen is waiting and the last bake is days old', async () => {
    bakeMull.mockResolvedValue([{ type: 'mull', text: 'A take', project_id: null }])
    const old = new Date(NOW - 3 * DAY).toISOString()
    const { client, inserted } = fakeClient([{ user_id: 'u1', created_at: old, shown_at: old, form: 'question', expires_at: new Date(NOW + DAY).toISOString() }])
    const r = await restockDryBanks(client, NOW)
    expect(bakeMull).toHaveBeenCalledTimes(1)
    expect(r.baked).toEqual([{ user: 'u1', added: 1, reason: undefined }])
    expect(inserted).toHaveLength(1)
  })

  it('leaves a bank alone that was baked in the last 20 hours', async () => {
    const fresh = new Date(NOW - 2 * 3600_000).toISOString()
    const { client } = fakeClient([{ user_id: 'u1', created_at: fresh, shown_at: fresh, form: 'question', expires_at: new Date(NOW + DAY).toISOString() }])
    const r = await restockDryBanks(client, NOW)
    expect(bakeMull).not.toHaveBeenCalled()
    expect(r.baked).toEqual([])
  })

  it('tries once per 20 hours, even when the bake comes back empty', async () => {
    bakeMull.mockResolvedValue([])
    const old = new Date(NOW - 3 * DAY).toISOString()
    const { client } = fakeClient([{ user_id: 'u1', created_at: old, shown_at: old, form: 'question', expires_at: new Date(NOW + DAY).toISOString() }])
    await restockDryBanks(client, NOW)
    await restockDryBanks(client, NOW + 2 * 3600_000)
    expect(bakeMull).toHaveBeenCalledTimes(1)
  })
})
