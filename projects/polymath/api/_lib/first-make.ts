/**
 * For someone with no project yet (Dec 2026): "Not sure yet" on the first
 * onboarding screen, then a few thoughts, then two or three small things
 * they could make, each grown from one of those thoughts and quoting it.
 *
 * Testers who "aren't creative" (a lapsed painter, a student who "might make
 * games") had no honest answer to "what are you making?" and skipped, so the
 * app had nothing to work on. Everyone has thoughts; this finds the thing to
 * make inside one. The quote is checked against what they said; a cliché
 * (newsletter, podcast, app) is dropped. Pure except `writeFirstMakes`.
 */

import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { PLAIN_ENGLISH_RULES } from './plain-english.js'

export interface FirstMake { title: string; first: string; quote: string }

export function buildFirstMakePrompt(thoughts: string[], avoid: string[] = []): string {
  const shown = avoid.length
    ? `\nThey already saw these and said none of them: ${avoid.map(a => `"${a}"`).join(', ')}. Offer different ones, and smaller: something done in one evening.\n`
    : ''
  return `Someone new just shared these thoughts. They don't have a creative project yet.

${thoughts.map((t, i) => `${i + 1}. "${t}"`).join('\n')}
${shown}
Offer up to three small things they could make, each grown from ONE of these thoughts. Lean toward zero-setup mediums doable in 5 to 10 minutes with zero gear on a walk, train, or sofa with just a phone or pocket notebook: a 60-second voice clip, one phone photo (or a small photo set), 3 sentences or a short list of questions, or a 3-item curation (3 tracks, 3 quotes, 3 places). Do NOT suggest studio crafts (painting a canvas, woodworking, studio recording) unless their own thoughts already mention that medium. Small enough to finish in a weekend, real enough to be glad they made it.

Write to them as "you". Never "she", "he", "her" or "his" about them or anyone in their thought: "your nan's tickets", not "the order she got them".

Each has:
- "title": what they'd make, under 7 words, plain ("Three photos of morning light").
- "first": the first 5 to 10 minutes with zero gear, one imperative sentence ("Take one phone photo of the tiles before you leave the kitchen").
- "quote": the words from their thought it grew from, copied exactly, 3 to 12 words.

Never: a newsletter, podcast, app, course, blog, tracker, "journal", "series", "exploration", a "project about" something. Never two thoughts mashed together into something surreal.

GOOD (thought: "the bus driver waves at every other bus"): title "Six drawings of drivers waving", first "Draw one driver's hand, from memory, on a scrap", quote "waves at every other bus".
BAD: title "An exploration of urban connection" (abstract, not a thing).

${PLAIN_ENGLISH_RULES}

Respond with JSON only:
{ "makes": [{ "title": "", "first": "", "quote": "" }] }`
}

const CLICHE = /\b(newsletter|podcast|app|course|blog|tracker|journal|series|exploration|substack|zine|directory|project about|meditation on)\b/i
const THIRD_PERSON = /\b(she|he|her|his|hers|him)\b/i
const squash = (t: string) => t.toLowerCase().replace(/[“”"‘’']/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()

export function readFirstMakes(raw: unknown, thoughts: string[]): FirstMake[] {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const said = thoughts.map(squash)
  const out: FirstMake[] = []
  for (const m of Array.isArray(obj.makes) ? obj.makes : []) {
    const r = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>
    const title = typeof r.title === 'string' ? r.title.replace(/\s+/g, ' ').trim().replace(/[.]+$/, '') : ''
    const first = typeof r.first === 'string' ? r.first.replace(/\s+/g, ' ').trim().replace(/[.]*$/, '.') : ''
    const quote = typeof r.quote === 'string' ? r.quote.replace(/\s+/g, ' ').trim().replace(/^["“]|["”]$/g, '') : ''
    if (!title || title.split(' ').length > 7 || CLICHE.test(title) || CLICHE.test(first)) continue
    if (first.length < 8 || first.split(' ').length > 20) continue
    // Talks about them, not to them (gate, 13 Dec 2026: "in the order she got them").
    if (THIRD_PERSON.test(title) || THIRD_PERSON.test(first)) continue
    const q = squash(quote)
    if (q.split(' ').length < 3 || !said.some(s => s.includes(q))) continue
    if (out.some(o => squash(o.quote) === q)) continue
    out.push({ title, first, quote })
    if (out.length >= 3) break
  }
  return out
}

export async function writeFirstMakes(thoughts: string[], avoid: string[] = []): Promise<FirstMake[]> {
  const clean = thoughts.map(t => t.replace(/\s+/g, ' ').trim().slice(0, 600)).filter(t => t.length >= 4).slice(0, 5)
  if (!clean.length) return []
  try {
    const response = await generateText(buildFirstMakePrompt(clean, avoid.map(a => a.slice(0, 80)).slice(0, 6)), {
      model: MODELS.FLASH, responseFormat: 'json', temperature: 0.7, maxTokens: 700, thinkingLevel: 'low',
    })
    const seen = new Set(avoid.map(a => a.toLowerCase().trim()))
    return readFirstMakes(JSON.parse(response), clean).filter(m => !seen.has(m.title.toLowerCase().trim()))
  } catch (e) {
    console.warn('[first-make] failed:', e instanceof Error ? e.message : e)
    return []
  }
}
