/**
 * A take whose outside fact failed the web check gets one rewrite, not the bin.
 *
 * Measured on the owner's corpus (Dec 2026): the takes the judge rated most
 * awe-inspiring were real cases, and they were exactly the ones most often
 * overstated. "Wi-Fi is banned by federal law in Green Bank" (it is state
 * law) and "first recorded in 1798" (1765) were both thrown away whole, the
 * best two of the run. The check already says what is true; this writes the
 * take again around that, keeping the turn back to their thing, and checks it
 * again. Nothing is waved through: the rewrite must pass the same names
 * check against their rows and the new fact, and the new fact must come back
 * true from the web.
 */
import { generateText } from './gemini-chat.js'
import { parseModelJson } from './schemas.js'
import { MODELS } from './models.js'
import { PLAIN_ENGLISH_RULES, findVoiceViolations } from './plain-english.js'
import { checkFactSafely, type FactCheck } from './fact-check.js'
import { unsupportedSpecifics, type Grounded } from './mull.js'
import { evidenceText } from './mull-corpus.js'
import { readsANoteBack } from './take-form.js'

/** Below this there is no time for a rewrite and a second check. */
export const MIN_REPAIR_MS = 9_000
const MAX_WORDS = 60

export function repairPrompt(take: string, outside: string, why: string): string {
  return `A short piece for someone's home screen used a fact from the world that a web
check found wrong.

THE PIECE: "${take}"
THE FACT IT RESTS ON: "${outside}"
WHAT THE CHECK FOUND: "${why}"

Rewrite the piece so every claim about the world is exactly what is true. Use
the check's correction; if the true version is less dramatic, say the true
version plainly, never something bigger. Keep the same turn back to their own
thing, the same shape and about the same length (under ${MAX_WORDS} words). Write like an
encyclopedia: modest verbs, no "only", "first", "never" or "impossible" unless
certain. If the piece only worked because of the wrong part, return null.

${PLAIN_ENGLISH_RULES}

JSON only: { "take": "", "outside": "the corrected fact, plainly, with every name, number and date the take uses from the world" } or { "take": null }`
}

/** The rewrite, if it passes the same honesty checks as a fresh take. */
export function readRepair(raw: unknown, g: Grounded): { take: string; outside: string } | null {
  const r = raw as { take?: unknown; outside?: unknown } | null
  if (!r || typeof r.take !== 'string' || typeof r.outside !== 'string') return null
  const take = r.take.replace(/\s+/g, ' ').trim()
  const outside = r.outside.replace(/\s+/g, ' ').trim()
  if (!take || !outside || take.split(' ').length > MAX_WORDS) return null
  if (readsANoteBack(take) || findVoiceViolations(take).length > 0) return null
  if (unsupportedSpecifics(take, [...g.rows.map(evidenceText), outside]).length > 0) return null
  return { take, outside }
}

export async function repairTake(
  g: Grounded, why: string, budgetMs: number,
): Promise<{ g: Grounded; check: FactCheck } | null> {
  if (!g.outside || budgetMs < MIN_REPAIR_MS) return null
  const start = Date.now()
  try {
    const raw = await generateText(repairPrompt(g.question, g.outside, why), {
      responseFormat: 'json', model: MODELS.DEFAULT_CHAT, maxTokens: 1024, thinkingLevel: 'low', timeoutMs: Math.min(6_000, budgetMs / 2),
    })
    const fixed = readRepair(parseModelJson(raw), g)
    if (!fixed) return null
    const check = await checkFactSafely(fixed.outside, budgetMs - (Date.now() - start))
    if (check.verdict !== 'true') return null
    return { g: { ...g, question: fixed.take, outside: fixed.outside }, check }
  } catch {
    return null
  }
}
