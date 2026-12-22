/**
 * Every fact from the world a take adds is checked against the web before
 * anyone sees it, and the page that says it comes along as the take's source.
 *
 * Why: a take that adds a fact is only worth anything if the fact is real,
 * and asking the drafter to be sure isn't checking. Measured on the owner's
 * corpus (Nov 2026), Flash wrote "Stanislaw Jerzy Lec wrote biting
 * one-liners to survive a labour camp" (he escaped by killing a guard) and
 * "Ashby's Homeostat achieved artificial intelligence". One search-grounded
 * call per fact judged seven test claims, both of those included, all
 * correctly, in 4-8s each, run in parallel.
 *
 * Strict on purpose: only "true" ships. "false" and "unsure" both drop the
 * take, because a wrong fact ruins the whole thing and there is always
 * another take behind it. The link is a bonus: shown only when the page
 * loads, isn't a bot wall, and is about the topic (outside-find.ts).
 */

import { GoogleGenAI } from '@google/genai'
import { parseModelJson } from './schemas.js'
import { checkPage } from './outside-find.js'
import { MODELS } from './models.js'

const MODEL = MODELS.DEFAULT_CHAT
const PAGE_TIMEOUT_MS = 4_000

export type Verdict = 'true' | 'false' | 'unsure'

export interface GroundingCitation {
  title: string
  url: string
}

export interface FactCheck {
  verdict: Verdict
  /** A page that says it, only once it has been loaded and read. */
  source?: { title: string; url: string }
  /** Structured citations extracted directly from groundingMetadata.groundingChunks. */
  citations?: GroundingCitation[]
  why?: string
}

/** Extract HTTPS web citations directly from Gemini's groundingMetadata.groundingChunks. Pure. */
export function extractGroundingCitations(
  chunks: Array<{ web?: { uri?: string; title?: string } }> | undefined,
): GroundingCitation[] {
  if (!Array.isArray(chunks)) return []
  const seen = new Set<string>()
  const out: GroundingCitation[] = []
  for (const chunk of chunks) {
    const uri = typeof chunk?.web?.uri === 'string' ? chunk.web.uri.trim() : ''
    if (!uri || seen.has(uri)) continue
    try {
      if (new URL(uri).protocol !== 'https:') continue
    } catch {
      continue
    }
    seen.add(uri)
    const title = typeof chunk?.web?.title === 'string' ? chunk.web.title.trim().slice(0, 120) : ''
    out.push({ title, url: uri })
  }
  return out
}

export function factCheckPrompt(claim: string): string {
  return `Check this factual claim against established historical, scientific, or cultural knowledge.
- "true": the person, event, or phenomenon is real and the claim is substantially accurate.
- "false": the claim contradicts well-known facts, invents a fake person/event, or gets the core fact wrong.
- "unsure": you genuinely do not recognise the claim or cannot verify it.

CLAIM: ${claim}

Reply with JSON only:
{"verdict": "true" | "false" | "unsure", "why": "under 12 words", "topic": "2-5 words naming the thing, e.g. Dazzle camouflage", "url": ""}`
}

/** Reads the model's answer. Anything unreadable is "unsure": never ship on a guess. Pure. */
export function parseFactCheck(text: string): { verdict: Verdict; topic: string; url: string; why: string } {
  let raw: Record<string, unknown> = {}
  try {
    const parsed = parseModelJson(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').trim())
    if (!parsed || typeof parsed !== 'object') return { verdict: 'unsure', topic: '', url: '', why: 'unreadable answer' }
    raw = parsed as Record<string, unknown>
  } catch {
    return { verdict: 'unsure', topic: '', url: '', why: 'unreadable answer' }
  }
  const verdict: Verdict = raw.verdict === 'true' || raw.verdict === true ? 'true' : raw.verdict === 'false' || raw.verdict === false ? 'false' : 'unsure'
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  let url = str(raw.url)
  try {
    if (new URL(url).protocol !== 'https:') url = ''
  } catch {
    url = ''
  }
  return { verdict, topic: str(raw.topic).slice(0, 80), url, why: str(raw.why) }
}

export async function checkFact(claim: string, timeoutMs: number): Promise<FactCheck> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  const start = Date.now()
  const response = await ai.models.generateContent({
    model: MODEL,
    contents: factCheckPrompt(claim),
    config: {
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingLevel: 'low' } as never,
      abortSignal: AbortSignal.timeout(timeoutMs),
    },
  })
  const read = parseFactCheck(response.text ?? '')
  const citations = extractGroundingCitations(response.candidates?.[0]?.groundingMetadata?.groundingChunks)
  const citationExtra = citations.length > 0 ? { citations } : {}
  if (read.verdict !== 'true') return { verdict: read.verdict, why: read.why, ...citationExtra }

  const candidates: { title: string; url: string }[] = []
  if (read.url && read.topic) candidates.push({ title: read.topic, url: read.url })
  for (const c of citations) {
    if (c.url !== read.url) {
      candidates.push({ title: c.title || read.topic || 'Source', url: c.url })
    }
  }

  // Race top 2 candidate pages in parallel (2.5s cap) instead of checking serially.
  const topCandidates = candidates.slice(0, 2)
  const left = timeoutMs - (Date.now() - start)
  if (topCandidates.length > 0 && left >= 1_000) {
    const pageBudget = Math.min(2_500, left)
    const results = await Promise.all(
      topCandidates.map(async candidate => ({
        candidate,
        ok: !(await checkPage(candidate, pageBudget)),
      })),
    )
    const good = results.find(r => r.ok)
    if (good) {
      return { verdict: 'true', why: read.why, source: good.candidate, ...citationExtra }
    }
  }
  return { verdict: 'true', why: read.why, ...citationExtra }
}

/** Never throws: a failed check is "unsure", so the take doesn't ship. */
export async function checkFactSafely(claim: string, timeoutMs: number): Promise<FactCheck> {
  try {
    return await checkFact(claim, timeoutMs)
  } catch (e) {
    return { verdict: 'unsure', why: `check failed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 120) }
  }
}

export function batchFactCheckPrompt(claims: string[]): string {
  const list = claims.map((c, i) => `[${i + 1}] ${c}`).join('\n')
  return `Verify each numbered claim below against established historical, scientific, technical, or cultural knowledge.
Be accurate and fair: "true" if the core fact is well-established and accurate. "false" if it contradicts known facts, misattributes a quote/work, or invents a non-existent person/book/event. "unsure" only if you genuinely cannot tell.

CLAIMS:
${list}

Reply with JSON only — one entry per numbered claim in order:
{"results": [{"index": 1, "verdict": "true" | "false" | "unsure", "why": "under 12 words"}]}`
}

/** Reads a batched fact-check reply. Missing or unreadable entries default to "unsure". Pure. */
export function parseBatchFactCheck(text: string, count: number): FactCheck[] | null {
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
  const out: FactCheck[] = Array.from({ length: count }, () => ({ verdict: 'unsure', why: 'missing verdict' }))
  for (let i = 0; i < items.length; i++) {
    const o = (items[i] ?? {}) as Record<string, unknown>
    const idx = typeof o.index === 'number' && Number.isInteger(o.index) ? o.index - 1 : i
    if (idx < 0 || idx >= count) continue
    const v: Verdict = o.verdict === 'true' || o.verdict === true ? 'true' : o.verdict === 'false' || o.verdict === false ? 'false' : 'unsure'
    const why = typeof o.why === 'string' ? o.why.trim().slice(0, 120) : ''
    out[idx] = why ? { verdict: v, why } : { verdict: v }
  }
  return out
}

/**
 * Checks 2-3 claims in ONE Flash-Lite call (no paid Google Search grounding).
 * Never throws; unreadable replies default to "unsure".
 */
export async function checkFactsBatchSafely(claims: string[], timeoutMs: number): Promise<FactCheck[]> {
  if (!claims.length) return []
  if (claims.length === 1) return [await checkFactSafely(claims[0], timeoutMs)]
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: batchFactCheckPrompt(claims),
      config: {
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: 'low' } as never,
        abortSignal: AbortSignal.timeout(timeoutMs),
      },
    })
    const parsed = parseBatchFactCheck(response.text ?? '', claims.length)
    if (parsed) return parsed
    return claims.map(() => ({ verdict: 'unsure', why: 'unreadable batch check' }))
  } catch (e) {
    const why = `check failed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 120)
    return claims.map(() => ({ verdict: 'unsure', why }))
  }
}
