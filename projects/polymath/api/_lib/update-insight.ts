/**
 * One thing worth noticing, said back after an Update.
 *
 * Owner, 12 Dec 2026: "I just feel like I'm saving words and they're getting
 * played back to me as duplicates and that's not very interesting." So after
 * an Update the app says ONE thing their own words show when put side by side
 * with what they said before: the pace, a number that moved, a guess worth
 * checking. Never praise, never advice, never a feeling put on them.
 *
 * Honest by construction: every number in the line must be in their words or
 * be simple arithmetic on two of them (3 → 11 is "8 pages"); otherwise the
 * line is dropped and nothing is shown. Pure except `writeUpdateInsight`.
 */

import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { PLAIN_ENGLISH_RULES, findVoiceViolations } from './plain-english.js'

export interface EarlierUpdate { text: string; at: string }

export interface InsightInput {
  title: string
  said: string
  earlier: EarlierUpdate[]
  now: string
  /** Things to tick off, if it has them: "Done: Chapter 1. To do: Chapter 2 … Final pass." */
  parts?: string | null
  /** Their clock, for "yesterday" vs "earlier today". Defaults to the owner's. */
  timeZone?: string
}

export const MAX_INSIGHT_WORDS = 32
const DEFAULT_TZ = 'Europe/London'

function localDay(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}

function localHour(iso: string, timeZone: string): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', hour12: false }).format(new Date(iso))) % 24
}

/** When an earlier update was, by their calendar, not by hours: an update at
 *  21:11 read at 11:02 next morning is "last night", never "earlier today"
 *  (it was, and the line said "after rewriting chapter one earlier today"). Pure. */
export function ago(at: string, now: string, timeZone = DEFAULT_TZ): string {
  const ms = Date.parse(now) - Date.parse(at)
  if (!Number.isFinite(ms) || ms < 0) return 'before'
  const days = Math.round((Date.parse(localDay(now, timeZone)) - Date.parse(localDay(at, timeZone))) / 86_400_000)
  if (days <= 0) return 'earlier today'
  if (days === 1) return localHour(at, timeZone) >= 18 ? 'last night' : 'yesterday'
  if (days < 14) return `${days} days ago`
  return `${Math.round(days / 7)} weeks ago`
}

/** A resend minutes before (a retry, a misheard copy) isn't an earlier update,
 *  and of two sends minutes apart only the newer counts (page "1_7", then
 *  "147", 9s apart). Newest first. Pure. */
export function earlierThan(updates: EarlierUpdate[], now: string, gapMs = 30 * 60_000): EarlierUpdate[] {
  const kept: EarlierUpdate[] = []
  const sorted = [...updates].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  for (const u of sorted) {
    if (Date.parse(now) - Date.parse(u.at) <= gapMs) continue
    const last = kept[kept.length - 1]
    if (last && Date.parse(last.at) - Date.parse(u.at) <= gapMs) continue
    kept.push(u)
  }
  return kept
}

export function buildInsightPrompt(input: InsightInput): string {
  const earlier = earlierThan(input.earlier, input.now).slice(0, 5)
  return `Someone just gave an update on their project "${input.title}".

JUST NOW THEY SAID:
"${input.said.trim()}"

WHAT THEY SAID IN EARLIER UPDATES (newest first):
${earlier.length ? earlier.map(e => `- ${ago(e.at, input.now, input.timeZone)}: "${e.text.trim().slice(0, 500)}"`).join('\n') : '- nothing yet'}
${input.parts ? `\nTHEIR LIST: ${input.parts}\n` : ''}
Write ONE short thing worth noticing that only shows when this update sits next to the earlier ones or does its own sums. Good things to notice:
- a number that moved, and by how much (pages, chapters, words, pieces), and over what time;
- their own estimate, worked through (how many evenings, at the pace they just said);
- something that changed size (a count that went up or down) since last time.
If there is no number to work with, answer "none".

Rules:
- Use only their numbers, or simple sums on two of them. Never a number they didn't give.
- Say when in plain words ("since last week", "in two evenings"), never "N hours ago". Never "today" or "tonight": the line is read days later. Say "this time" instead.
- Talk to them as "you". Under ${MAX_INSIGHT_WORDS} words. One or two short sentences.
- No praise ("great progress"), no advice ("keep going", "try"), no feelings or motives ("you seem", "you feel").
- Never repeat their update back in other words. If it would only say what they just said, answer "none".

GOOD (pottery): earlier "glazed 4 of 20 bowls", now "done 9 of 18" -> "5 bowls since Tuesday, and the set is 2 bowls smaller than you planned."
GOOD (pottery): now "took me 3 hours, maybe 12 more" -> "At 3 hours a sitting, 12 hours is about 4 more sittings like this one."
BAD: "Great progress on your bowls! Keep turning the wheel." (praise and advice)
BAD: "You finished glazing 9 bowls and have 9 to go." (just their words again)
BAD: "You're 50% of the way there." (a number they didn't give)

${PLAIN_ENGLISH_RULES}

First write out the facts you are using, each with the exact words it comes from, and any sum. Then the line. Read each number for what it counts (pages done vs pages in the book are different things).

Respond with JSON only: { "working": "facts and sums, short", "noticed": "the line, or none" }`
}

/** Numbers as written: "1,200" → 1200, "98%" → 98. */
function numbers(text: string): number[] {
  return (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map(n => Number(n.replace(/,/g, ''))).filter(Number.isFinite)
}

/** Every number in the line is theirs, or a sum or difference of two of theirs. Pure. */
export function numbersAreTheirs(line: string, sources: string[]): boolean {
  const theirs = new Set(sources.flatMap(numbers))
  const list = [...theirs]
  const derived = new Set<number>(list)
  for (const a of list) for (const b of list) {
    derived.add(Math.abs(a - b)); derived.add(a + b)
    if (b > 0) { derived.add(Math.round(a / b)); derived.add(Math.ceil(a / b)) }
  }
  // Small counting words in a sentence ("one", "two") are written as words; digits must be backed.
  return numbers(line).every(n => derived.has(n))
}

const NOT_ALLOWED = /\b(great|amazing|awesome|well done|keep (going|it up|turning)|you should|try to|you seem|you feel|it sounds like|proud|impressive|journey)\b/i

/** The line to show, or null. Pure. */
export function readInsight(raw: string, said: string, earlier: EarlierUpdate[], parts?: string | null): string | null {
  let line = ''
  try {
    const parsed = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')) as { noticed?: unknown }
    line = typeof parsed.noticed === 'string' ? parsed.noticed.replace(/\s+/g, ' ').trim() : ''
  } catch { return null }
  line = line.replace(/^["“]|["”]$/g, '').trim()
  if (!line || /^none\.?$/i.test(line)) return null
  // Something noticed is a number that moved or a sum. With no number it was
  // their words again ("You finished chapter two today, after chapter one").
  if (!numbers(line).length) return null
  // "Chapter 2" names a thing, it doesn't count one: "That is chapter 2
  // finished since last night" was their words again (the book, 13 Dec,
  // 1 run in 3). A line needs a number that counts something.
  if (!countsSomething(line)) return null
  const n = line.split(' ').length
  if (n > MAX_INSIGHT_WORDS || n < 6) return null
  if (NOT_ALLOWED.test(line)) return null
  if (findVoiceViolations(line).length) return null
  if (!numbersAreTheirs(line, [said, ...earlier.map(e => e.text), parts ?? ''])) return null
  if (echoesSaid(line, said)) return null
  return line
}

/** Words that put a name on a number ("chapter 2", "mix 8", "No 5") rather than count with it. */
const LABEL = /\b(chapter|chap|mix|no|number|part|piece|episode|track|step|draft|book|volume|vol|scene|act|round|version|v)\.?\s*#?$/i

/** At least one number in the line counts something rather than naming it. Pure. */
export function countsSomething(line: string): boolean {
  const re = /\d[\d,]*(?:\.\d+)?/g
  let m: RegExpExecArray | null
  while ((m = re.exec(line))) {
    if (!LABEL.test(line.slice(0, m.index).trimEnd())) return true
  }
  return false
}

/** Mostly their own words again: nothing noticed. A line with numbers must
 *  bring one that isn't in what they just said (a sum, or an earlier one). Pure. */
export function echoesSaid(line: string, said: string): boolean {
  const nums = numbers(line)
  if (nums.length) {
    const just = new Set(numbers(said))
    if (nums.every(n => just.has(n))) return true
  }
  const words = (t: string) => t.toLowerCase().match(/[a-z]{3,}/g) ?? []
  const heard = new Set(words(said))
  const own = words(line)
  if (own.length < 4) return false
  return own.filter(w => heard.has(w)).length / own.length > 0.8
}

export async function writeUpdateInsight(input: InsightInput): Promise<string | null> {
  const raw = await generateText(buildInsightPrompt(input), {
    model: MODELS.SESSION_SHAPE_CHAT,
    responseFormat: 'json',
    temperature: 0.3,
    maxTokens: 1500,
    thinkingLevel: 'low',
    timeoutMs: 12_000,
  })
  return readInsight(raw, input.said, input.earlier, input.parts)
}
