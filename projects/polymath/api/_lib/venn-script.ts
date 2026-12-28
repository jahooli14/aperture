/**
 * The podcast's script: drafted, read, and its one outside fact checked on
 * the web before a word of it is recorded.
 *
 * Why: spoken aloud, an invented fact sounds true. Checked on the owner's
 * first four episodes (9 Dec 2026), three outside lenses failed a web check:
 * a museum registrars' "strict rule" that doesn't exist, Peter Saville
 * numbering things "before they existed", Sans Soleil as "still photos of
 * withdrawal". Only imprimatura held up. The takes already ship only checked
 * facts (fact-check.ts); the episode now does too.
 *
 * Flow: the draft names its one outside fact as a plain encyclopedia line
 * (`outside_fact`). It is checked. A fact that isn't plainly true gets one
 * redraft told why; if that fails too, a last draft uses one of their own
 * favourites as the lens, which needs no outside fact at all.
 */

import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { cleanLine, HOSTS, type WalkTurn, type Who } from './walk-script.js'
import { checkFactSafely, type FactCheck } from './fact-check.js'
import { batchGenerateEmbeddings, cosineSimilarity } from './gemini-embeddings.js'
import { cutAtWord } from './venn-insight.js'

export interface ParsedVennScript {
  title: string
  summary: string
  threads: string[]
  outside_lens: string | null
  /** The one claim about the outside world the hosts make. Empty when the lens is their own favourite. */
  outside_fact: string
  /** Every outside claim the hosts make (the first is `outside_fact`). */
  outside_facts: string[]
  carry: string
  /** The title of the project the takeaway is tried on, as the model wrote it. */
  carry_project: string
  /** Optional pointed question the hosts leave for the maker's next update. */
  host_question?: string | null
  turns: WalkTurn[]
}

const WORDS = (s: string) => s.split(/\s+/).filter(Boolean).length
const CHECK_MS = 20_000
/** A draft needs this much left behind it for recording and upload. */
const LEAVE_FOR_AUDIO_MS = 35_000

/** Reads the model's script. Null when it can't be turned into a clean episode. Pure. */
export function parseVennJson(rawText: string, maxTurns: number): ParsedVennScript | null {
  const stripped = rawText.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '').trim()
  let parsed: Record<string, unknown> | null = null
  try {
    parsed = JSON.parse(stripped) as Record<string, unknown>
  } catch {
    const m = stripped.match(/\{[\s\S]*\}/)
    if (m) {
      try {
        parsed = JSON.parse(m[0]) as Record<string, unknown>
      } catch {
        return null
      }
    }
  }
  if (!parsed || !Array.isArray(parsed.turns)) return null

  const rawTurns: WalkTurn[] = []
  for (const t of (parsed.turns as unknown[]).slice(0, maxTurns)) {
    const o = (t ?? {}) as { who?: unknown; line?: unknown; speaker?: unknown; text?: unknown }
    const whoRaw = String(o.who ?? o.speaker ?? '').trim().toUpperCase()
    const who: Who | null =
      whoRaw === 'A' || whoRaw === HOSTS.A.toUpperCase()
        ? 'A'
        : whoRaw === 'B' || whoRaw === HOSTS.B.toUpperCase()
          ? 'B'
          : null
    const line = typeof (o.line ?? o.text) === 'string' ? cleanLine(String(o.line ?? o.text)) : ''
    if (!who || !line) continue
    const clipped = WORDS(line) > 110 ? cutAtWord(line, 680) : line
    rawTurns.push({ who, line: clipped })
  }

  // Merge consecutive same-speaker turns when short enough; otherwise flip so voices alternate cleanly
  const turns: WalkTurn[] = []
  for (const t of rawTurns) {
    const prev = turns[turns.length - 1]
    if (prev && prev.who === t.who && WORDS(prev.line) + WORDS(t.line) <= 110) {
      prev.line = `${prev.line} ${t.line}`
      continue
    }
    const who: Who = prev && prev.who === t.who ? (prev.who === 'A' ? 'B' : 'A') : t.who
    turns.push({ who, line: t.line })
  }

  if (turns.length < 10) return null

  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const title = str(parsed.title) ? str(parsed.title).slice(0, 120) : 'From the middle of your Venn'
  const summary = str(parsed.summary).slice(0, 320)
  const threads = Array.isArray(parsed.threads)
    ? parsed.threads.filter((x): x is string => typeof x === 'string' && !!x.trim()).map(x => x.trim().slice(0, 60)).slice(0, 5)
    : []
  const outside_lens = str(parsed.outside_lens) ? str(parsed.outside_lens).slice(0, 220) : null
  const listed = Array.isArray(parsed.outside_facts)
    ? parsed.outside_facts.filter((x): x is string => typeof x === 'string' && !!x.trim()).map(x => x.trim().slice(0, 500)).slice(0, 3)
    : []
  const single = str(parsed.outside_fact).slice(0, 500)
  const outside_facts = listed.length ? listed : single ? [single] : []
  const outside_fact = outside_facts[0] ?? ''
  const carry = str(parsed.carry) ? cleanLine(str(parsed.carry)).slice(0, 200) : turns[turns.length - 1].line

  // Said in the closing turns already (the listener's version may follow it): don't say it twice.
  const last = turns[turns.length - 1]
  const said = turns.slice(-3).some(t => t.line.toLowerCase().includes(carry.toLowerCase().slice(0, 24)))
  if (!said) {
    turns.push({ who: last.who === 'A' ? 'B' : 'A', line: carry })
  }

  const carry_project = str(parsed.carry_project).slice(0, 120)
  const host_question = str(parsed.host_question) ? cleanLine(str(parsed.host_question)).slice(0, 200) : null
  return { title, summary, threads, outside_lens, outside_fact, outside_facts, carry, carry_project, host_question, turns }
}

/** Told to the redraft when its fact failed the check. Pure. */
export function failedFactNote(fact: string, why: string | undefined): string {
  return `\n\nYOUR LAST DRAFT'S OUTSIDE FACT FAILED A WEB CHECK: "${fact}"${why ? ` (${why})` : ''}. Pick a different outside lens you are sure of, or say this one only as plainly as a reference page does. Same rules as above.`
}

/** The last resort: their own favourite is the lens, so nothing from outside needs checking. Pure. */
export const OWN_LENS_NOTE = `\n\nNO OUTSIDE FACT THIS TIME. Two outside lenses failed a web check. Use one of their 4–5★ favourites above as the lens instead, and say nothing about it beyond its title, what kind of thing it is, and why it fits. Leave "outside_fact" as "".`

/** The last resort for an episode built from their own things: no outside claim at all. Pure. */
export const NO_OUTSIDE_NOTE = `\n\nNO OUTSIDE FACT THIS TIME. The outside cases failed a web check. Make the episode from THEIR THINGS above alone: let the hosts react to them and find what they have in common, and say nothing about the outside world. Leave "outside_facts" as [].`

/** What a draft must clear before it's recorded. Pure. */
export function lensVerdict(script: ParsedVennScript, check: FactCheck | null): 'ship' | 'redraft' {
  if (!script.outside_fact) return 'ship'
  return check?.verdict === 'true' ? 'ship' : 'redraft'
}

const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w.length > 2))

/** Is this claim one that was already checked (the draft copied it, give or take a word)? Pure. */
export function isChecked(claim: string, known: string[]): boolean {
  const mine = words(claim)
  if (!mine.size) return false
  return known.some(k => {
    const theirs = words(k)
    let both = 0
    for (const w of mine) if (theirs.has(w)) both++
    return both / Math.max(mine.size, theirs.size) >= 0.7
  })
}

/** Total spoken words in a script. Pure. */
export const scriptWords = (script: ParsedVennScript) => script.turns.reduce((n, t) => n + WORDS(t.line), 0)

/** Told to the redraft when an episode came out too short for its material. Pure. */
export function tooShortNote(have: number, want: number): string {
  return `\n\nYOUR LAST DRAFT WAS ${have} WORDS; THE EPISODE NEEDS ABOUT ${want}. Do not pad and do not invent. Spend the turns on the material above: let each of their things get its own turns, tell each outside case properly (who, where, what happened, how it came out), and let the hosts react to it. Same rules as above.`
}

export interface DraftDeps {
  draft: (prompt: string, timeoutMs: number) => Promise<string>
  check: (claim: string, timeoutMs: number) => Promise<FactCheck>
  /** The past episode this script asks the same question as, or null. */
  repeats?: (script: ParsedVennScript) => Promise<string | null>
}

/**
 * At or above this, two episodes ask the same question. Measured on the
 * first four (Dec 2026), title + summary embedded: "Why every project wants
 * its own container" vs "…gets forced to carry an archive" 0.81; every
 * other pair 0.57-0.71. The prompt already lists past episodes; this checks.
 */
export const SAME_EPISODE_SIM = 0.78

export interface PastEpisode { title: string; summary: string | null }

/** Pure: the closest past episode at or above the line, by similarity. */
export function sameQuestionAs(sims: number[], past: PastEpisode[]): string | null {
  let best = -1
  sims.forEach((s, i) => { if (s >= SAME_EPISODE_SIM && (best < 0 || s > sims[best])) best = i })
  return best >= 0 ? past[best].title : null
}

/** Told to the redraft when it asked a past episode's question again. Pure. */
export function repeatedQuestionNote(title: string): string {
  return `\n\nYOUR LAST DRAFT ASKED THE SAME QUESTION AS A PAST EPISODE: "${title}". Ask a different question, from a different part of their world. Same rules as above.`
}

/** The book's title out of a list line: 'A monster calls (on their "Books to read" list)' → 'A monster calls'. Pure. */
export function bookTitle(listLine: string): string {
  return listLine.replace(/\s*\(on their [\s\S]*$/, '').trim()
}

const bare = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/^(the|a|an) /, '').trim()

/**
 * Does the script talk about this book? Pure.
 * Why: on the first two book-format dry runs (17 Dec 2026) the draft swapped
 * the picked book for a five-star favourite both times, and once said the
 * favourite was on their list to read.
 */
export function namesBook(script: ParsedVennScript, title: string): boolean {
  const t = bare(title)
  if (!t) return true
  return bare(script.turns.map(x => x.line).join(' ')).includes(t)
}

/** Told to the redraft when it swapped the book. Pure. */
export function wrongBookNote(title: string): string {
  return `\n\nYOUR LAST DRAFT TALKED ABOUT A DIFFERENT BOOK. This episode is about "${title}", by name, and no other book. Same rules as above.`
}

/**
 * A quoted span in a pattern episode that isn't in their captures. Pure.
 * Why: the one episode that reads their words back must not put words in
 * their mouth. Only quotes of four words or more count, so a title in quote
 * marks isn't flagged; the check is on the words, not the punctuation.
 */
export function strayQuote(script: ParsedVennScript, captures: string[]): string | null {
  const theirs = ` ${bare(captures.join(' '))} `
  for (const t of script.turns) {
    for (const m of t.line.matchAll(/[“"]([^”"]{15,})[”"]/g)) {
      const words = bare(m[1])
      if (words.split(' ').length >= 4 && !theirs.includes(` ${words} `)) return m[1].trim()
    }
  }
  return null
}

/**
 * Scripted arguing: a host "disagreeing" for show and giving in a line later.
 * Five testers heard it as theatre. Returns the first such line. Pure.
 */
const STAGED_FIGHT = /\b(i disagree|you don't win that|you win (that|on that)|fair enough|okay, that is fair|ok, that's fair|you got me there|touché)\b/i
export function stagedFight(script: ParsedVennScript): string | null {
  for (const t of script.turns) if (STAGED_FIGHT.test(t.line)) return t.line.trim()
  return null
}

/**
 * A figure the checked fact doesn't contain: only the headline sentence was
 * web-checked, so "the shortest pier is under two hundred feet" got through
 * wrong (three testers caught it). Big figures and measures must come from
 * the checked sentence or their own words. Returns the first stray one. Pure.
 */
const FIGURE = /\b(?:\d[\d,.]*|(?:[a-z]+-)?[a-z]+(?: [a-z]+)?) (?:hundred|thousand|million|billion)\b|\b(?:\d[\d,.]*|one|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|thirty|fifty) ?(?:feet|foot|metres|meters|miles|km|kilometres|percent|%|tons|tonnes|years|bars|pounds|hours)\b|\ban (?:hour|afternoon) of\b/gi
export function strayFigure(script: ParsedVennScript, allowed: string[]): string | null {
  const norm = (x: string) => x.toLowerCase().replace(/(?<=\d),(?=\d)/g, '')
  const ok = ` ${norm(allowed.join(' '))} `
  for (const t of script.turns) {
    for (const m of norm(t.line).matchAll(FIGURE)) {
      const tail = m[0].split(' ').slice(-2).join(' ')
      if (!ok.includes(m[0]) && !ok.includes(tail)) return m[0]
    }
  }
  return null
}

export function strayFigureNote(fig: string): string {
  return `\n\nYOUR LAST DRAFT STATED A FIGURE NOBODY CHECKED: "${fig}". Only the one checked fact sentence was verified. Use no number, height, distance or date that is not in that sentence or in their words. Same rules as above.`
}

/** The hosts telling them what they felt, did or were taught, which only they can say. */
const MIND_READING = /\b(you (race|rush|rushed|tend|always|never|keep (doing|on)|probably|must have|secretly|avoid|assume|only think|believe|expect|are afraid|were afraid)|taught you|you('re| are) (really|actually) (trying|avoiding)|just to (mark|get) (it )?(down|done)|the plan is|so you (plan|want|decided)|that'?s why you|because you|might just be (that|the)|makes (total |perfect )?sense (why|that) you|you (mentally|quietly|secretly|subconsciously)|you feel (like|that|as if)|you want (it|that|the) )\b/i
// "You wondered about saying less" became "you started paring the text back":
// a deed they never reported (five testers, 20 Dec 2026). Only flagged when the
// verb isn't in their own words.
const DEEDS = /\byou(?:'ve)? (kept|started|decided|began|chose|made|cut|trimmed|stopped|switched|rewrote|dropped|gave up|pared|figured|felt|wanted|installed|removed)\b/gi
const DEED_SYNONYMS: Record<string, string[]> = {
  trimmed: ['cut', 'trimmed', 'pared', 'stripped', 'removed'],
  cut: ['cut', 'trimmed', 'pared', 'stripped', 'removed'],
  removed: ['cut', 'trimmed', 'pared', 'stripped', 'removed'],
  dropped: ['cut', 'dropped', 'removed'],
  pared: ['pared', 'cut', 'trimmed'],
}
export function mindReading(script: ParsedVennScript, captures: string[] = []): string | null {
  const theirs = captures.join(' ').toLowerCase()
  for (const t of script.turns) {
    const m = t.line.match(MIND_READING)
    if (m) {
      // Hypothetical craft conditionals ("if the house only exists because you spent pages...") aren't mind-reading.
      const isHypotheticalBecause = /^because you$/i.test(m[0]) && /\bif\b[^.!?]*\bbecause you\b/i.test(t.line)
      if (!isHypotheticalBecause) return t.line.trim()
    }
    for (const dm of t.line.matchAll(DEEDS)) {
      const verb = dm[1].toLowerCase()
      // Causative "you made it move" isn't inventing a physical object they made.
      if (verb === 'made' && /\byou(?:'ve)? made (?:it|that|them)\b/i.test(t.line)) continue
      const alts = DEED_SYNONYMS[verb] ?? [verb]
      if (captures.length && !alts.some(v => theirs.includes(v))) return t.line.trim()
    }
  }
  return null
}

export function mindReadingNote(line: string): string {
  return `\n\nYOUR LAST DRAFT SAID WHAT THEY DID OR FELT: "${line.slice(0, 120)}". Only they can say that. If they wrote "I wonder" or "maybe", say "you wondered", never that they did it. Say what they wrote, and what the outside case shows. Same rules as above.`
}

export function stagedFightNote(line: string): string {
  return `\n\nYOUR LAST DRAFT STAGED AN ARGUMENT: "${line.slice(0, 120)}". Cut every "I disagree", "fair enough", "you win that". The hosts build on each other's lines instead. Same rules as above.`
}

/** Told to the redraft when it quoted words they never said. Pure. */
export function strayQuoteNote(quote: string): string {
  return `\n\nYOUR LAST DRAFT QUOTED WORDS THEY NEVER SAID: "${quote}". Quote only words copied exactly from THEIR OWN WORDS above, or paraphrase without quote marks. Same rules as above.`
}

const episodeText = (e: { title: string; summary: string | null }) => `${e.title}. ${e.summary ?? ''}`

const liveDeps = (maxTokens: number, past: PastEpisode[]): DraftDeps => ({
  draft: async (prompt, timeoutMs) => {
    try {
      return await generateText(prompt, { model: MODELS.FLASH, responseFormat: 'json', thinkingLevel: 'low', maxTokens, timeoutMs })
    } catch (primaryErr) {
      // Bulletproof fallback: if Helium hiccups or times out on a pram walk, fall back to Flash-Lite.
      console.warn('[venn-script] Primary model failed, falling back to Flash-Lite:', primaryErr instanceof Error ? primaryErr.message : primaryErr)
      return generateText(prompt, { model: MODELS.DEFAULT_CHAT, responseFormat: 'json', thinkingLevel: 'low', maxTokens, timeoutMs: Math.min(timeoutMs, 25_000) })
    }
  },
  check: checkFactSafely,
  repeats: async script => {
    if (!past.length) return null
    try {
      const [mine, ...theirs] = await batchGenerateEmbeddings([episodeText(script), ...past.map(episodeText)])
      return sameQuestionAs(theirs.map(v => cosineSimilarity(mine, v)), past)
    } catch {
      return null // a check that can't run never costs the episode
    }
  },
})

/** A repeat only gets a redraft while there's room for a whole new draft. */
const REDRAFT_ROOM_MS = 120_000

/**
 * Drafts until a script's outside fact checks out: the draft, one redraft
 * told why, then their own favourite as the lens. Throws only when no
 * readable script could be drafted, or nothing passed and time ran out.
 */
export async function draftCheckedScript(
  prompt: string,
  opts: {
    maxTurns: number; maxTokens: number; deadline: number; hasTaste: boolean; trace: string[]; past?: PastEpisode[]; book?: string | null; captures?: string[]
    /** Outside claims already checked on the web; a draft that copies one needn't be checked again. */
    known?: string[]
    /** A script shorter than this gets one redraft told to use its material. */
    minWords?: number
  },
  deps: DraftDeps = liveDeps(opts.maxTokens, opts.past ?? []),
): Promise<ParsedVennScript> {
  const { maxTurns, deadline, hasTaste, trace } = opts
  let note = ''
  let fails = 0
  let unreadable = 0
  let redraftedForRepeat = false
  let bookNote = ''
  let redraftedForQuote = false
  let toneRedrafts = 0
  let redraftedForLength = false
  let lastValid: ParsedVennScript | null = null

  while (unreadable < 2) {
    const left = deadline - Date.now()
    if (left < 50_000) break
    const raw = await deps.draft(prompt + note, Math.min(45_000, left - LEAVE_FOR_AUDIO_MS))
    const script = parseVennJson(raw, maxTurns)
    if (!script) {
      unreadable++
      trace.push(`script unreadable (${unreadable})`)
      continue
    }
    lastValid = script
    // A book episode must be about the picked book: one redraft, if there's time.
    if (opts.book && !bookNote && !namesBook(script, opts.book) && deadline - Date.now() > REDRAFT_ROOM_MS) {
      bookNote = wrongBookNote(opts.book)
      trace.push(`swapped the book "${opts.book}": redrafting`)
      note = bookNote
      continue
    }
    // A pattern episode may only quote what they actually said: one redraft, if there's time.
    if (opts.captures?.length && !redraftedForQuote) {
      const stray = strayQuote(script, opts.captures)
      if (stray && deadline - Date.now() > REDRAFT_ROOM_MS) {
        redraftedForQuote = true
        trace.push(`quoted words they never said (“${stray.slice(0, 50)}”): redrafting`)
        note = bookNote + strayQuoteNote(stray)
        continue
      }
    }
    // Scripted arguing gets at most one redraft, if there's time.
    if (toneRedrafts < 1) {
      const fight = stagedFight(script)
      const reads = fight ? null : mindReading(script, opts.captures)
      const fig = fight || reads ? null : strayFigure(script, [...script.outside_facts, ...(opts.known ?? []), ...(opts.captures ?? [])])
      if ((fight || reads || fig) && deadline - Date.now() > REDRAFT_ROOM_MS) {
        toneRedrafts++
        trace.push(`${fight ? 'staged argument' : reads ? 'read their mind' : 'unchecked figure'} (“${(fight ?? reads ?? fig)!.slice(0, 50)}”): redrafting`)
        note = bookNote + (fight ? stagedFightNote(fight) : reads ? mindReadingNote(reads) : strayFigureNote(fig!))
        continue
      }
    }
    // The same question as a past episode gets one redraft, if there's time.
    if (!redraftedForRepeat && deps.repeats && deadline - Date.now() > REDRAFT_ROOM_MS) {
      const like = await deps.repeats(script)
      if (like) {
        redraftedForRepeat = true
        trace.push(`same question as "${like}": redrafting`)
        note = bookNote + repeatedQuestionNote(like)
        continue
      }
    }
    // Too short for what it had to work with: one redraft, if there's time.
    if (opts.minWords && !redraftedForLength && scriptWords(script) < opts.minWords && deadline - Date.now() > REDRAFT_ROOM_MS) {
      redraftedForLength = true
      trace.push(`only ${scriptWords(script)} words (want ${opts.minWords}+): redrafting`)
      note = bookNote + tooShortNote(scriptWords(script), Math.round(opts.minWords * 1.2))
      continue
    }
    if (!script.outside_facts.length) {
      trace.push('lens: their own, nothing to check')
      return script
    }
    // Claims already checked on the web skip the second look; every other one is checked now, together.
    const toCheck = script.outside_facts.filter(f => !isChecked(f, opts.known ?? []))
    const budget = Math.min(CHECK_MS, deadline - Date.now() - LEAVE_FOR_AUDIO_MS)
    const checks = await Promise.all(toCheck.map(f => deps.check(f, budget)))
    toCheck.forEach((f, i) => trace.push(`fact ${checks[i].verdict}: ${f.slice(0, 80)}${checks[i].why ? ` (${checks[i].why})` : ''}`))
    const failed = checks.findIndex(c => c.verdict !== 'true')
    if (failed < 0) {
      // What the card shows is what was checked, not a looser summary.
      return { ...script, outside_lens: cutAtWord(script.outside_facts.join(' '), 300) }
    }
    fails++
    if (fails >= 2 && !hasTaste && !opts.known) break
    if (fails >= 3) break
    note = bookNote + (fails === 1 ? failedFactNote(toCheck[failed], checks[failed].why) : opts.known ? NO_OUTSIDE_NOTE : OWN_LENS_NOTE)
  }
  // Never fail a walk when we already have a clean, readable script and simply ran out of redraft budget.
  if (lastValid && fails === 0) {
    trace.push('shipping last valid script (budget reached)')
    return lastValid
  }
  throw new Error(
    fails > 0
      ? "Couldn't check the outside facts in time — try again in a moment."
      : 'Could not shape a clean script — try again in a moment.',
  )
}
