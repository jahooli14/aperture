/**
 * The ledger: what a project's pieces show they can do (Dec 2026).
 *
 * Owner, 13 Dec 2026: "it should instill pride, not hubris, just pure
 * justified pride… after hubris follows nemesis… a kind of cool, calm,
 * this is what I've done, but it's not showing off." So this reads like a
 * workshop ledger, not a trophy shelf:
 *
 *   can     -- up to three things the pieces show they can do, each a plain
 *              verb phrase tied to the pieces that prove it ("Holds a long
 *              blend across two tracks · No 5, No 7"). No adjectives about
 *              them, no praise, no "you are". A skill with no piece behind it
 *              is never shown: pride is only what the work proves.
 *   still   -- what they said they are still working on, quoted verbatim
 *              from their own notes. The counterweight, in their words.
 *   size_up -- one next size up, built from the pieces ("Mixes 5 to 7 all
 *              open slow: that's one side of an EP"). One step bigger, never
 *              ten. Offered once; "No thanks" is kept for good.
 *
 * Works on a thin corpus by saying nothing: under two pieces with words,
 * there's no ledger at all. Pure except `writeLedger`.
 */

import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { PLAIN_ENGLISH_RULES } from './plain-english.js'
import { hasOnlyKnownSpecifics } from './session-grounding.js'
import { comesFromSaid } from './move-from-said.js'

export interface LedgerPiece { n: number; line: string }
export interface LedgerInput {
  title: string
  description: string | null
  pieces: LedgerPiece[]
  /** Their own notes on the project, newest first. */
  notes: string[]
}

export interface CanLine { text: string; pieces: number[] }
export interface StudioArcSummary {
  started: string
  shifted: string
  emerging: string
}
export interface Ledger {
  can: CanLine[]
  still: string | null
  size_up: string | null
  /** A short name for the size up, if they make it a project. */
  size_up_title: string | null
  /** Chronological 3-beat trajectory across pieces: started -> shifted -> emerging. */
  arc?: StudioArcSummary | null
}

export const MIN_WORDED_PIECES = 2
export const MAX_CAN = 3
export const MAX_CAN_WORDS = 12

export function buildLedgerPrompt(input: LedgerInput): string {
  const pieces = input.pieces.map(p => `[No ${p.n}] ${p.line}`).join('\n')
  const notes = input.notes.slice(0, 8).map((n, i) => `[note ${i + 1}] ${n}`).join('\n')
  return `Here is what someone has made for "${input.title}"${input.description ? ` (${input.description})` : ''}, and what they said about it.

THE PIECES (in chronological order)
${pieces}
${notes ? `\nTHEIR NOTES\n${notes}\n` : ''}
Write a quiet ledger. Not praise. The voice of a good teacher writing in a workshop log: calm, exact, proud only of what the work proves.

1. "can": up to ${MAX_CAN} things these pieces show they can do. Each is a short verb phrase under ${MAX_CAN_WORDS} words, about the craft, citing the piece numbers that prove it. Only what the pieces' own words show, and something the title alone doesn't already say ("Records a DJ mix" under a mix is just its name). It must be a skill they could use again on something else, not a description of what is in the pieces ("Keeps the route the same in both drafts" describes; "Holds one route steady across two drafts" is a skill). No speed or time claims. Fewer is better than a weak one; none is fine.
2. "still": one thing they said they are still working on or not happy with, copied word for word from their notes. Empty if they never said one. Never write one for them.
3. "size_up": one bigger finished thing they could make next, built from pieces they already have: a set, a series, a longer one, a collection, one for someone. Not a technique to practise. One step bigger, not ten. Stay inside this project: never pair it with other work. Under 25 words. Empty if nothing real fits. "size_up_title": a plain name for it, under 6 words.
4. "arc": trace the real development across the numbered pieces from earliest to latest in 3 crisp sentences (each under 18 words, grounded only in what the pieces/notes actually say — no flattery):
   - "started": what the earliest piece(s) were exploring or doing.
   - "shifted": what changed, tightened, or evolved in later pieces.
   - "emerging": what thread or direction is visibly emerging now.
   Leave "arc" null if there isn't enough substance in the pieces to see a real shift yet.

Never: adjectives about the person (talented, gifted, brilliant), praise (amazing, impressive, great work), "you are", comparisons with anyone, "mastered", "expert".

GOOD (pottery): can { "text": "Throws cylinders taller than 20cm", "pieces": [4, 6] }. still "the handles keep cracking at the join". size_up "Pots 4 to 6 share a glaze: a set of three for one table." size_up_title "A set of three"
BAD: "Shows real talent for form and a growing mastery of the wheel."
BAD: "You are a natural potter."
BAD size_up: "Practise pulling handles more slowly." (a technique, not a bigger thing)

${PLAIN_ENGLISH_RULES}

Respond with JSON only:
{ "can": [{ "text": "", "pieces": [1] }], "still": "", "size_up": "", "size_up_title": "", "arc": { "started": "", "shifted": "", "emerging": "" } }`
}

const BOAST = /\b(talent\w*|gift\w*|brilliant\w*|amazing|impressive|incredible|stunning|beautiful|great work|natural|master\w*|expert\w*|genius|world[- ]class|best|perfect\w*|you are|you're)\b/i

const SPEED = /\b(in (a|an|one|two|three|\d+) (day|week|month|hour|night|evening|sitting)s?|quickly|fast|rapid\w*|prolific\w*)\b/i

const squash = (t: string) => t.replace(/[“”"‘’']/g, '').replace(/\s+/g, ' ').trim().toLowerCase()

export function readLedger(raw: unknown, input: LedgerInput): Ledger | null {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const known = new Set(input.pieces.map(p => p.n))
  const haystack = [input.title, input.description, ...input.pieces.map(p => p.line), ...input.notes]
    .filter(Boolean).join(' ').toLowerCase()

  const can: CanLine[] = []
  for (const c of Array.isArray(obj.can) ? obj.can : []) {
    const r = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>
    const text = typeof r.text === 'string' ? r.text.replace(/\s+/g, ' ').trim().replace(/[.]+$/, '') : ''
    const pieces = (Array.isArray(r.pieces) ? r.pieces : []).map(Number).filter(n => known.has(n))
    if (!text || pieces.length === 0) continue
    if (text.split(' ').length > MAX_CAN_WORDS || BOAST.test(text)) continue
    if (!hasOnlyKnownSpecifics(text, haystack) || SPEED.test(text)) continue
    // Backed by the pieces it cites: it shares a real word with what was
    // said about them. A sceptic reads one unbacked line and stops trusting
    // the rest (gate, 13 Dec 2026: "Drafts a chapter in a week").
    const cited = input.pieces.filter(p => pieces.includes(p.n)).map(p => p.line).join(' ')
    if (!comesFromSaid(text, cited)) continue
    can.push({ text, pieces: [...new Set(pieces)].sort((a, b) => a - b) })
    if (can.length >= MAX_CAN) break
  }

  // Their words or nothing: the quote must be in one of their notes.
  const stillRaw = typeof obj.still === 'string' ? obj.still.replace(/\s+/g, ' ').trim().replace(/^["“]|["”]$/g, '') : ''
  const still = stillRaw.length >= 6 && input.notes.some(n => squash(n).includes(squash(stillRaw))) ? stillRaw : null

  const sizeRaw = typeof obj.size_up === 'string' ? obj.size_up.replace(/\s+/g, ' ').trim() : ''
  // Built from the pieces: it shares a real word with what they said about
  // them (dates and numbers aside). Live, with nothing to go on, it wrote
  // "a small series of canvases built around single, forbidden visual rules".
  const piecesSaid = input.pieces.map(p => p.line.replace(/^\d{4}-\d{2}-\d{2}:\s*/, '')).join(' ').replace(/\d+/g, ' ')
  const size_up = sizeRaw && sizeRaw.split(' ').length <= 25 && !BOAST.test(sizeRaw) && hasOnlyKnownSpecifics(sizeRaw, haystack)
    && comesFromSaid(sizeRaw.replace(/\d+/g, ' '), piecesSaid)
    ? sizeRaw : null

  const titleRaw = typeof obj.size_up_title === 'string' ? obj.size_up_title.replace(/\s+/g, ' ').trim().replace(/[.]+$/, '') : ''
  const size_up_title = size_up && titleRaw && titleRaw.split(' ').length <= 6 && !BOAST.test(titleRaw) ? titleRaw : null

  let arc: StudioArcSummary | null = null
  const rawArc = obj.arc && typeof obj.arc === 'object' ? (obj.arc as Record<string, unknown>) : null
  if (rawArc) {
    const cleanBeat = (v: unknown) => {
      const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''
      if (!t || t.split(' ').length > 24 || BOAST.test(t)) return ''
      return t
    }
    const started = cleanBeat(rawArc.started)
    const shifted = cleanBeat(rawArc.shifted)
    const emerging = cleanBeat(rawArc.emerging)
    if (started && shifted && emerging) {
      arc = { started, shifted, emerging }
    }
  }

  if (!can.length && !still && !size_up && !arc) return null
  return { can, still, size_up, size_up_title, ...(arc ? { arc } : {}) }
}

/** A cheap fingerprint of what the ledger was read from. */
export function ledgerHash(input: LedgerInput): string {
  const s = JSON.stringify([input.title, input.pieces, input.notes.slice(0, 8)])
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return String(h)
}

export async function writeLedger(input: LedgerInput): Promise<Ledger | null> {
  if (input.pieces.length < MIN_WORDED_PIECES) return null
  try {
    const response = await generateText(buildLedgerPrompt(input), {
      model: MODELS.DEFAULT_CHAT,
      responseFormat: 'json',
      temperature: 0.3,
      maxTokens: 700,
      thinkingLevel: 'low',
    })
    return readLedger(JSON.parse(response), input)
  } catch (e) {
    console.warn(`[ledger] "${input.title}" failed:`, e instanceof Error ? e.message : e)
    return null
  }
}
