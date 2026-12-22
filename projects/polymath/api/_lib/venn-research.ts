/**
 * The outside material for an episode: real cases found on the web for the
 * question their things share, each checked by a second, independent search
 * before the draft sees it.
 *
 * Why: an episode that has to be four minutes long can't be built from one
 * checked sentence, and a draft left to fill the gap invents (a postman, "an
 * hour of sound over four bars"). So the web is asked for three short real
 * cases up front, each 2-3 plain sentences; only ones that pass a web check
 * ship, up to two. A grounded call "verifying" its own find was wrong 2 times
 * in 11 (thread-check.ts), hence the second call.
 */

import { GoogleGenAI } from '@google/genai'
import { parseModelJson } from './schemas.js'
import { MODELS } from './models.js'
import { checkFactSafely, checkFactsBatchSafely, type FactCheck } from './fact-check.js'
import { PLAIN_ENGLISH_RULES } from './plain-english.js'
import type { ThreadItem } from './venn-recipe.js'

export interface OutsideFind { field: string; claim: string; stance: string }

const ASK_MS = 25_000
const CHECK_MS = 20_000
const KEEP = 2
/** Most a shape ever keeps (the 'fan' shape shows three ways). */
export const MOST_VIEWS = 3

/** A thing as the researcher reads it. Pure. */
export function itemLine(i: ThreadItem): string {
  const when = i.month ? ` (${i.month})` : ''
  if (i.kind === 'memory') return `- A note${when}: "${i.said}"`
  if (i.kind === 'list_item') return `- On their lists${when}: ${i.title}. ${i.said}`
  return `- A project of theirs: ${i.title}. ${i.said}`
}

export function researchPrompt(items: ThreadItem[], pastLenses: string[], retry = false, question: string | null = null, have: string[] = [], three = false): string {
  return `Here are two or three things one person made, saved or said, from different times:
${items.map(itemLine).join('\n')}

${question
    ? `STEP 1. The question these raise, already agreed: "${question}"`
    : `STEP 1. In one plain sentence, say the question about making things that these share. Not about the person: a question anyone who makes things has met. Do not read their feelings or reasons into it.`}

STEP 2. Search the web and find THREE real cases of people who have faced exactly that question, and handled it DIFFERENTLY from each other. The point is genuine surprise and contrast: someone who would tell the person to keep going the way their words lean, and someone who did the opposite and had good reason. Each is a specific person, place, year or event that a reference page describes.
- BAN SAME-CRAFT & POP-PODCAST TEXTBOOK CASES. Never pick an example from the listener's own craft that any practitioner already knows (for writers: no Carver/Lish, no Hemingway, no Chekhov; for woodworkers: no Nakashima butterfly keys; for musicians/producers: no Beatles / Tomorrow Never Knows, no Miles Davis, no Brian Eno, no John Cage, no Walter Murch) AND never pick exhausted pop-engineering or film-school clichés (no Citicorp Center, no Tacoma Narrows Bridge, no SR-71 Blackbird, no Lawrence of Arabia match cut).
- STRICT CROSS-POLLINATION: pick cases from DIFFERENT crafts or disciplines than the listener's own (civil engineering, aviation, surgery, watchmaking, film editing, boatbuilding, printmaking, acoustics, architecture, cooking, urban planning, clockmaking) where a real practitioner faced the EXACT same structural decision — not a loose analogy, the same actual problem in another world.
- No forum posts, hobbyist how-tos, usernames, videos, or shop listings. Use cases documented in a book, interview, biography, studio record, or reference page. The cases must genuinely differ in what the person DID, not just how they talked about it.
- List the side that fits their words first, the side that pulls against it second, ${three ? 'and a third that answers it a genuinely different way from both (not a middle path between them).' : 'a third only if it adds a genuinely different answer.'}
- Each case is 2 to 3 crisp, verifiable sentences, 40 to 70 words: who, where, when, the specific constraint they faced, what they actually did, and the surprising outcome. Keep every claim indisputable from a reference page so a fact-check confirms it cleanly. No statistics you aren't sure of, no quotes, no "legend has it", nothing bigger than the page says.
- "stance" is a few plain words for how that case answers the question ("plant it early and often", "leave it out until the end").
${have.length ? `- Already found and kept: ${have.map(h => `"${h.slice(0, 80)}"`).join('; ')}. Find cases that answer the question the OPPOSITE way from these.\n` : ''}${retry ? '- Not any case you gave last time.\n' : ''}${pastLenses.length ? `\nAlready used in past episodes (find different cases): ${pastLenses.slice(0, 6).map(l => `"${l.slice(0, 90)}"`).join('; ')}\n` : ''}
${PLAIN_ENGLISH_RULES}

Reply with JSON only:
{"question": "the shared question, one plain sentence", "finds": [{"stance": "how this case answers it, a few words", "claim": "the 3-4 sentence case with a concrete turning point", "url": "the page that says it"}]}`
}

/** Reads the answer. Anything unreadable gives nothing. Pure. */
export function parseResearch(text: string): { question: string | null; finds: OutsideFind[] } {
  let raw: Record<string, unknown> = {}
  try {
    const p = parseModelJson(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').trim())
    if (p && typeof p === 'object') raw = p as Record<string, unknown>
  } catch {
    return { question: null, finds: [] }
  }
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const question = str(raw.question).slice(0, 200) || null
  const finds: OutsideFind[] = []
  for (const f of Array.isArray(raw.finds) ? raw.finds : []) {
    const o = (f ?? {}) as Record<string, unknown>
    const claim = str(o.claim).replace(/\s+/g, ' ')
    // A case with no substance, or a paragraph that has run on, isn't one.
    const words = claim.split(' ').length
    if (words < 12 || words > 115) continue
    finds.push({ field: str(o.field).slice(0, 40), claim, stance: str(o.stance).slice(0, 80) })
  }
  return { question, finds }
}

export interface ResearchDeps {
  ask: (prompt: string, timeoutMs: number) => Promise<string>
  check: (claim: string, timeoutMs: number) => Promise<FactCheck>
  /** Optional batched verifier (1 grounded search call for all finds). */
  checkBatch?: (claims: string[], timeoutMs: number) => Promise<FactCheck[]>
}

const liveDeps: ResearchDeps = {
  ask: async (prompt, timeoutMs) => {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
    const response = await ai.models.generateContent({
      model: MODELS.FLASH,
      contents: prompt,
      config: {
        // Paid googleSearch grounding removed: Gemini 3 per-query search SKU
        // accounted for 81% of total API spend (£20.88 in 3 days).
        thinkingConfig: { thinkingLevel: 'low' } as never,
        abortSignal: AbortSignal.timeout(timeoutMs),
      },
    })
    return response.text ?? ''
  },
  check: checkFactSafely,
  checkBatch: checkFactsBatchSafely,
}

/**
 * Up to two checked cases and the shared question. Never throws: with
 * nothing found the episode is made from their things alone, shorter.
 * `question` is the one the connection check already agreed; `stances` says
 * how each kept case answers it, in the same order as `claims`.
 */
export async function findOutsideMaterial(
  items: ThreadItem[],
  pastLenses: string[],
  deadline: number,
  trace: string[],
  deps: ResearchDeps = liveDeps,
  agreed: string | null = null,
  keep: number = KEEP,
): Promise<{ question: string | null; claims: string[]; stances: string[] }> {
  let question: string | null = agreed
  const claims: string[] = []
  const stances: string[] = []
  for (let attempt = 0; attempt < 1 && claims.length < keep; attempt++) {
    const left = deadline - Date.now()
    // The draft and the recording still need their time: a second look only with plenty to spare.
    if (left < (attempt === 0 ? 110_000 : 130_000)) break
    try {
      const text = await deps.ask(researchPrompt(items, pastLenses, attempt > 0, agreed, stances, keep >= MOST_VIEWS), Math.min(ASK_MS, left - 60_000))
      const read = parseResearch(text)
      question = question ?? read.question
      const checks = deps.checkBatch
        ? await deps.checkBatch(read.finds.map(f => f.claim), CHECK_MS)
        : await Promise.all(read.finds.map(f => deps.check(f.claim, CHECK_MS)))
      read.finds.forEach((f, i) => {
        trace.push(`outside ${checks[i].verdict}: ${f.claim.slice(0, 70)}${checks[i].why ? ` (${checks[i].why})` : ''}`)
        if (checks[i].verdict === 'true' && claims.length < keep && !claims.includes(f.claim)) {
          claims.push(f.claim)
          stances.push(f.stance)
        }
      })
    } catch (e) {
      trace.push(`outside search failed: ${e instanceof Error ? e.message.slice(0, 80) : String(e)}`)
    }
  }
  return { question, claims, stances }
}
