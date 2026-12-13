/**
 * "Hit a problem" (Dec 2026). Week six is where makers quit: the joint
 * splits, the chorus won't land, and the app used to say nothing. Now they
 * say what went wrong and get back two things:
 *
 *   fix  -- how people who make this kind of thing usually get past it,
 *           shown only once a web-searched check says it's true;
 *   step -- one small thing to do next, under 30 minutes, built only from
 *           what they said. An offer: saved as their move only on Do it.
 *
 * Their words are saved as an ordinary Update by the client, so the
 * problem is where they are, in their words. Pure except `writeStuckFix`.
 */

import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { PLAIN_ENGLISH_RULES } from './plain-english.js'
import { hasOnlyKnownSpecifics } from './session-grounding.js'
import { isAdminItem } from './session-items.js'
import { checkFactSafely } from './fact-check.js'

export interface StuckInput {
  problem: string
  title: string
  description: string | null
  made: string | null
  /** Their own earlier words on this project (notes, Updates, piece notes),
   *  newest first: where a time they got past something like this lives. */
  past?: string[]
}

export interface StuckDraft { fix: string | null; claim: string | null; step: string | null; before: string | null }
export interface StuckFix {
  fix: string | null
  step: string | null
  source?: { title: string; url: string }
  /** Their own words from a time they got past something like this. */
  before?: string | null
}

export function buildStuckPrompt(input: StuckInput): string {
  return `Someone is making "${input.title}"${input.description ? ` (${input.description})` : ''}.${input.made ? `\nAlready made: ${input.made}` : ''}

They just hit a problem and said:
"${input.problem}"
${(input.past ?? []).length ? `\nWHAT THEY SAID BEFORE ABOUT THIS WORK (their own words, newest first)\n${(input.past ?? []).slice(0, 20).map(p => `- ${p}`).join('\n')}\n` : ''}
Give them these.

0. "before": if they already got past something like this, copy the sentence where they said how, word for word from the list above. Their own fix beats anyone's. Empty if there isn't one; never stretch a loose match.
1. "fix": how people who make this kind of thing usually get past exactly this problem. One or two short sentences, concrete, the way an experienced friend in the trade would say it. Only something widely known to work. If you don't know a real fix, leave it empty.
2. "claim": the same fix as one plain general statement a web search could check ("Woodworkers repair a split glue joint by cleaning both faces and re-gluing under clamps"). Empty if fix is empty.
3. "step": one small thing to do next, 30 minutes or less, using only what they said. Hands on the work. Never "research", "think about" or "take a break".

Don't sympathise, don't cheer them on, don't say it's normal. Just the fix and the step.

GOOD (problem: "the bread came out dense again", and they once said "the rye rose fine once I left it in the airing cupboard"): before "the rye rose fine once I left it in the airing cupboard", fix "Dense loaves usually mean the dough was under-proofed. Let it rise until a poke springs back slowly, not right away." step "Bake one small roll from the next batch and poke-test it before it goes in."
BAD: "Don't worry, every baker struggles with this! Take a moment to reflect on what went wrong."

${PLAIN_ENGLISH_RULES}

Respond with JSON only:
{ "before": "", "fix": "", "claim": "", "step": "" }`
}

const NOT_A_STEP = /\b(research|look up|think about|reflect|take a break|consider|journal|imagine)\b/i
const CHEERING = /\b(don't worry|every(one|body) (struggles|goes through)|totally normal|you've got this|be kind to yourself|great job|amazing)\b/i

const clean = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null
  const t = v.replace(/\s+/g, ' ').trim()
  return t && t.length <= max ? t : null
}

export function readStuckDraft(raw: unknown, input: StuckInput): StuckDraft {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  let fix = clean(obj.fix, 280)
  if (fix && CHEERING.test(fix)) fix = null
  const claim = fix ? clean(obj.claim, 240) : null
  let step = clean(obj.step, 160)?.replace(/[.]*$/, '.') ?? null
  const haystack = [input.problem, input.title, input.description, input.made, ...(input.past ?? [])].filter(Boolean).join(' ').toLowerCase()
  if (step && (NOT_A_STEP.test(step) || CHEERING.test(step) || isAdminItem(step) || !hasOnlyKnownSpecifics(step, haystack))) step = null
  // Their words or nothing: the quote must be in what they said before.
  const squash = (t: string) => t.toLowerCase().replace(/[“”"‘’']/g, '').replace(/\s+/g, ' ').trim()
  const beforeRaw = clean(obj.before, 300)?.replace(/^["“]|["”]$/g, '') ?? null
  const before = beforeRaw && beforeRaw.length >= 8 && (input.past ?? []).some(p => squash(p).includes(squash(beforeRaw))) ? beforeRaw : null
  return { fix: fix && claim ? fix : null, claim: fix ? claim : null, step, before }
}

export async function writeStuckFix(input: StuckInput, budgetMs = 20_000): Promise<StuckFix> {
  const start = Date.now()
  let draft: StuckDraft = { fix: null, claim: null, step: null, before: null }
  try {
    const response = await generateText(buildStuckPrompt(input), {
      model: MODELS.FLASH,
      responseFormat: 'json',
      temperature: 0.4,
      maxTokens: 600,
      thinkingLevel: 'low',
    })
    draft = readStuckDraft(JSON.parse(response), input)
  } catch (e) {
    console.warn('[stuck-fix] draft failed:', e instanceof Error ? e.message : e)
    return { fix: null, step: null }
  }
  // An unchecked fix never ships: a wrong one wastes the twenty minutes
  // they have, and costs the app their trust.
  const before = draft.before
  if (!draft.fix || !draft.claim) return { fix: null, step: draft.step, before }
  const left = budgetMs - (Date.now() - start)
  if (left < 3_000) return { fix: null, step: draft.step, before }
  const check = await checkFactSafely(draft.claim, left)
  if (check.verdict !== 'true') {
    console.log(`[stuck-fix] fix dropped (${check.verdict}): ${draft.claim} -- ${check.why}`)
    return { fix: null, step: draft.step, before }
  }
  return { fix: draft.fix, step: draft.step, before, ...(check.source ? { source: check.source } : {}) }
}
