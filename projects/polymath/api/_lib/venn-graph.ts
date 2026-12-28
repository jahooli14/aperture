/**
 * Which of their things an episode is built from. Pure + tested.
 *
 * Why (20 Dec 2026, owner): a pattern episode had ~100 words of true material,
 * so it came out two minutes long and padded with invention. The fix is more
 * real material, not more words: one TRIGGER (a note from this week, or a
 * note nothing has used for 60 days), the two or three things of theirs that
 * link to it, and outside cases found on the web.
 *
 * The links are a graph worked out from the vectors they already have
 * (notes, list items, projects), like Obsidian's but never shown: nobody
 * sees it, it only picks what an episode is made from. Each thing used gets
 * a counter and a last-used date (`podcast_uses`), so over weeks every note
 * gets its turn and nothing is the subject twice.
 *
 * Measured space (CLAUDE.md, embeddings): real meaning matches score 0.6-0.7,
 * noise 0.50-0.58, restatements 0.93+. So a link needs 0.6 and stays under
 * 0.94; among those, the ones that are related but not more of the same win.
 */

import type { EpisodeSource, Recipe, ThreadItem, ThreadPlan, PastRecipe } from './venn-recipe.js'
import type { Shape, Lead } from './venn-shape.js'

export type NodeKind = 'memory' | 'list_item' | 'project' | 'reading'

export interface GraphNode {
  kind: NodeKind
  id: string
  title: string
  /** What they said, or what it is, in whole sentences. */
  said: string
  /** When it was captured or added (ISO). */
  at: string | null
  vec: number[] | null
  /** A project being made now. */
  making?: boolean
  /** An Update note: a progress log. It can be linked to, never the trigger. */
  update?: boolean
  /** Optional star rating on a list item (1–5), used to pick favourites first in 0-project fallback. */
  rating?: number
}

export interface UseRecord { uses: number; last_used_at: string | null }
export type Usage = Map<string, UseRecord>

export const RECENT_DAYS = 7
export const OLD_DAYS = 60
export const MID_COOLDOWN_DAYS = 30
/** A note or list item used in an episode this recently isn't linked again. */
export const RELINK_DAYS = 30
export const LINK_FLOOR = 0.6
export const LINK_CEIL = 0.94
export const LINKS_WANTED = 2

const DAY = 86_400_000
const key = (kind: string, id: string) => `${kind}:${id}`
export const nodeKey = (n: { kind: string; id: string }) => key(n.kind, n.id)

export function cos(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i] }
  return na && nb ? dot / Math.sqrt(na * nb) : 0
}

/** pgvector comes back as a JSON string; accept an array too. */
export function parseVec(v: unknown): number[] | null {
  if (Array.isArray(v)) return v.length ? (v as number[]) : null
  if (typeof v === 'string') {
    try {
      const p = JSON.parse(v)
      return Array.isArray(p) && p.length ? (p as number[]) : null
    } catch { return null }
  }
  return null
}

const lastUsedMs = (u?: UseRecord) => (u?.last_used_at ? Date.parse(u.last_used_at) : NaN)

function usedWithin(usage: Usage, n: GraphNode, days: number, now: number): boolean {
  const t = lastUsedMs(usage.get(nodeKey(n)))
  return Number.isFinite(t) && now - t < days * DAY
}

/**
 * Who can start an episode. A note, reading highlight, or list item with a vector:
 * - recent: <= 7 days old and never used
 * - mid: 8–60 days old and not used in the last 30 days (closes the old dead zone)
 * - old: > 60 days old and not used in the last 60 days
 */
export function triggerPools(nodes: GraphNode[], usage: Usage, now: number): { recent: GraphNode[]; mid: GraphNode[]; old: GraphNode[] } {
  const recent: GraphNode[] = []
  const mid: GraphNode[] = []
  const old: GraphNode[] = []
  for (const n of nodes) {
    if (n.kind === 'project' || n.update || !n.vec || !n.at) continue
    const age = (now - Date.parse(n.at)) / DAY
    if (!Number.isFinite(age)) continue
    const u = usage.get(nodeKey(n))
    if (age <= RECENT_DAYS) {
      if (!u || u.uses === 0) recent.push(n)
    } else if (age <= OLD_DAYS) {
      if (!usedWithin(usage, n, MID_COOLDOWN_DAYS, now)) mid.push(n)
    } else if (!usedWithin(usage, n, OLD_DAYS, now)) {
      old.push(n)
    }
  }
  return { recent, mid, old }
}

/** Least used first, then longest unused, then a random pick among the rest. */
export function rankTriggers(pool: GraphNode[], usage: Usage, rand: () => number = Math.random): GraphNode[] {
  return pool
    .map(n => {
      const u = usage.get(nodeKey(n))
      return { n, uses: u?.uses ?? 0, last: Number.isFinite(lastUsedMs(u)) ? lastUsedMs(u) : -Infinity, r: rand() }
    })
    .sort((a, b) => a.uses - b.uses || a.last - b.last || a.r - b.r)
    .map(x => x.n)
}

export interface Link { node: GraphNode; sim: number }

/**
 * How interesting a link of this similarity is. The nearest things in a corpus
 * are usually more of the same (a dry run on the real notes linked three
 * progress notes on one novel: "how do you measure progress"). A link is worth
 * most in the band where it is plainly related but about something else, so
 * past this point nearer counts for less.
 */
export const SWEET_SIM = 0.72
export function interest(sim: number): number {
  return sim <= SWEET_SIM ? sim : SWEET_SIM - (sim - SWEET_SIM) * 0.6
}
/** A different kind of thing than the trigger (a list item, reading, or project beside a note). */
const KIND_BONUS = 0.04
/** How hard a second link is pushed away from the first. */
const SPREAD = 0.5
const SPREAD_FROM = 0.55

/**
 * What a trigger links to: up to two of the things in their world that are
 * related by meaning but not just more of the same, the second pushed away
 * from the first so the three things cover different ground.
 */
export function linksFor(trigger: GraphNode, nodes: GraphNode[], usage: Usage, now: number, wanted = LINKS_WANTED): Link[] {
  if (!trigger.vec) return []
  const pool: Link[] = []
  for (const n of nodes) {
    if (!n.vec || nodeKey(n) === nodeKey(trigger)) continue
    // A note, reading, or list item an episode used lately isn't pulled in again; a project can come up often.
    if (n.kind !== 'project' && usedWithin(usage, n, RELINK_DAYS, now)) continue
    const sim = cos(trigger.vec, n.vec)
    if (sim >= LINK_FLOOR && sim < LINK_CEIL) pool.push({ node: n, sim })
  }
  const out: Link[] = []
  while (out.length < wanted) {
    let best: Link | null = null
    let bestScore = -Infinity
    for (const c of pool) {
      const close = out.map(o => cos(o.node.vec!, c.node.vec!))
      // Not a restatement of a link already taken.
      if (close.some(x => x >= LINK_CEIL)) continue
      const spread = close.length ? SPREAD * Math.max(0, Math.max(...close) - SPREAD_FROM) : 0
      const score = interest(c.sim) + (c.node.kind !== trigger.kind ? KIND_BONUS : 0) - spread
      if (score > bestScore) { best = c; bestScore = score }
    }
    if (!best) break
    out.push(best)
    pool.splice(pool.indexOf(best), 1)
  }
  return out
}

export interface ThreadPick { pool: 'recent' | 'mid' | 'old'; trigger: GraphNode; links: Link[] }

/**
 * The trigger and what it links to. Rotates across recent (<=7d), mid (8–60d),
 * and old (>60d) pools so no creative momentum falls into a dead zone; whichever
 * pool is empty, or has nothing that links to anything, gives way to the next.
 */
export function pickThread(
  nodes: GraphNode[],
  usage: Usage,
  past: PastRecipe[],
  now: number = Date.now(),
  rand: () => number = Math.random,
  /** Triggers already tried and turned down (nodeKey), so the next pick differs. */
  exclude: Set<string> = new Set(),
): ThreadPick | null {
  const pools = triggerPools(nodes, usage, now)
  const lastPool = past.find(p => p.thread?.pool)?.thread?.pool
  const order: ('recent' | 'mid' | 'old')[] =
    lastPool === 'recent'
      ? ['mid', 'old', 'recent']
      : lastPool === 'mid'
        ? ['old', 'recent', 'mid']
        : ['recent', 'mid', 'old']
  for (const pool of order) {
    for (const trigger of rankTriggers(pools[pool], usage, rand).slice(0, 25)) {
      if (exclude.has(nodeKey(trigger))) continue
      const links = linksFor(trigger, nodes, usage, now)
      if (links.length) return { pool, trigger, links }
    }
  }
  // 0-project fallback: a brand-new user with a few notes and loves may not
  // have any pair clearing LINK_FLOOR yet. Pair the newest unused note with
  // their highest-rated/newest unused list item, or a second unused note.
  const hasMakingProject = nodes.some(n => n.kind === 'project' && n.making)
  if (!hasMakingProject) {
    const timeMs = (iso: string | null) => {
      const t = iso ? Date.parse(iso) : NaN
      return Number.isFinite(t) ? t : -Infinity
    }
    const isUnused = (n: GraphNode) => (usage.get(nodeKey(n))?.uses ?? 0) === 0
    const unusedNotes = nodes
      .filter(n => n.kind === 'memory' && !n.update && isUnused(n))
      .sort((a, b) => timeMs(b.at) - timeMs(a.at))
    const trigger = unusedNotes.find(n => !exclude.has(nodeKey(n)))
    if (trigger) {
      const unusedLists = nodes
        .filter(n => n.kind === 'list_item' && isUnused(n))
        .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || timeMs(b.at) - timeMs(a.at))
      const partner = unusedLists[0] ?? unusedNotes.find(n => n !== trigger) ?? null
      if (partner) {
        const age = trigger.at ? (now - Date.parse(trigger.at)) / DAY : 0
        const pool: 'recent' | 'mid' | 'old' =
          Number.isFinite(age) && age > OLD_DAYS ? 'old' : Number.isFinite(age) && age > RECENT_DAYS ? 'mid' : 'recent'
        const sim = trigger.vec && partner.vec ? cos(trigger.vec, partner.vec) : 0
        return { pool, trigger, links: [{ node: partner, sim }] }
      }
    }
  }
  return null
}

/** A node as the prompt sees it. */
export function toItem(n: GraphNode): ThreadItem {
  const t = n.at ? Date.parse(n.at) : NaN
  const month = Number.isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : ''
  return {
    kind: n.kind, id: n.id, title: n.title, said: n.said, month,
    ...(n.kind === 'project' && !n.making ? { parked: true } : {}),
  }
}

/** Minimum semantic closeness before a loose note's ending is anchored to a project.
 *  High bar (0.58): default episodes stay pure corpus-first thought-provoking topics
 *  unless the thread is genuinely, obviously about an active project. */
export const MIN_ANCHOR_SIM = 0.58

/**
 * The active making project closest to the thread, where the closing question
 * or takeaway lands. Never swaps to a runner-up just to avoid repeating the
 * last episode's anchor — variety belongs at the start (pickThread), never by
 * bait-and-switching the ending.
 */
export function nearestMaking(
  pick: ThreadPick,
  nodes: GraphNode[],
  _past: PastRecipe[],
): GraphNode | null {
  // Subject Fidelity: if the episode's own thread already starts on or directly
  // links an actively-made project, stay on that project at the close.
  const threadProjects = [pick.trigger, ...pick.links.map(l => l.node)]
    .filter(n => n.kind === 'project' && n.making)
  if (threadProjects.length > 0) return threadProjects[0]

  const vecs = [pick.trigger, ...pick.links.map(l => l.node)].map(n => n.vec).filter((v): v is number[] => !!v)
  if (!vecs.length) return null
  const centre = vecs[0].map((_, i) => vecs.reduce((s, v) => s + v[i], 0) / vecs.length)
  const ranked = nodes
    .filter(n => n.kind === 'project' && n.making && n.vec)
    .map(n => ({ n, sim: cos(centre, n.vec!) }))
    .sort((a, b) => b.sim - a.sim)
  if (!ranked.length || ranked[0].sim < MIN_ANCHOR_SIM) return null
  return ranked[0].n
}

/** What the checks treat as their own words: every quote the thread offers. Pure. */
export function threadCaptures(t: ThreadPlan): string[] {
  return [t.trigger, ...t.links].map(i => `${i.title}. ${i.said}`)
}

/** The thread as a recipe (venn-recipe.ts). `making` is where the takeaway lands. */
export function threadRecipe(
  pick: ThreadPick,
  outside: { question: string | null; claims: string[]; stances?: string[]; sources?: EpisodeSource[]; shared?: string | null; shape?: Shape; lead?: Lead },
  anchor: { id: string; title: string; lastSaid: string | null } | null,
  now: number = Date.now(),
): Recipe {
  return {
    anchor_id: anchor?.id ?? null,
    anchor_title: anchor?.title ?? null,
    problem: anchor?.lastSaid ?? null,
    far: null,
    field: null,
    format: 'thread',
    thread: {
      pool: pick.pool,
      trigger: toItem(pick.trigger),
      links: pick.links.map(l => toItem(l.node)),
      question: outside.question,
      outside: outside.claims,
      stances: outside.stances ?? [],
      ...(outside.sources?.length ? { sources: outside.sources } : {}),
      shared: outside.shared ?? null,
      shape: outside.shape,
      lead: outside.lead,
      at: new Date(now).toISOString(),
    },
  }
}

/** Usage rebuilt from stored recipes, for when the table isn't there yet. Pure. */
export function usageFromRecipes(past: PastRecipe[]): Usage {
  const usage: Usage = new Map()
  for (const p of past) {
    const t = p.thread
    if (!t) continue
    for (const ref of [t.trigger, ...(t.links ?? [])]) {
      if (!ref) continue
      const k = key(ref.kind, ref.id)
      const cur = usage.get(k) ?? { uses: 0, last_used_at: null }
      cur.uses++
      if (t.at && (!cur.last_used_at || t.at > cur.last_used_at)) cur.last_used_at = t.at
      usage.set(k, cur)
    }
  }
  return usage
}

/** The new counts after an episode used these. Pure. */
export function bumpedUsage(usage: Usage, used: { kind: string; id: string }[], at: string): { kind: string; id: string; uses: number; last_used_at: string }[] {
  return used.map(u => ({ kind: u.kind, id: u.id, uses: (usage.get(key(u.kind, u.id))?.uses ?? 0) + 1, last_used_at: at }))
}
