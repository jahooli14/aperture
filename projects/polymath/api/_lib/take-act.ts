/**
 * A take ends in one small act on the work (Dec 2026).
 *
 * Five testers walked the app as different people and all said the same:
 * the takes are good to think about, and nothing comes of them. A lapsed
 * painter mulls instead of painting; a dad with twenty minutes in the
 * garage reads trivia instead of going out there. So under a take the
 * card offers "Try it on <project>": ONE thing to do on the real work in
 * half an hour or less that tries the take's idea.
 *
 * It is an offer, never a move. The owner's rule stands (8 Dec 2026: an
 * app-written move "says what I already know, or it's noise I have to
 * correct"): nothing is saved until they tap Do it or rewrite it, and then
 * it is saved as their own (`from: 'user'`).
 *
 * Works on a thin corpus (a project title and one line) and a rich one
 * (their last words, what's been made): the prompt only uses what is there.
 * Pure except `writeTakeAct`.
 */

import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { PLAIN_ENGLISH_RULES } from './plain-english.js'
import { hasOnlyKnownSpecifics } from './session-grounding.js'
import { isAdminItem } from './session-items.js'

export interface TakeActInput {
  take: string
  title: string
  description: string | null
  /** Their own last words on the project (an Update), newest first. */
  said: string | null
  /** madeSummary: what's on the shelf already, or null. */
  made: string | null
  /** No project yet: the act starts one, built from these recent thoughts. */
  thoughts?: string[]
}

export interface TakeAct { act: string; minutes: number; /** Only when it starts a project. */ title?: string }

export const NEW_TITLE = 'Something small of your own'

export const MAX_ACT_WORDS = 24

export function buildTakeActPrompt(input: TakeActInput): string {
  if (input.thoughts) return buildNewActPrompt(input)
  const lines = [
    `The project: "${input.title}"`,
    input.description ? `What it is: ${input.description}` : '',
    input.said ? `What they last said about it: "${input.said}"` : '',
    input.made ? `Already made: ${input.made}` : 'Nothing made for it yet.',
  ].filter(Boolean).join('\n')

  return `Someone just read this, something to think about:

"${input.take}"

${lines}

Write ONE small thing they could do on this project today, in 30 minutes or less, that tries the idea above on the real work. Hands on the work: make, cut, record, draw, write a line, try one version. Not thinking about it, not planning it, not looking things up. If the craft runs on its own clock (a kiln firing, glue or paint drying, dough proving), the act can be the hands-on setting-up for the next stage ("Roll three test tiles for the next firing").

Rules:
- It must be about this project, the actual thing they are making.
- If nothing has been made yet, make it tiny and low-stakes: a scrap, a test, a rough one. Something they can't get wrong.
- If they said where they are, start from there.
- Name nothing they or the take didn't name.
- If the idea above has nothing useful to try on this work, answer "none". A forced one is worse than none.

GOOD (take about how bridges hum in wind; project a cello piece): "Record one minute of a single open string, bowed as slowly as you can."
GOOD (take about old maps leaving blanks; project a garden plan, nothing made): "On a scrap of paper, draw the garden and leave one corner blank on purpose."
BAD: "Reflect on how this applies to your piece." (thinking, not doing)
BAD: "Research how other cellists approach drones." (looking things up)
BAD: "Imagine your garden as a map of your life." (a scene, not a step)

${PLAIN_ENGLISH_RULES}

Respond with JSON only:
{ "kind": "act" | "none", "act": "the one thing, an imperative sentence under ${MAX_ACT_WORDS} words, or empty", "minutes": 5 to 30 }`
}

function buildNewActPrompt(input: TakeActInput): string {
  const thoughts = (input.thoughts ?? []).slice(0, 6).map(t => `- "${t}"`).join('\n')
  return `Someone just read this, something to think about:

"${input.take}"

They don't have anything they're making yet.${thoughts ? ` Things they've said lately:\n${thoughts}` : ''}

Write ONE tiny thing they could make today, in 5 to 10 minutes with zero gear, that tries the idea above. Pick a zero-setup medium doable on a walk, train, or sofa with just a phone or pocket notebook: a 60-second voice clip, one phone photo, 3 sentences or a short list of questions, or a 3-item curation (3 tracks, 3 quotes, 3 places). Do NOT suggest studio crafts (painting a canvas, woodworking, studio recording) unless their own thoughts already mention that medium. Tiny and low-stakes: a rough first one. If it can grow from something they said, use it. Write to them as "you"; never "she" or "he".

Also give "title": what it would make, under 6 words, plain ("Three photos of puddles").

If the idea above has nothing anyone could try, answer "none".

GOOD (take about old maps leaving blanks; they said "the walk to the shop is the best bit of my day"): act "Record a 60-second voice clip of the walk to the shop and leave one stretch out." title "A map of the shop walk".
BAD: "Reflect on the blank spaces in your life." (thinking, not making)
BAD: "Paint the walk to the shop on a small canvas." (needs studio gear they didn't mention)

${PLAIN_ENGLISH_RULES}

Respond with JSON only:
{ "kind": "act" | "none", "act": "one imperative sentence under ${MAX_ACT_WORDS} words", "minutes": 5 to 10, "title": "" }`
}

const THIRD_PERSON = /\b(she|he|her|his|him)\b/i

const NOT_AN_ACT = /\b(imagine|reflect|journal|consider|think about|explore|research|look up|brainstorm|meditate|visuali[sz]e|picture)\b/i

export function readTakeAct(raw: unknown, input: TakeActInput): TakeAct | null {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (obj.kind !== 'act' || typeof obj.act !== 'string') return null
  const act = obj.act.replace(/\s+/g, ' ').trim().replace(/[.]*$/, '.')
  if (act.length < 8) return null
  if (act.split(' ').length > MAX_ACT_WORDS) return null
  if (NOT_AN_ACT.test(act) || isAdminItem(act)) return null
  if (input.thoughts && THIRD_PERSON.test(act)) return null
  const haystack = [input.take, input.title, input.description, input.said, input.made, ...(input.thoughts ?? [])]
    .filter(Boolean).join(' ').toLowerCase()
  if (!hasOnlyKnownSpecifics(act, haystack)) return null
  const m = Number(obj.minutes)
  const minutes = Number.isFinite(m) ? Math.min(30, Math.max(5, Math.round(m / 5) * 5)) : 20
  if (!input.thoughts) return { act, minutes }
  const title = typeof obj.title === 'string' ? obj.title.replace(/\s+/g, ' ').trim().replace(/[.]+$/, '') : ''
  if (!title || title.split(' ').length > 6 || THIRD_PERSON.test(title)) return null
  return { act, minutes, title }
}

export async function writeTakeAct(input: TakeActInput): Promise<TakeAct | null> {
  try {
    const response = await generateText(buildTakeActPrompt(input), {
      model: MODELS.DEFAULT_CHAT,
      responseFormat: 'json',
      temperature: 0.6,
      maxTokens: 400,
      thinkingLevel: 'low',
    })
    return readTakeAct(JSON.parse(response), input)
  } catch (e) {
    console.warn('[take-act] failed:', e instanceof Error ? e.message : e)
    return null
  }
}
