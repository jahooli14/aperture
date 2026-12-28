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
import { generateText } from './gemini-chat.js'
import { parseModelJson } from './schemas.js'
import { MODELS } from './models.js'
import { checkFactSafely, checkFactsBatchSafely, type FactCheck } from './fact-check.js'
import { PLAIN_ENGLISH_RULES } from './plain-english.js'
import { lookupResearchPage } from './wiki-lookup.js'
import type { EpisodeSource, ThreadItem } from './venn-recipe.js'

export interface OutsideFind { field: string; claim: string; stance: string; wikiTitle?: string }

const ASK_MS = 25_000
const CHECK_MS = 20_000
const DISTILL_MS = 12_000
const KEEP = 2
/** Most a shape ever keeps (the 'fan' shape shows three ways). */
export const MOST_VIEWS = 3

/** A thing as the researcher reads it. Pure. */
export function itemLine(i: ThreadItem): string {
  const when = i.month ? ` (${i.month})` : ''
  if (i.kind === 'memory') return `- A note${when}: "${i.said}"`
  if (i.kind === 'list_item') return `- On their lists${when}: ${i.title}. ${i.said}`
  if (i.kind === 'reading') return `- An article they rated good${when}: ${i.title}. ${i.said}`
  return `- A project of theirs: ${i.title}. ${i.said}`
}

export function researchPrompt(
  items: ThreadItem[],
  pastLenses: string[],
  retry = false,
  question: string | null = null,
  have: string[] = [],
  three = false,
  touchstones: string[] = [],
): string {
  const touchstoneLine = touchstones.length > 0
    ? `- TOUCHSTONE LINEAGE: Include ONE verifiable studio case from one of their named touchstones (${touchstones.slice(0, 3).join(', ')}) and TWO cases from completely different disciplines that handled the question differently.`
    : `- STRICT CROSS-POLLINATION: pick cases from DIFFERENT crafts or disciplines than the listener's own (civil engineering, aviation, surgery, watchmaking, film editing, boatbuilding, printmaking, acoustics, architecture, cooking, urban planning, clockmaking) where a real practitioner faced the EXACT same structural decision — not a loose analogy, the same actual problem in another world.`

  return `Here are two or three things one person made, saved or said, from different times:
${items.map(itemLine).join('\n')}

${question
    ? `STEP 1. The question these raise, already agreed: "${question}"`
    : `STEP 1. In one plain sentence, say the question about making things that these share. Not about the person: a question anyone who makes things has met. Do not read their feelings or reasons into it.`}

STEP 2. Propose THREE real cases (well-documented historical or craft stories) of people who have faced exactly that question, and handled it DIFFERENTLY from each other. The point is genuine surprise and contrast: someone who would tell the person to keep going the way their words lean, and someone who did the opposite and had good reason. Each is a specific person, place, year or event with a real English Wikipedia article.
- BAN SAME-CRAFT & POP-PODCAST TEXTBOOK CASES. Never pick an example from the listener's own craft that any practitioner already knows (for writers: no Carver/Lish, no Hemingway, no Chekhov; for woodworkers: no Nakashima butterfly keys; for musicians/producers: no Beatles / Tomorrow Never Knows, no Miles Davis, no Brian Eno, no John Cage, no Walter Murch) AND never pick exhausted pop-engineering or film-school clichés (no Citicorp Center, no Tacoma Narrows Bridge, no SR-71 Blackbird, no Lawrence of Arabia match cut).
${touchstoneLine}
- No forum posts, hobbyist how-tos, usernames, videos, or shop listings. Use cases documented in a book, interview, biography, studio record, or reference page. The cases must genuinely differ in what the person DID, not just how they talked about it.
- List the side that fits their words first, the side that pulls against it second, ${three ? 'and a third that answers it a genuinely different way from both (not a middle path between them).' : 'a third only if it adds a genuinely different answer.'}
- Each case is 2 to 3 crisp, verifiable sentences, 40 to 70 words: who, where, when, the specific constraint they faced, what they actually did, and the surprising outcome. Keep every claim indisputable from a reference page so a fact-check confirms it cleanly. No statistics you aren't sure of, no quotes, no "legend has it", nothing bigger than the page says.
- "stance" is a few plain words for how that case answers the question ("plant it early and often", "leave it out until the end").
- "wiki_title" is the exact English Wikipedia article title for this person, project, or event.
${have.length ? `- Already found and kept: ${have.map(h => `"${h.slice(0, 80)}"`).join('; ')}. Find cases that answer the question the OPPOSITE way from these.\n` : ''}${retry ? '- Not any case you gave last time.\n' : ''}${pastLenses.length ? `\nAlready used in past episodes (find different cases): ${pastLenses.slice(0, 6).map(l => `"${l.slice(0, 90)}"`).join('; ')}\n` : ''}
${PLAIN_ENGLISH_RULES}

Reply with JSON only:
{"question": "the shared question, one plain sentence", "finds": [{"field": "discipline", "stance": "how this case answers it, a few words", "wiki_title": "Exact English Wikipedia article title", "claim": "the 2-3 sentence case with a concrete turning point"}]}`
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
    const wikiTitle = str(o.wiki_title).slice(0, 120) || undefined
    finds.push({
      field: str(o.field).slice(0, 40),
      claim,
      stance: str(o.stance).slice(0, 80),
      ...(wikiTitle ? { wikiTitle } : {}),
    })
  }
  return { question, finds }
}

export interface WikiDistillCandidate {
  stance: string
  draftClaim: string
  page: { title: string; extract: string }
}

/** Distill verified claims strictly from fetched Wikipedia extracts. Pure. */
export function distillWikiBatchPrompt(question: string, candidates: WikiDistillCandidate[]): string {
  const blocks = candidates.map((c, i) => [
    `[${i + 1}] STANCE: ${c.stance || 'outside view'}`,
    `DRAFT IDEA: ${c.draftClaim}`,
    `WIKIPEDIA TITLE: ${c.page.title}`,
    `WIKIPEDIA EXTRACT:\n${c.page.extract.slice(0, 1400)}`,
  ].join('\n')).join('\n\n')

  return `You are grounding podcast research strictly against real Wikipedia extracts for the question: "${question || 'a craft choice in making things'}".

For each numbered candidate below, check whether its WIKIPEDIA EXTRACT genuinely supports a concrete, specific real case relevant to the question:
- If YES: set "usable": true and write "claim": 2–3 crisp sentences (40–75 words) using ONLY names, years, places, decisions, and outcomes explicitly present in the WIKIPEDIA EXTRACT. Never carry over any date, quote, or detail from DRAFT IDEA unless it appears in the extract.
- If the extract is unrelated, too vague, or contradicts the draft: set "usable": false and "claim": "".

CANDIDATES:
${blocks}

${PLAIN_ENGLISH_RULES}

Reply with JSON only:
{"results": [{"index": 1, "usable": true, "claim": "..."}]}`
}

export function parseDistillWikiBatch(text: string, count: number): { usable: boolean; claim: string }[] | null {
  let raw: Record<string, unknown> = {}
  try {
    const parsed = parseModelJson(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').trim())
    if (!parsed || typeof parsed !== 'object') return null
    raw = parsed as Record<string, unknown>
  } catch {
    return null
  }
  const items = Array.isArray(raw.results) ? raw.results : Array.isArray(raw) ? (raw as unknown[]) : null
  if (!items) return null
  const out: { usable: boolean; claim: string }[] = Array.from({ length: count }, () => ({ usable: false, claim: '' }))
  for (let i = 0; i < items.length; i++) {
    const o = (items[i] ?? {}) as Record<string, unknown>
    const idx = typeof o.index === 'number' && Number.isInteger(o.index) ? o.index - 1 : i
    if (idx < 0 || idx >= count) continue
    const claim = typeof o.claim === 'string' ? o.claim.trim().replace(/\s+/g, ' ') : ''
    const words = claim ? claim.split(' ').length : 0
    const usable = o.usable === true && words >= 12 && words <= 115
    out[idx] = { usable, claim: usable ? claim : '' }
  }
  return out
}

export interface ResearchDeps {
  ask: (prompt: string, timeoutMs: number) => Promise<string>
  check: (claim: string, timeoutMs: number) => Promise<FactCheck>
  /** Optional batched verifier (1 call for all finds). */
  checkBatch?: (claims: string[], timeoutMs: number) => Promise<FactCheck[]>
  /** Optional £0.00 Wikipedia REST lookup for real source grounding. */
  lookupWiki?: (wikiTitle: string, fallbackQuery?: string) => Promise<{ title: string; extract: string; url: string } | null>
  /** Optional Flash-Lite pass that rewrites candidate claims strictly from fetched Wikipedia extracts. */
  distillWiki?: (prompt: string, timeoutMs: number) => Promise<string>
}

const liveDeps: ResearchDeps = {
  ask: async (prompt, timeoutMs) => {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
    const response = await ai.models.generateContent({
      model: MODELS.DEFAULT_CHAT,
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
  lookupWiki: lookupResearchPage,
  distillWiki: (prompt, timeoutMs) =>
    generateText(prompt, { model: MODELS.DEFAULT_CHAT, responseFormat: 'json', thinkingLevel: 'low', maxTokens: 900, timeoutMs }),
}

/**
 * Up to `keep` verified cases, stances, source links, and the shared question.
 * Never throws: with nothing found the episode is made from their things alone, shorter.
 */
export async function findOutsideMaterial(
  items: ThreadItem[],
  pastLenses: string[],
  deadline: number,
  trace: string[],
  deps: ResearchDeps = liveDeps,
  agreed: string | null = null,
  keep: number = KEEP,
  touchstones: string[] = [],
): Promise<{ question: string | null; claims: string[]; stances: string[]; sources: EpisodeSource[] }> {
  let question: string | null = agreed
  const claims: string[] = []
  const stances: string[] = []
  const sources: EpisodeSource[] = []
  for (let attempt = 0; attempt < 1 && claims.length < keep; attempt++) {
    const left = deadline - Date.now()
    // The draft and the recording still need their time: a second look only with plenty to spare.
    if (left < (attempt === 0 ? 110_000 : 130_000)) break
    try {
      const text = await deps.ask(
        researchPrompt(items, pastLenses, attempt > 0, agreed, stances, keep >= MOST_VIEWS, touchstones),
        Math.min(ASK_MS, left - 60_000),
      )
      const read = parseResearch(text)
      question = question ?? read.question

      if (deps.lookupWiki && deps.distillWiki && read.finds.length > 0) {
        const wikiPages = await Promise.all(
          read.finds.map(f =>
            deps.lookupWiki!(f.wikiTitle || f.field || '', f.claim.slice(0, 90)).catch(() => null),
          ),
        )
        const withWiki: { findIdx: number; find: OutsideFind; page: { title: string; extract: string; url: string } }[] = []
        const withoutWiki: OutsideFind[] = []
        read.finds.forEach((f, i) => {
          const page = wikiPages[i]
          if (page && page.extract.trim().length >= 60) withWiki.push({ findIdx: i, find: f, page })
          else withoutWiki.push(f)
        })

        if (withWiki.length > 0) {
          try {
            const distillRaw = await deps.distillWiki(
              distillWikiBatchPrompt(
                question ?? '',
                withWiki.map(w => ({ stance: w.find.stance, draftClaim: w.find.claim, page: w.page })),
              ),
              Math.min(DISTILL_MS, Math.max(4_000, deadline - Date.now() - 55_000)),
            )
            const distilled = parseDistillWikiBatch(distillRaw, withWiki.length)
            if (distilled) {
              withWiki.forEach((w, i) => {
                const res = distilled[i]
                trace.push(`wiki ${res.usable ? 'ok' : 'drop'}: ${w.page.title}`)
                if (res.usable && claims.length < keep && !claims.includes(res.claim)) {
                  claims.push(res.claim)
                  stances.push(w.find.stance)
                  sources.push({
                    title: w.page.title,
                    url: w.page.url,
                    ...(w.find.stance ? { stance: w.find.stance } : {}),
                  })
                }
              })
            }
          } catch (e) {
            trace.push(`wiki distill failed: ${e instanceof Error ? e.message.slice(0, 60) : String(e)}`)
          }
        }

        // Top up from unmatched finds using existing batch/single check if we still need views.
        if (claims.length < keep && withoutWiki.length > 0) {
          const checks = deps.checkBatch
            ? await deps.checkBatch(withoutWiki.map(f => f.claim), CHECK_MS)
            : await Promise.all(withoutWiki.map(f => deps.check(f.claim, CHECK_MS)))
          withoutWiki.forEach((f, i) => {
            trace.push(`outside ${checks[i].verdict}: ${f.claim.slice(0, 70)}${checks[i].why ? ` (${checks[i].why})` : ''}`)
            if (checks[i].verdict === 'true' && claims.length < keep && !claims.includes(f.claim)) {
              claims.push(f.claim)
              stances.push(f.stance)
            }
          })
        }
      } else {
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
      }
    } catch (e) {
      trace.push(`outside search failed: ${e instanceof Error ? e.message.slice(0, 80) : String(e)}`)
    }
  }
  return { question, claims, stances, sources }
}
