/**
 * Unified Showrunner Plan Builder.
 *
 * Routes every episode mode (`venn`, `project`, `weekly`, `custom`) and length
 * (`quick`, `deep`) into one InsightPlan + Recipe so all episodes benefit from
 * multi-view Wikipedia-grounded research, LLM Judge verification, Talk Back
 * continuity, Show Memory, and the Radio Producer table-read punch-up.
 */

import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { parseModelJson } from './schemas.js'
import { PLAIN_ENGLISH_RULES } from './plain-english.js'
import { formatDossierForPrompt } from './studio-routes.js'
import type { CorpusBundle, VennMode } from './venn-corpus.js'
import type { VennLength } from './venn-prompt.js'
import type { MakingProject } from './venn-carry.js'
import type { EpisodeSource, Recipe, ThreadItem } from './venn-recipe.js'
import {
  linksFor,
  nearestMaking,
  threadRecipe,
  toItem,
  type GraphNode,
  type ThreadPick,
  type Usage,
} from './venn-graph.js'
import {
  endingFor,
  liveInsightDeps,
  pickConnectedThread,
  scrubSaid,
  stateBlock,
  type InsightDeps,
  type InsightPlan,
} from './venn-insight.js'
import { keepFor, pickLead, pickShape, settleShape } from './venn-shape.js'
import { findOutsideMaterial, type ResearchDeps } from './venn-research.js'

export interface EpisodePlanInput {
  mode: VennMode
  length: VennLength
  projectId: string | null
  projectIds: string[]
  customPrompt: string | null
  corpus: CorpusBundle
  nodes: GraphNode[]
  usage: Usage
  deadline: number
  trace: string[]
  now?: number
  lap?: (label: string) => void
}

export interface EpisodePlanResult {
  plan: InsightPlan
  recipe: Recipe
  pick: ThreadPick | null
  anchor: MakingProject | null
  sources: EpisodeSource[]
}

export interface EpisodePlanDeps {
  insight?: InsightDeps
  research?: ResearchDeps
  deriveQuestion?: (prompt: string, timeoutMs: number) => Promise<string>
}

const STOP_WORDS = new Set([
  'about', 'after', 'again', 'also', 'always', 'because', 'before', 'being', 'between',
  'could', 'doing', 'every', 'from', 'have', 'into', 'just', 'like', 'make', 'making',
  'more', 'most', 'much', 'note', 'only', 'other', 'over', 'really', 'some', 'something',
  'still', 'than', 'that', 'their', 'them', 'then', 'there', 'these', 'they', 'thing',
  'things', 'think', 'this', 'through', 'want', 'what', 'when', 'where', 'which', 'while',
  'with', 'would', 'your', 'mine',
])

function contentWords(text: string): string[] {
  return [...new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .split(' ')
      .filter(w => w.length >= 4 && !STOP_WORDS.has(w)),
  )]
}

function monthLabel(iso?: string | null): string {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : ''
}

function focusQuestionPrompt(items: ThreadItem[], extraContext: string | null): string {
  const lines = items.map(i => {
    const when = i.month ? ` (${i.month})` : ''
    if (i.kind === 'memory') return `- Note${when}: "${scrubSaid(i.said)}"`
    if (i.kind === 'reading') return `- Article rated good${when}: ${i.title}. ${scrubSaid(i.said)}`
    if (i.kind === 'list_item') return `- List item${when}: ${i.title}. ${scrubSaid(i.said)}`
    return `- Project: ${i.title}. ${scrubSaid(i.said)}`
  })
  return `Extract ONE sharp, plain-English creative craft question (a real choice or tension where two good makers would disagree) from the material below.

MATERIAL:
${lines.length ? lines.join('\n') : '(sparse — rely on the listener focus below)'}
${extraContext ? `\nLISTENER FOCUS / STUDIO CONTEXT:\n${extraContext.slice(0, 900)}\n` : ''}
RULES:
- "question": one plain sentence (12 to 180 chars) ending in "?", about a CHOICE or TENSION in making. Never about the person's feelings or why they procrastinate; never a how-to with one right answer.
- "shared": one plain sentence (under 180 chars) naming the thread connecting these items in their own nouns (or null if only one item).

${PLAIN_ENGLISH_RULES}

Reply with JSON only: {"question": "...", "shared": "..." }`
}

async function deriveFocusQuestion(
  items: ThreadItem[],
  extraContext: string | null,
  ask: (prompt: string, timeoutMs: number) => Promise<string>,
  fallbackQuestion: string,
): Promise<{ question: string; shared: string | null }> {
  try {
    const raw = await ask(focusQuestionPrompt(items, extraContext), 10_000)
    const parsed = parseModelJson(raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').trim()) as {
      question?: unknown
      shared?: unknown
    } | null
    const q = typeof parsed?.question === 'string' ? parsed.question.trim().replace(/\s+/g, ' ') : ''
    const s = typeof parsed?.shared === 'string' ? parsed.shared.trim().replace(/\s+/g, ' ') : ''
    if (q.length >= 12 && q.length <= 220) {
      return { question: q, shared: s ? s.slice(0, 260) : null }
    }
  } catch {
    // Fall back cleanly to deterministic question
  }
  return { question: fallbackQuestion, shared: null }
}

function lexicalMatches(prompt: string, nodes: GraphNode[], excludeIds: Set<string>, limit = 2): GraphNode[] {
  const words = contentWords(prompt)
  if (!words.length) return []
  return nodes
    .filter(n => !excludeIds.has(n.id))
    .map(n => {
      const hay = `${n.title} ${n.said}`.toLowerCase()
      let hits = 0
      for (const w of words) if (hay.includes(w)) hits++
      return { n, hits }
    })
    .filter(x => x.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, limit)
    .map(x => x.n)
}

function syntheticNode(item: ThreadItem): GraphNode {
  return {
    kind: item.kind,
    id: item.id,
    title: item.title,
    said: item.said,
    at: null,
    vec: null,
    making: item.kind === 'project' && !item.parked,
  }
}

function defaultAsk(prompt: string, timeoutMs: number): Promise<string> {
  return generateText(prompt, {
    model: MODELS.DEFAULT_CHAT,
    responseFormat: 'json',
    thinkingLevel: 'low',
    maxTokens: 400,
    timeoutMs,
  })
}

export async function buildEpisodePlan(
  input: EpisodePlanInput,
  deps: EpisodePlanDeps = {},
): Promise<EpisodePlanResult> {
  const {
    mode,
    length,
    projectId,
    projectIds,
    customPrompt,
    corpus,
    nodes,
    usage,
    deadline,
    trace,
    lap,
  } = input
  const now = input.now ?? Date.now()
  const insightDeps = deps.insight ?? liveInsightDeps
  const askQuestion = deps.deriveQuestion ?? defaultAsk

  let pick: ThreadPick | null = null
  let things: ThreadItem[] = []
  let anchor: MakingProject | null = null
  let question = ''
  let shared: string | null = null
  let dossierBlock: string | null = null
  let touchstones: string[] = []

  const isPureVenn = mode === 'venn' && !projectId && !customPrompt && projectIds.length === 0

  if (isPureVenn) {
    const found = await pickConnectedThread(nodes, usage, corpus.pastRecipes, trace, insightDeps)
    lap?.('connection')
    if (found) {
      pick = found.pick
      things = [toItem(pick.trigger), ...pick.links.map(l => toItem(l.node))]
      question = found.connection.question ?? ''
      shared = found.connection.shared
      trace.push(`thread: ${pick.pool} trigger "${pick.trigger.title.slice(0, 40)}" links ${pick.links.map(l => `${l.node.kind}:${l.node.title.slice(0, 30)} ${l.sim.toFixed(2)}`).join(', ')}`)
      const nearest = nearestMaking(pick, nodes, corpus.pastRecipes)
      anchor = nearest ? corpus.making.find(m => m.id === nearest.id) ?? null : null
    } else {
      trace.push('graph: no connected thread passed — building synthetic Venn brief')
      const primaryNote = corpus.recentNotes[0] ?? corpus.olderNotes[0]
      if (primaryNote) {
        things.push({
          kind: 'memory',
          id: 'synthetic-note-0',
          title: primaryNote.title,
          said: primaryNote.body,
          month: monthLabel(primaryNote.created_at),
        })
      }
      if (corpus.reading[0]) {
        things.push({
          kind: 'reading',
          id: 'synthetic-reading-0',
          title: corpus.reading[0].split(' — ')[0].slice(0, 80),
          said: corpus.reading[0],
          month: '',
        })
      } else if (corpus.taste[0]) {
        things.push({
          kind: 'list_item',
          id: 'synthetic-taste-0',
          title: corpus.taste[0].slice(0, 80),
          said: corpus.taste[0],
          month: '',
        })
      }
      anchor = corpus.making.find(m => m.id === corpus.liveId) ?? corpus.making[0] ?? null
      if (anchor && things.length < 3) {
        things.push({
          kind: 'project',
          id: anchor.id,
          title: anchor.title,
          said: anchor.lastSaid || anchor.description || anchor.title,
          month: '',
        })
      }
      const derived = await deriveFocusQuestion(
        things,
        anchor ? stateBlock(anchor) : null,
        askQuestion,
        anchor ? `What makes the next stretch of ${anchor.title} genuinely hold together?` : 'What makes a half-formed idea worth turning into something real?',
      )
      question = derived.question
      shared = derived.shared
    }
  } else if (mode === 'project' || (projectId && !customPrompt)) {
    const focusProj = corpus.focusProjects.find(p => p.id === projectId) ?? corpus.focusProjects[0] ?? null
    const makingMatch = (projectId ? corpus.making.find(m => m.id === projectId) : null) ?? corpus.making[0] ?? null
    anchor = makingMatch ?? (focusProj
      ? {
          id: focusProj.id,
          title: focusProj.title,
          description: focusProj.description,
          lastSaid: focusProj.lastCloseout,
          made: focusProj.pieces?.length ? `${focusProj.pieces.length} made` : null,
        }
      : null)

    const projNode = anchor ? nodes.find(n => n.kind === 'project' && n.id === anchor!.id) ?? null : null
    if (projNode) {
      const linked = linksFor(projNode, nodes, usage, now, 2)
      things = [toItem(projNode), ...linked.map(l => toItem(l.node))]
    } else if (anchor) {
      things = [{
        kind: 'project',
        id: anchor.id,
        title: anchor.title,
        said: anchor.lastSaid || anchor.description || anchor.title,
        month: '',
      }]
      if (corpus.recentNotes[0]) {
        things.push({
          kind: 'memory',
          id: 'recent-note-0',
          title: corpus.recentNotes[0].title,
          said: corpus.recentNotes[0].body,
          month: monthLabel(corpus.recentNotes[0].created_at),
        })
      }
    }

    const formattedDossier = focusProj?.dossier ? formatDossierForPrompt(focusProj.dossier) : ''
    const piecesBlock = focusProj?.pieces?.length ? `Recent pieces made:\n${focusProj.pieces.join('\n')}` : ''
    dossierBlock = [formattedDossier, piecesBlock].filter(Boolean).join('\n\n') || null
    touchstones = focusProj?.dossier?.taste_anchors?.filter(Boolean).slice(0, 3) ?? []

    const context = [stateBlock(anchor), dossierBlock].filter(Boolean).join('\n\n') || null
    const derived = await deriveFocusQuestion(
      things,
      context,
      askQuestion,
      anchor ? `What is the real craft choice inside ${anchor.title} right now?` : 'What craft constraint would sharpen this work right now?',
    )
    lap?.('connection')
    question = derived.question
    shared = derived.shared
  } else if (mode === 'weekly') {
    for (const [i, n] of corpus.recentNotes.slice(0, 2).entries()) {
      things.push({
        kind: 'memory',
        id: `weekly-recent-${i}`,
        title: n.title,
        said: n.body,
        month: monthLabel(n.created_at),
      })
    }
    if (corpus.olderNotes[0]) {
      things.push({
        kind: 'memory',
        id: 'weekly-older-0',
        title: corpus.olderNotes[0].title,
        said: corpus.olderNotes[0].body,
        month: monthLabel(corpus.olderNotes[0].created_at),
      })
    } else if (corpus.making[0]) {
      things.push({
        kind: 'project',
        id: corpus.making[0].id,
        title: corpus.making[0].title,
        said: corpus.making[0].lastSaid || corpus.making[0].description || corpus.making[0].title,
        month: '',
      })
    }
    const recentNodes = nodes.filter(n => n.kind === 'memory' && !n.update).slice(0, 2)
    if (recentNodes.length >= 1) {
      const nearest = nearestMaking(
        { pool: 'recent', trigger: recentNodes[0], links: recentNodes.slice(1).map(n => ({ node: n, sim: 0.65 })) },
        nodes,
        corpus.pastRecipes,
      )
      anchor = nearest ? corpus.making.find(m => m.id === nearest.id) ?? null : null
    }
    const derived = await deriveFocusQuestion(
      things,
      anchor ? stateBlock(anchor) : null,
      askQuestion,
      'What tension has been quietly recurring across what you made and noticed this week?',
    )
    lap?.('connection')
    question = derived.question
    shared = derived.shared
  } else {
    // mode === 'custom' (explicit prompt, note topic, or selected project_ids)
    const selectedIds = new Set<string>([...(projectId ? [projectId] : []), ...projectIds])
    const selectedProjects = corpus.focusProjects.filter(p => selectedIds.has(p.id))
    for (const p of selectedProjects.slice(0, 2)) {
      things.push({
        kind: 'project',
        id: p.id,
        title: p.title,
        said: p.lastCloseout || p.description || p.title,
        month: '',
      })
    }
    if (selectedProjects[0]) {
      anchor = corpus.making.find(m => m.id === selectedProjects[0].id) ?? {
        id: selectedProjects[0].id,
        title: selectedProjects[0].title,
        description: selectedProjects[0].description,
        lastSaid: selectedProjects[0].lastCloseout,
        made: selectedProjects[0].pieces?.length ? `${selectedProjects[0].pieces.length} made` : null,
      }
      const dossierText = formatDossierForPrompt(selectedProjects[0].dossier ?? null)
      const piecesBlock = selectedProjects[0].pieces?.length
        ? `RECENT PIECES MADE:\n${selectedProjects[0].pieces.map(x => `- ${x}`).join('\n')}`
        : ''
      dossierBlock = [dossierText, piecesBlock].filter(Boolean).join('\n\n') || null
      touchstones = selectedProjects[0].dossier?.taste_anchors?.slice(0, 3) ?? []
    }

    if (customPrompt) {
      const matched = lexicalMatches(customPrompt, nodes, selectedIds, Math.max(1, 3 - things.length))
      for (const m of matched) {
        if (things.length < 3) things.push(toItem(m))
      }
      if (!anchor && matched.length > 0) {
        const nearest = nearestMaking(
          { pool: 'recent', trigger: matched[0], links: matched.slice(1).map(n => ({ node: n, sim: 0.65 })) },
          nodes,
          corpus.pastRecipes,
        )
        anchor = nearest ? corpus.making.find(m => m.id === nearest.id) ?? null : null
      }
    }
    if (!things.length && !customPrompt && corpus.recentNotes[0]) {
      things.push({
        kind: 'memory',
        id: 'custom-fallback-0',
        title: corpus.recentNotes[0].title,
        said: corpus.recentNotes[0].body,
        month: monthLabel(corpus.recentNotes[0].created_at),
      })
    }

    const derived = await deriveFocusQuestion(
      things,
      customPrompt ?? (anchor ? stateBlock(anchor) : null),
      askQuestion,
      customPrompt ? `What is the sharpest creative choice inside "${customPrompt.slice(0, 120)}"?` : 'What happens when these two threads collide?',
    )
    lap?.('connection')
    question = derived.question
    shared = derived.shared
  }

  // Shape rotation + outside Wikipedia-grounded research for ALL modes & lengths
  const pastShapes = corpus.pastRecipes.map(r => ({ shape: r.thread?.shape ?? null, lead: r.thread?.lead ?? null }))
  const planned = pickShape(pastShapes, 3)
  const keepCount = length === 'deep' ? 3 : keepFor(planned)
  const researchItems: ThreadItem[] = things.length
    ? things
    : [{ kind: 'memory', id: 'prompt-only', title: 'Topic', said: customPrompt || question, month: '' }]

  const outside = await findOutsideMaterial(
    researchItems,
    corpus.pastEpisodes.map(e => e.outside_lens).filter((l): l is string => !!l),
    deadline,
    trace,
    deps.research,
    question,
    keepCount,
    touchstones,
  )
  lap?.('research')

  const finalQuestion = question || outside.question || 'What creative choice actually makes this hold together?'
  const settled = settleShape(planned, outside.claims.length, pastShapes)
  const shape = length === 'deep' && settled === 'one_case' && outside.claims.length >= 2 ? 'versus' : settled
  const lead = pickLead(pastShapes)
  trace.push(`shape: ${shape} (planned ${planned}, ${outside.claims.length} views, ${outside.sources.length} wiki), ${lead} tells it`)

  const triggerNode = pick?.trigger ?? syntheticNode(researchItems[0])
  const linkNodes = pick?.links ?? researchItems.slice(1).map(i => ({ node: syntheticNode(i), sim: 0.65 }))
  const recipe = threadRecipe(
    { pool: pick?.pool ?? 'recent', trigger: triggerNode, links: linkNodes },
    {
      question: finalQuestion,
      claims: outside.claims,
      stances: outside.stances,
      sources: outside.sources,
      shared,
      shape,
      lead,
    },
    anchor,
    now,
  )

  const state = stateBlock(anchor)
  // Always pass project state when anchored so hosts never fly blind; ending still respects question/step cadence.
  const ending = endingFor(corpus.pastEpisodes.map(e => e.carry), !!state && !!anchor?.lastSaid)

  const plan: InsightPlan = {
    things: researchItems,
    question: finalQuestion,
    shared,
    outside: outside.claims.map((claim, i) => ({ claim, stance: outside.stances[i] ?? '' })),
    state,
    anchorTitle: anchor?.title ?? null,
    ending,
    shape,
    lead,
    past: corpus.pastEpisodes.map(e => ({ title: e.title, summary: e.summary })),
    talkBack: corpus.pendingTalkBack ?? null,
    length,
    mode,
    customPrompt,
    dossierBlock,
    showMemory: corpus.showMemory ?? [],
    lastTry: corpus.lastTry ?? null,
    sources: outside.sources,
  }

  return { plan, recipe, pick, anchor, sources: outside.sources }
}
