import { describe, it, expect } from 'vitest'
import { readRepair } from './fact-repair.js'
import type { Grounded } from './mull.js'

const g = {
  question: 'In Green Bank, Wi-Fi is banned by federal law. The town in the book could have a reason like that.',
  outside: 'Wi-Fi is banned by federal law in Green Bank, West Virginia.',
  evidence: [], noticing: '', stake: '', project: null,
  rows: [{ kind: 'project', id: 'p1', captureId: 'p1', ref: 'P1', projectId: null, title: 'Going Analogue', text: 'A man moves to a town that lives on an analogue basis', meta: '' }],
} as unknown as Grounded

describe('readRepair', () => {
  it('takes a rewrite whose world claims are all in its corrected fact', () => {
    const r = readRepair({ take: 'In Green Bank, West Virginia, state law limits Wi-Fi to protect a radio telescope. A whole town that lives on an analogue basis is real.', outside: 'Green Bank, West Virginia limits Wi-Fi under state law to protect a radio telescope.' }, g)
    expect(r?.take).toMatch(/state law/)
  })
  it('refuses a rewrite that names something neither their notes nor the fact hold', () => {
    expect(readRepair({ take: 'In Green Bank, Mayor Smith bans Wi-Fi.', outside: 'Green Bank limits Wi-Fi.' }, g)).toBeNull()
  })
  it('refuses "nothing left", and anything malformed', () => {
    expect(readRepair({ take: null }, g)).toBeNull()
    expect(readRepair(null, g)).toBeNull()
  })
})
