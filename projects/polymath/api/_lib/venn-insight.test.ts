import { describe, it, expect } from 'vitest'
import {
  hasSubstance, buildInsightPrompt, checkConnection, connectionPrompt, cutAtWord, endingFor, insightSize,
  parseConnection, pickConnectedThread, scrubSaid, stateBlock, type InsightPlan,
} from './venn-insight.js'
import type { GraphNode } from './venn-graph.js'
import type { ThreadItem } from './venn-recipe.js'

const items: ThreadItem[] = [
  { kind: 'memory', id: 'a', title: 'A', said: 'Yeah, so the dog needs to, like, show up earlier I guess.', month: 'March 2026' },
  { kind: 'list_item', id: 'b', title: 'Rebecca', said: 'A novel.', month: 'May 2026' },
]

describe('scrubSaid', () => {
  it('takes the speech out of a note and keeps the sense', () => {
    const out = scrubSaid('Yeah, so the dog needs to, like, show up earlier, you know, I guess. Um, and the ending.')
    expect(out).not.toMatch(/\b(yeah|like|you know|i guess|um)\b/i)
    expect(out).toMatch(/dog needs to/)
    expect(out).toMatch(/ending/)
  })
})

describe('the connection check', () => {
  it('says yes only with a real question', () => {
    expect(parseConnection('{"connects": true, "question": "How early should a payoff first appear?", "shared": "Both are about a dog."}').connects).toBe(true)
    expect(parseConnection('{"connects": true, "question": "", "shared": "x"}').connects).toBe(false)
    expect(parseConnection('{"connects": false, "question": "How early should a payoff first appear?"}').connects).toBe(false)
    expect(parseConnection('nonsense').connects).toBe(false)
  })
  it('treats a failed call as no, never as an error', async () => {
    const c = await checkConnection(items, { ask: async () => { throw new Error('down') } })
    expect(c.connects).toBe(false)
  })
  it('shows their things without their speech and says no is a good answer', () => {
    const p = connectionPrompt(items)
    expect(p).not.toMatch(/\byeah\b/i)
    expect(p).toMatch(/saying no is a good answer/)
    expect(p).toMatch(/someone else's book/)
  })
})

describe('pickConnectedThread', () => {
  const vec = (x: number, y: number) => [x, y, 0.1]
  const day = 86_400_000
  const node = (id: string, kind: GraphNode['kind'], v: number[], ageDays: number): GraphNode => ({
    kind, id, title: id, said: `I keep thinking about ${id} and how the whole piece should be shaped before any of the detail goes in, and whether the early parts will survive that shaping at all.`, at: new Date(Date.now() - ageDays * day).toISOString(), vec: v,
  })
  // Two recent notes, each close to a project: the first trigger is turned down, the second connects.
  const nodes = [
    node('n1', 'memory', vec(1, 0.1), 2), node('n2', 'memory', vec(0.1, 1), 3),
    node('p1', 'list_item', vec(0.97, 0.3), 100), node('p2', 'list_item', vec(0.3, 0.97), 100),
  ]
  it('sets aside a note that does not connect and tries the next', async () => {
    let calls = 0
    const trace: string[] = []
    const out = await pickConnectedThread(nodes, new Map(), [], trace, {
      ask: async () => (++calls === 1
        ? '{"connects": false}'
        : '{"connects": true, "question": "How early should a payoff first appear?", "shared": "both"}'),
    })
    // Both candidate triggers are looked at together; the first to connect wins.
    expect(calls).toBe(2)
    expect(out?.connection.connects).toBe(true)
    expect(trace.some(t => /connection no/.test(t))).toBe(true)
    expect(trace.some(t => /connection yes/.test(t))).toBe(true)
  })
  it('gives up after its tries instead of forcing a link', async () => {
    const out = await pickConnectedThread(nodes, new Map(), [], [], { ask: async () => '{"connects": false}' })
    expect(out).toBeNull()
  })
})

describe('the ending', () => {
  it('is a question unless the project has a state and none of the last three was a step', () => {
    expect(endingFor(['Do a thing.', 'Do another.', 'Do more.'], true)).toBe('question')
    expect(endingFor(['Is it a clue?', 'Do another.', 'Is it a weight?'], true)).toBe('question')
    expect(endingFor(['Is it a clue?', 'Is it a weight?', 'What stays?'], true)).toBe('step')
    expect(endingFor(['Is it a clue?', 'Is it a weight?', 'What stays?'], false)).toBe('question')
    expect(endingFor([], true)).toBe('question')
  })
})

describe('stateBlock', () => {
  it('is null with nothing true to say, and carries their last words when there are some', () => {
    expect(stateBlock(null)).toBeNull()
    expect(stateBlock({ id: '1', title: 'Novel', description: '', lastSaid: null, made: null })).toBeNull()
    const b = stateBlock({ id: '1', title: 'Novel', description: 'A man leaves the internet.', lastSaid: 'Chapter 1 done. Chapter 2 next.', made: null })!
    expect(b).toMatch(/Chapter 2 next/)
    expect(b).toMatch(/A man leaves the internet/)
  })
})

describe('buildInsightPrompt', () => {
  const plan = (over: Partial<InsightPlan> = {}): InsightPlan => ({
    things: items, question: 'How early should a payoff first appear?', shared: 'Both are about a dog.',
    outside: [
      { stance: 'plant it early', claim: 'In 1890 a novelist planted a gun in act one.' },
      { stance: 'leave it late', claim: 'In 1960 another novelist introduced the key in the last chapter.' },
    ],
    state: '- The project: Novel\n- Their last words on it: "Chapter 1 done."', anchorTitle: 'Novel', ending: 'question', shape: 'versus', lead: 'A', past: [], ...over,
  })
  it('asks for contrast, bans their own comparisons and quoting, and ends on a question', () => {
    const p = buildInsightPrompt(plan())
    expect(p).toMatch(/answer the question differently/)
    expect(p).toMatch(/No comparisons of your own/)
    expect(p).toMatch(/Never read it out: no quotation marks/)
    expect(p).toMatch(/one question for them to take away/)
    expect(p).not.toMatch(/\bYeah, so\b/)
  })
  it('allows a step only from the project state', () => {
    const p = buildInsightPrompt(plan({ ending: 'step' }))
    expect(p).toMatch(/ONLY what PROJECT STATE says/)
    expect(p).toMatch(/carry_project" to "Novel"/)
  })
  it('with no outside case says nothing about the world', () => {
    expect(buildInsightPrompt(plan({ outside: [] }))).toMatch(/OUTSIDE VIEWS: none this time/)
  })
  it('says nothing about progress when there is no state', () => {
    expect(buildInsightPrompt(plan({ state: null }))).toMatch(/PROJECT STATE: none\. Say nothing about how far along/)
  })
  it('sizes the episode to its material, shorter with less', () => {
    expect(insightSize(2).words).toBeGreaterThan(insightSize(1).words)
    expect(insightSize(1).words).toBeGreaterThan(insightSize(0).words)
  })
  it('weaves in an unanswered Talk Back reply when present', () => {
    const p = buildInsightPrompt(plan({
      talkBack: {
        episodeTitle: 'Why rough edges stay',
        carry: 'What would smoothing it out cost the border?',
        said: 'Yeah, I think the rough border is the whole point, like it proves a hand made it.',
      },
    }))
    expect(p).toMatch(/CONTINUITY FROM LAST TIME/)
    expect(p).toMatch(/Why rough edges stay/)
    expect(p).toMatch(/rough border is the whole point/)
    expect(p).not.toMatch(/Yeah, I think/)
  })
})

describe('cutAtWord', () => {
  it('never cuts mid-word', () => {
    const t = 'In 1912 a tailor in Vienna jumped from the Eiffel Tower wearing a coat he had made and it failed to open as a parachute at the time'
    const out = cutAtWord(t, 60)
    expect(out.endsWith('…')).toBe(true)
    expect(t.startsWith(out.slice(0, -1))).toBe(true)
    expect(out.slice(0, -1).split(' ').pop()).toMatch(/^[a-z]+$/i)
    expect(cutAtWord('Short one.', 60)).toBe('Short one.')
  })
})

describe('hasSubstance', () => {
  const n = (kind: GraphNode['kind'], said: string): GraphNode => ({ kind, id: said.slice(0, 5), title: 't', said, at: null, vec: null })
  const long = 'I keep thinking the dog needs to show up much earlier in the book so the reader can find it again later on.'
  it('needs real words in the trigger and the notes around it', () => {
    expect(hasSubstance({ pool: 'recent', trigger: n('memory', 'The thing simply is.'), links: [{ node: n('memory', long), sim: 0.7 }] })).toBe(false)
    expect(hasSubstance({ pool: 'recent', trigger: n('memory', long), links: [{ node: n('list_item', 'Added to a list.'), sim: 0.7 }] })).toBe(false)
    expect(hasSubstance({ pool: 'recent', trigger: n('memory', long), links: [{ node: n('memory', long), sim: 0.7 }] })).toBe(true)
  })
})
