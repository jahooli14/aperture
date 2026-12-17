import { describe, it, expect } from 'vitest'
import {
  readStep,
  readSteps,
  threadPrompt,
  buildProjectSeedLine,
  mergeProjectNotesIntoContext,
  collisionPrompt,
  parseCollision,
  comesBack,
  numbered,
  turnGround,
  THREAD_MEMORY,
} from './mull-thread.js'
import { noteAnchorLine } from './thread-context.js'

describe('the thread', () => {
  it('carries every step and what they said back', () => {
    const p = threadPrompt(['zebras are like dazzle ships', 'horseflies cannot land on stripes'], 'so is it about flies, not lions?')
    expect(p).toMatch(/1\. zebras are like dazzle ships\n2\. horseflies/)
    expect(p).toMatch(/WHAT THEY SAID BACK[\s\S]*flies, not lions/)
  })
  it('reads a usable step and refuses an empty or rambling one', () => {
    const take = 'Horseflies crash into the stripes and cannot land.'
    expect(readStep({ take, outside: 'Horseflies find hosts by polarised light.' })).toEqual({ take, outside: 'Horseflies find hosts by polarised light.' })
    expect(readStep({ take: '' })).toBeNull()
    expect(readStep({ take: Array(30).fill('word').join(' ') })).toBeNull()
    expect(readStep(null)).toBeNull()
  })

  it('asks for three candidates and not to answer the last line', () => {
    const p = threadPrompt(['Readers miss word changes in a sentence'])
    expect(p).toContain('THREE different candidates')
    expect(p).toContain('Do NOT answer the question')
  })

  it('reads three candidates, or the old single step, and drops the unusable', () => {
    const ok = 'Horseflies crash into the stripes and cannot land.'
    expect(readSteps({ steps: [{ take: ok, outside: 'x' }, { take: '' }, { take: ok + ' Again here.', outside: 'y' }] })).toHaveLength(2)
    expect(readSteps({ take: ok, outside: 'x' })).toHaveLength(1)
    expect(readSteps(null)).toEqual([])
  })

  it('builds a project seed line preferring metadata.summary.text over description and appending focusNote', () => {
    expect(
      buildProjectSeedLine({
        title: 'Going Analogue',
        description: 'Fallback description',
        metadata: { summary: { text: 'Tactile music ritual without screens.' } },
        focusNote: 'vinyl sleeves',
      }),
    ).toBe('Going Analogue — Tactile music ritual without screens. — vinyl sleeves')

    expect(
      buildProjectSeedLine({
        title: 'Going Analogue',
        description: 'Fallback description',
        metadata: {},
      }),
    ).toBe('Going Analogue — Fallback description')

    expect(
      buildProjectSeedLine({
        title: 'Going Analogue',
        description: 'going analogue',
      }),
    ).toBe('Going Analogue')
  })

  it('merges up to 5 project notes into thread context and feeds them into threadPrompt', () => {
    const base = {
      portrait: '- Curious about tactile craft',
      corpusAnchors: '- [P1] "DJing": Mixing records on two turntables',
      tasteSignals: '- [L1] Boards of Canada (5★)',
    }
    const notes = Array.from({ length: 7 }, (_, i) => ({
      title: `Note ${i + 1}`,
      body: `Body ${i + 1}`,
    }))
    const merged = mergeProjectNotesIntoContext(base, 'Going Analogue', notes)
    expect(merged.corpusAnchors).toContain('[PN1] (Going Analogue) "Note 1": Body 1')
    expect(merged.corpusAnchors).toContain('[PN5] (Going Analogue) "Note 5": Body 5')
    expect(merged.corpusAnchors).not.toContain('[PN6]')
    expect(merged.corpusAnchors).toContain('[P1] "DJing"')

    const prompt = threadPrompt([buildProjectSeedLine({ title: 'Going Analogue' })], undefined, undefined, merged)
    expect(prompt).toContain('<corpus_anchors>')
    expect(prompt).toContain('Going Analogue')
    expect(prompt).toContain('[P1] "DJing"')
    expect(prompt).toContain('Boards of Canada (5★)')
  })

  it('comes back to their world every second line, unless they answered', () => {
    expect(comesBack(['take'])).toBe(false)
    expect(comesBack(['take', 'step 1'])).toBe(true)
    expect(comesBack(['take', 'step 1', 'step 2'])).toBe(false)
    expect(comesBack(['take', 'step 1', 'step 2', 'step 3'])).toBe(true)
    expect(comesBack(['take', 'step 1'], 'it is about flies')).toBe(false)
    expect(threadPrompt(['take', 'step 1'])).toContain('THIS LINE COMES BACK')
    expect(threadPrompt(['take'])).not.toContain('THIS LINE COMES BACK')
  })

  it('keeps the project beside the thread and says its title is a name, not the subject', () => {
    const p = threadPrompt(['dazzle ships', 'striped cows'], undefined, undefined, {
      project: 'Zebra Crossing — Stripes — an ongoing series of DJ mixes',
    })
    expect(p).toContain('<their_project>')
    expect(p).toContain('never follow the words of the title')
    // The project is not a line of the thread.
    expect(p).toMatch(/1\. dazzle ships\n2\. striped cows/)
  })
})

describe('borrow from another world', () => {
  it('builds a collisionPrompt with target project, other_worlds block, and plain-English rules', () => {
    const prompt = collisionPrompt(
      'Going Analogue',
      'Summary: Tactile music ritual without screens.',
      'Other projects:\n- [Project] Sourdough Club: 24-hour cold ferment changes the crumb.\n\nTop-rated tastes:\n- [Taste 5★] Oblique Strategies (Books)',
    )
    expect(prompt).toContain('<target_project>')
    expect(prompt).toContain('Title: Going Analogue')
    expect(prompt).toContain('Tactile music ritual without screens.')
    expect(prompt).toContain('<other_worlds>')
    expect(prompt).toContain('Sourdough Club')
    expect(prompt).toContain('Oblique Strategies')
    expect(prompt).toContain('ONE specific item from <other_worlds>')
    expect(prompt).toContain('borrowedFrom')
    expect(prompt).toContain('Plain English')
  })

  it('parses valid collision responses from objects and JSON strings', () => {
    const take = 'Sourdough only works because the 24-hour wait forces the flavour. Going Analogue could lock each track behind a one-day cool-down before you can play it again.'
    expect(parseCollision({ take, borrowedFrom: 'Sourdough Club' })).toEqual({
      take,
      borrowedFrom: 'Sourdough Club',
    })
    expect(
      parseCollision(JSON.stringify({ take, borrowed_from: '  Sourdough Club  ' })),
    ).toEqual({
      take,
      borrowedFrom: 'Sourdough Club',
    })
  })

  it('rejects empty, missing borrowedFrom, too-long, or voice-violating collisions', () => {
    expect(parseCollision(null)).toBeNull()
    expect(parseCollision({ take: '', borrowedFrom: 'Sourdough Club' })).toBeNull()
    expect(parseCollision({ take: 'A plain concrete bridge sentence here.', borrowedFrom: '' })).toBeNull()
    expect(parseCollision({ take: 'Too short.', borrowedFrom: 'Sourdough Club' })).toBeNull()
    expect(
      parseCollision({
        take: Array(45).fill('word').join(' '),
        borrowedFrom: 'Sourdough Club',
      }),
    ).toBeNull()
    expect(
      parseCollision({
        take: 'Leverage the synergy of Sourdough Club to unlock creative momentum in Going Analogue.',
        borrowedFrom: 'Sourdough Club',
      }),
    ).toBeNull()
  })

  it('pulls every step against where it started, and asks for a turn back to their thing', () => {
    const p = threadPrompt(['They said: "the dog in chapter two"', 'Argos waits twenty years.'], undefined, undefined, { project: 'Going Analogue — a novel' })
    expect(p).toContain('WHERE IT STARTED (line 1, and <their_project>)')
    expect(p).toContain('has wandered off: drop it')
    expect(p).toContain('THE TURN')
    expect(p).toMatch(/"turn":/)
  })

  it('keeps the turn a draft carries, and still reads one without it', () => {
    const take = 'Horseflies crash into the stripes and cannot land.'
    expect(readStep({ take, outside: 'x', turn: 'Your cover could do that.' })).toEqual({ take, outside: 'x', turn: 'Your cover could do that.' })
    expect(readStep({ take, outside: 'x' })).toEqual({ take, outside: 'x' })
  })

  it('never loses line 1 of a long thread', () => {
    const chain = Array.from({ length: 10 }, (_, i) => `step ${i + 1}`)
    const shown = numbered(chain)
    expect(shown.startsWith('1. step 1\n')).toBe(true)
    expect(shown).toContain('10. step 10')
    expect(shown).not.toContain('5. step 5')
    expect(shown.split('\n')).toHaveLength(THREAD_MEMORY + 1)
    expect(numbered(['a', 'b'])).toBe('1. a\n2. b')
  })

  it('stands the turn on line 1 and the project', () => {
    const g = turnGround(['line one', 'step two'], { project: 'Going Analogue', corpusAnchors: '- note' })
    expect(g.anchor).toContain('line one')
    expect(g.anchor).toContain('Going Analogue')
    expect(g.hasProject).toBe(true)
    expect(g.theirs).toContain('step two')
    expect(turnGround(['line one'], {}).hasProject).toBe(false)
  })

  it('anchors a note thread on their words', () => {
    expect(noteAnchorLine({ id: 'n', body: 'tidied', orig_transcript: 'the dog in chapter two' })).toBe('They said: "the dog in chapter two"')
  })
})
