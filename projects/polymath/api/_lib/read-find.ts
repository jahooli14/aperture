/**
 * "Find me something to read" -- the pure parts. Pulled on demand, never on
 * a schedule, and never from a feed.
 *
 * Code picks ONE seed from the owner's own material (a recent note, the live
 * project, a list item). The model searches the web for one article that
 * speaks to it. The page is then loaded and must be real and about the
 * thing (checkPage in outside-find.ts). The reason shown names the seed in
 * the owner's own words, and that lead line is written here, not by the
 * model, so it can never misquote them.
 */

import { PLAIN_ENGLISH_RULES, findVoiceViolations } from './plain-english.js'
import { parseModelJson } from './schemas.js'
import { LISTICLE, TITLE_MAX, WHY_MAX_WORDS } from './outside-find-check.js'

export type SeedKind = 'note' | 'project' | 'list'

export interface Seed {
  kind: SeedKind
  /** The owner's own words, short and verbatim (or a title they gave it). */
  text: string
  /** Only for a list item: which list it sits on. */
  listTitle?: string
}

export interface ReadFind {
  title: string
  url: string
  /** One plain sentence about the article. */
  why: string
}

const SEED_MIN_WORDS = 4
const SEED_MAX_WORDS = 22

/** The first sentence of a note, cut to a quotable length. Null when it is too thin to seed anything. */
export function shortQuote(text: string | null | undefined): string | null {
  if (!text) return null
  const flat = text.replace(/\s+/g, ' ').trim()
  const first = flat.split(/(?<=[.!?])\s+/)[0] ?? ''
  const words = first.split(' ').filter(Boolean)
  if (words.length < SEED_MIN_WORDS) return null
  const cut = words.length > SEED_MAX_WORDS ? `${words.slice(0, SEED_MAX_WORDS).join(' ')}…` : first
  return cut.replace(/[.!?]+$/, '')
}

/**
 * One seed, chosen in code. A seed already used for a recent find is never
 * picked again. Rotates through the three kinds before repeating one, so a
 * run of presses doesn't all hang off notes.
 */
export function pickSeed(cands: Seed[], used: string[], lastKind: SeedKind | null, rand: () => number = Math.random): Seed | null {
  const fresh = cands.filter(c => !used.includes(c.text))
  if (fresh.length === 0) return null
  const otherKind = fresh.filter(c => c.kind !== lastKind)
  const pool = otherKind.length > 0 ? otherKind : fresh
  // Within the pool, the first few are the newest, so lean towards them.
  const top = pool.slice(0, Math.max(3, Math.ceil(pool.length / 2)))
  return top[Math.floor(rand() * top.length)] ?? null
}

/** The line shown above the reason, in the owner's words. */
export function seedLead(seed: Seed): string {
  if (seed.kind === 'note') return `Because you said: “${seed.text}”`
  if (seed.kind === 'project') return `Because you're making ${seed.text}`
  return seed.listTitle ? `Because “${seed.text}” is on your ${seed.listTitle} list` : `Because “${seed.text}” is on one of your lists`
}

export function buildReadFindPrompt(seed: Seed, past: { title: string; verdict: string | null }[]): string {
  const about =
    seed.kind === 'note' ? `Something they said lately, in their own words: "${seed.text}"`
    : seed.kind === 'project' ? `A project they are making: ${seed.text}`
    : `Something on their ${seed.listTitle ?? ''} list: "${seed.text}"`
  const dismissed = past.filter(p => p.verdict === 'dismissed').map(p => `- ${p.title}`).join('\n')
  const shown = past.filter(p => p.verdict !== 'dismissed').map(p => `- ${p.title}`).join('\n')

  return `Find ONE real article for someone to read, picked for them in particular.

${about}

Search the web. Find one article, essay or long post that speaks straight to that. They will read it in one sitting.

Rules:
- It has to be real, and the link has to be that exact article.
- Specific beats famous. Not a roundup, not a "top 10", not a course, not a product page, not a video, not a paywalled page.
- "why" is one sentence, under 25 words, saying what is in the article that connects. Talk about the article, not about them.
- If a literal match is scarce, broaden slightly to the underlying craft, idea, or tension — a good neighbouring essay beats returning nothing. Only return {"none": true} if the seed itself is completely meaningless.

${PLAIN_ENGLISH_RULES}

Bad why: "This piece unlocks a richer understanding of your creative process."
Good why: "A sound engineer explains why a room's own hum ends up on every recording made in it."
${dismissed ? `\nThey said these were not useful. Don't offer anything like them:\n${dismissed}\n` : ''}${shown ? `\nAlready offered, don't repeat:\n${shown}\n` : ''}
Answer with JSON only, no other text:
{"title": "...", "why": "...", "url": "https://..."}
or {"none": true}`
}

/** Reads the model's answer. Null find = nothing worth showing, with the reason for the log. */
export function parseReadFind(text: string): { find: ReadFind | null; reason: string } {
  let raw: unknown
  try {
    raw = parseModelJson(text.replace(/^```(?:json)?\s*|\s*```$/g, '').trim())
  } catch {
    return { find: null, reason: 'unreadable answer' }
  }
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (r.none === true) return { find: null, reason: 'model found nothing worth showing' }

  const title = typeof r.title === 'string' ? r.title.trim() : ''
  const why = typeof r.why === 'string' ? r.why.trim() : ''
  const url = typeof r.url === 'string' ? r.url.trim() : ''

  if (!title || title.length > TITLE_MAX) return { find: null, reason: 'no usable title' }
  if (!why) return { find: null, reason: 'no reason given' }
  if (why.split(/\s+/).length > WHY_MAX_WORDS) return { find: null, reason: 'reason too long' }
  const voice = findVoiceViolations(`${title} ${why}`)
  if (voice.length > 0) return { find: null, reason: `voice: ${voice.join(', ')}` }

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { find: null, reason: 'no usable link' }
  }
  if (parsed.protocol !== 'https:') return { find: null, reason: 'link is not https' }
  if (LISTICLE.test(title) || LISTICLE.test(parsed.pathname)) return { find: null, reason: 'a roundup, not one thing' }

  return { find: { title, why, url: parsed.toString() }, reason: 'ok' }
}

/** A link in the reading queue is the same one whatever tracking is on the end. */
export function sameLink(a: string, b: string): boolean {
  const strip = (u: string) => {
    try {
      const p = new URL(u)
      return `${p.hostname.replace(/^www\./, '')}${p.pathname.replace(/\/$/, '')}`.toLowerCase()
    } catch {
      return u.toLowerCase()
    }
  }
  return strip(a) === strip(b)
}
