import { describe, it, expect } from 'vitest'
import {
  cos, linksFor, pickThread, rankTriggers, triggerPools, nearestMaking, usageFromRecipes, bumpedUsage, threadRecipe, threadCaptures, parseVec,
  type GraphNode, type Usage,
} from './venn-graph.js'

const NOW = Date.parse('2026-12-20T12:00:00Z')
const day = (n: number) => new Date(NOW - n * 86_400_000).toISOString()

/** A unit vector in 3 dims at an angle, so cosine is exactly cos(angle). */
const at = (deg: number): number[] => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180), 0]
const node = (id: string, kind: GraphNode['kind'], deg: number, ago: number | null, extra: Partial<GraphNode> = {}): GraphNode => ({
  kind, id, title: id, said: `${id} said`, at: ago === null ? null : day(ago), vec: at(deg), ...extra,
})

describe('cos / parseVec', () => {
  it('is the cosine of the angle', () => {
    expect(cos(at(0), at(60))).toBeCloseTo(0.5, 5)
  })
  it('reads a pgvector string', () => {
    expect(parseVec('[1,2,3]')).toEqual([1, 2, 3])
    expect(parseVec('nope')).toBeNull()
    expect(parseVec(null)).toBeNull()
  })
})

describe('triggerPools', () => {
  it('splits this week from old, never a project, an update or a used one', () => {
    const nodes = [
      node('new', 'memory', 0, 2),
      node('old', 'memory', 0, 90),
      node('middling', 'memory', 0, 30),
      node('proj', 'project', 0, 2),
      node('upd', 'memory', 0, 2, { update: true }),
      node('usedNew', 'memory', 0, 3),
      node('usedOld', 'memory', 0, 120),
      node('oldUsedLongAgo', 'memory', 0, 200),
      node('noVec', 'memory', 0, 2, { vec: null }),
    ]
    const usage: Usage = new Map([
      ['memory:usedNew', { uses: 1, last_used_at: day(1) }],
      ['memory:usedOld', { uses: 2, last_used_at: day(20) }],
      ['memory:oldUsedLongAgo', { uses: 1, last_used_at: day(100) }],
    ])
    const { recent, old } = triggerPools(nodes, usage, NOW)
    expect(recent.map(n => n.id)).toEqual(['new'])
    expect(old.map(n => n.id).sort()).toEqual(['old', 'oldUsedLongAgo'])
  })
})

describe('rankTriggers', () => {
  it('puts the least used, then the longest unused, first', () => {
    const a = node('a', 'memory', 0, 90), b = node('b', 'memory', 0, 90), c = node('c', 'memory', 0, 90)
    const usage: Usage = new Map([
      ['memory:a', { uses: 2, last_used_at: day(70) }],
      ['memory:b', { uses: 1, last_used_at: day(80) }],
      ['memory:c', { uses: 1, last_used_at: day(65) }],
    ])
    expect(rankTriggers([a, b, c], usage, () => 0.5).map(n => n.id)).toEqual(['b', 'c', 'a'])
  })
})

describe('linksFor', () => {
  const trigger = node('t', 'memory', 0, 2)
  it('prefers related-but-different over more of the same, and a different kind', () => {
    const nodes = [
      trigger,
      node('same', 'memory', 22, 100),   // 0.927: nearly the same note, past the sweet spot
      node('other', 'memory', 45, 100),  // 0.707: in the band
      node('film', 'list_item', -50, 100),// 0.643: a different kind
      node('far', 'memory', 70, 100),    // 0.34: below the floor
    ]
    const out = linksFor(trigger, nodes, new Map(), NOW)
    expect(out.map(l => l.node.id)).toEqual(['other', 'film'])
  })
  it('pushes the second link away from the first', () => {
    const nodes = [trigger, node('a', 'memory', 40, 100), node('a2', 'memory', 44, 100), node('b', 'memory', -48, 100)]
    // a and a2 are near each other; b is on the other side. After a, b wins over a2.
    const ids = linksFor(trigger, nodes, new Map(), NOW).map(l => l.node.id)
    expect(ids).toContain('b')
    expect(ids).toHaveLength(2)
  })
  it('leaves out a restatement, and anything under the floor', () => {
    const nodes = [trigger, node('dup', 'memory', 5, 100), node('far', 'memory', 60, 100)]
    expect(linksFor(trigger, nodes, new Map(), NOW)).toEqual([])
  })
  it('does not pull in a note an episode used lately, but a project may come up again', () => {
    const nodes = [trigger, node('used', 'memory', 40, 100), node('proj', 'project', 42, 100)]
    const usage: Usage = new Map([
      ['memory:used', { uses: 1, last_used_at: day(5) }],
      ['project:proj', { uses: 4, last_used_at: day(2) }],
    ])
    expect(linksFor(trigger, nodes, usage, NOW).map(l => l.node.id)).toEqual(['proj'])
  })
  it('takes one link when only one is related', () => {
    const nodes = [trigger, node('a', 'memory', 40, 100), node('b', 'list_item', 80, 100)]
    expect(linksFor(trigger, nodes, new Map(), NOW).map(l => l.node.id)).toEqual(['a'])
  })
})

describe('pickThread', () => {
  const nodes = [
    node('recent', 'memory', 0, 2),
    node('old', 'memory', 180, 90),
    node('r1', 'memory', 25, 100), node('r2', 'list_item', 28, 100),
    node('o1', 'memory', 155, 100), node('o2', 'project', 205, 100),
  ]
  it('starts from this week, then alternates to an old one', () => {
    const first = pickThread(nodes, new Map(), [], NOW, () => 0.5)!
    expect(first.pool).toBe('recent')
    expect(first.trigger.id).toBe('recent')
    const second = pickThread(nodes, new Map(), [{ thread: { pool: 'recent' } }], NOW, () => 0.5)!
    expect(second.pool).toBe('old')
    expect(second.trigger.id).toBe('old')
    expect(second.links.map(l => l.node.id)).toEqual(expect.arrayContaining(['o1', 'o2']))
  })
  it('gives way to the other pool when one is empty', () => {
    const onlyOld = nodes.filter(n => n.id !== 'recent')
    expect(pickThread(onlyOld, new Map(), [], NOW, () => 0.5)!.pool).toBe('old')
  })
  it('skips a trigger with nothing that links to it', () => {
    const lonely = [node('recent', 'memory', 0, 2), node('old', 'memory', 180, 90), node('o1', 'memory', 160, 100)]
    const pick = pickThread(lonely, new Map(), [], NOW, () => 0.5)!
    expect(pick.trigger.id).toBe('old')
  })
  it('returns null with nothing to start from', () => {
    expect(pickThread([node('a', 'memory', 0, 2)], new Map(), [], NOW)).toBeNull()
  })
  it('0-project fallback pairs newest unused note with highest-rated unused list item when nothing clears LINK_FLOOR', () => {
    const disjoint = [
      node('olderNote', 'memory', 0, 4),
      node('newestNote', 'memory', 90, 1),
      node('film3', 'list_item', 180, 1, { rating: 3 }),
      node('film5', 'list_item', 180, 3, { rating: 5 }),
    ]
    const pick = pickThread(disjoint, new Map(), [], NOW)!
    expect(pick).not.toBeNull()
    expect(pick.pool).toBe('recent')
    expect(pick.trigger.id).toBe('newestNote')
    expect(pick.links.map(l => l.node.id)).toEqual(['film5'])
  })
  it('0-project fallback pairs newest unused note with a second unused note when no list items exist', () => {
    const disjoint = [
      node('n1', 'memory', 0, 5),
      node('n2', 'memory', 90, 1),
    ]
    const pick = pickThread(disjoint, new Map(), [], NOW)!
    expect(pick).not.toBeNull()
    expect(pick.trigger.id).toBe('n2')
    expect(pick.links.map(l => l.node.id)).toEqual(['n1'])
  })
  it('does not trigger 0-project fallback when a making project exists', () => {
    const withProject = [
      node('n1', 'memory', 0, 1),
      node('film5', 'list_item', 90, 1, { rating: 5 }),
      node('proj', 'project', 180, 10, { making: true }),
    ]
    expect(pickThread(withProject, new Map(), [], NOW)).toBeNull()
  })
})

describe('nearestMaking / threadRecipe / usage', () => {
  const pick = { pool: 'recent' as const, trigger: node('t', 'memory', 0, 2), links: [{ node: node('l', 'memory', 20, 100), sim: 0.94 }] }
  const nodes = [pick.trigger, pick.links[0].node, node('book', 'project', 10, 400, { making: true }), node('mix', 'project', 40, 400, { making: true }), node('idea', 'project', 5, 400)]
  it('finds the genuinely nearest active project (never an idea, never swaps to runner-up, and returns null when unrelated)', () => {
    expect(nearestMaking(pick, nodes, [])!.id).toBe('book')
    expect(nearestMaking(pick, nodes, [{ anchor_id: 'book' }])!.id).toBe('book')
    const close = [...nodes.filter(n => n.id !== 'mix'), node('mix', 'project', 13, 400, { making: true })]
    expect(nearestMaking(pick, close, [{ anchor_id: 'book' }])!.id).toBe('book')
    const farOnly = [pick.trigger, pick.links[0].node, node('far', 'project', 120, 400, { making: true })]
    expect(nearestMaking(pick, farOnly, [])).toBeNull()
  })
  it('makes a thread recipe the checks can read', () => {
    const r = threadRecipe(pick, { question: 'Q?', claims: ['A case.'] }, { id: 'book', title: 'Book', lastSaid: 'did a bit' }, NOW)
    expect(r.format).toBe('thread')
    expect(r.thread!.trigger.id).toBe('t')
    expect(r.thread!.outside).toEqual(['A case.'])
    expect(threadCaptures(r.thread!)).toHaveLength(2)
  })
  it('works usage out from stored recipes, and bumps counts', () => {
    const usage = usageFromRecipes([
      { thread: { at: day(3), trigger: { kind: 'memory', id: 'a' }, links: [{ kind: 'project', id: 'p' }] } },
      { thread: { at: day(9), trigger: { kind: 'memory', id: 'b' }, links: [{ kind: 'project', id: 'p' }] } },
    ])
    expect(usage.get('project:p')).toEqual({ uses: 2, last_used_at: day(3) })
    const rows = bumpedUsage(usage, [{ kind: 'project', id: 'p' }, { kind: 'memory', id: 'new' }], 'now')
    expect(rows).toEqual([
      { kind: 'project', id: 'p', uses: 3, last_used_at: 'now' },
      { kind: 'memory', id: 'new', uses: 1, last_used_at: 'now' },
    ])
  })
})

import { aboutTheApp } from './venn-thread.js'
import { isActivelyMakingProject } from './venn-carry.js'
describe('aboutTheApp', () => {
  it('keeps notes about the app out and lets the work in', () => {
    expect(aboutTheApp('Aperture large screen UI impressions')).toBe(true)
    expect(aboutTheApp('an accidental double FAB in the productivity app I am making')).toBe(true)
    expect(aboutTheApp('the dog needs to show up earlier in the book')).toBe(false)
    expect(aboutTheApp('I love an app that does one thing')).toBe(false)
  })
})

describe('Commitment Integrity & Subject Fidelity', () => {
  it('excludes composting projects and non-priority big flagships when a priority big flagship is active', () => {
    const all = [
      { id: 'main-book', is_priority: true, metadata: { stage: 'active', shape: 'big', studio_mode: 'studio' } },
      { id: 'other-book', is_priority: false, metadata: { stage: 'active', shape: 'big', studio_mode: 'studio' } },
      { id: 'mixes', is_priority: false, metadata: { stage: 'active', shape: 'ongoing', studio_mode: 'studio' } },
      { id: 'compost-art', is_priority: false, metadata: { stage: 'active', shape: 'ongoing', studio_mode: 'composting' } },
      { id: 'parked-idea', is_priority: false, metadata: { stage: 'idea', shape: 'big' } },
    ]
    expect(isActivelyMakingProject(all[0], all)).toBe(true)
    expect(isActivelyMakingProject(all[1], all)).toBe(false) // singular flagship exclusivity
    expect(isActivelyMakingProject(all[2], all)).toBe(true)  // ongoing practice coexists with flagship
    expect(isActivelyMakingProject(all[3], all)).toBe(false) // composting is not actively being made
    expect(isActivelyMakingProject(all[4], all)).toBe(false) // idea is not actively being made
  })

  it('never bait-and-switches the closing anchor when the episode thread already directly involves an active project', () => {
    const main = node('main', 'project', 10, 400, { making: true })
    const other = node('other', 'project', 11, 400, { making: true })
    const threadOnMain = {
      pool: 'recent' as const,
      trigger: node('n1', 'memory', 10, 2),
      links: [{ node: main, sim: 0.99 }],
    }
    expect(nearestMaking(threadOnMain, [threadOnMain.trigger, main, other], [{ anchor_id: 'main' }])!.id).toBe('main')
  })
})

describe('mid-age pool (days 8-60) & reading nodes', () => {
  it('captures day 8-60 notes and good reading articles in the mid pool and rotates recent -> mid -> old', () => {
    const nodes = [
      node('recentNote', 'memory', 0, 2),
      node('midNote', 'memory', 90, 25),
      node('midRead', 'reading', 95, 30),
      node('oldNote', 'memory', 180, 90),
      node('rLink', 'memory', 25, 100),
      node('mLink', 'list_item', 115, 100),
      node('oLink', 'memory', 155, 100),
    ]
    const { recent, mid, old } = triggerPools(nodes, new Map(), NOW)
    expect(recent.map(n => n.id)).toEqual(['recentNote'])
    expect(mid.map(n => n.id).sort()).toEqual(['midNote', 'midRead'])
    expect(old.map(n => n.id)).toEqual(['oldNote', 'rLink', 'mLink', 'oLink'])

    const first = pickThread(nodes, new Map(), [], NOW, () => 0.5)!
    expect(first.pool).toBe('recent')
    const second = pickThread(nodes, new Map(), [{ thread: { pool: 'recent' } }], NOW, () => 0.5)!
    expect(second.pool).toBe('mid')
    const third = pickThread(nodes, new Map(), [{ thread: { pool: 'mid' } }], NOW, () => 0.5)!
    expect(third.pool).toBe('old')
  })
})
