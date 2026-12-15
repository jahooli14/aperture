/**
 * "One thing to carry" -- the daily item's four forms. Pure, no IO.
 *
 * The owner (Nov 2026): every take had become the same riddle, "You noted X.
 * In Y you... Does A, or B?". Live, scored 55%: "You spend weeks researching
 * comfortable shoes... In your dream book notes... Does physical comfort let
 * someone drift into deep sleep, or does it take an active escape?". So the
 * item now comes in one of four forms, and the opening that read a note
 * back is checked in code, not just asked for. Which form is the material's
 * call (see THE MAP below), never the day's.
 */

export const TAKE_FORMS = ['thought_experiment', 'constraint', 'fact', 'idea'] as const
export type TakeForm = (typeof TAKE_FORMS)[number]

/**
 * The forms a new take may be written in. "constraint" ("Try this") is
 * retired (Dec 2026): 11 shown, 0 answered, and the owner called it
 * forced; tied to a project it came out as homework ("cut the cleverest
 * piece of exposition from each scene"). Still read, so old ones show.
 */
export const DRAFT_FORMS = ['thought_experiment', 'fact', 'idea'] as const satisfies readonly TakeForm[]

/** The small label on the card. */
export const FORM_LABELS: Record<TakeForm, string> = {
  thought_experiment: 'A question',
  constraint: 'Try this',
  fact: 'A fact',
  idea: "An idea only you'd make",
}

/** What each form is, as the draft is told it. */
export const FORM_BRIEFS: Record<TakeForm, string> = {
  thought_experiment: 'a plain question about their thing that has no right answer, best as one sentence with no set-up. No "imagine", no "what if a man...", no invented scene, no "If your X..., which Y?"',
  constraint: 'a small exercise for one of their projects, doable on a walk in a few minutes, with one odd rule; only when it would help that project',
  fact: 'one true, astonishing fact from the world, told concretely, that turns out to be about one of their things; no question needed',
  idea: 'a project only they would make, from where two or three of their things meet; one sentence of what it is',
}

/** The model's answer, refused rather than guessed when it isn't one of the four. */
export function readForm(raw: unknown): TakeForm | undefined {
  if (typeof raw !== 'string') return undefined
  const k = raw.trim().toLowerCase().replace(/[\s-]+/g, '_')
  return (TAKE_FORMS as readonly string[]).includes(k) ? (k as TakeForm) : undefined
}

const DAY_MS = 86_400_000

/**
 * THE MAP (Dec 2026). The owner: "feels forced/random". The four forms used
 * to rotate one a day, so the draft was told "today is a constraint" and then
 * had to find something to hang one on -- live, "Walk past the next body of
 * water without looking down. Treat the tarmac as if you were gliding." The
 * form now comes second. What a take is built FROM is the other axis:
 *
 *   live       -- the project they're making now (the default)
 *   two_of_yours -- two things of theirs said apart, secretly one idea
 *   the_world  -- one of theirs plus a checked fact from outside
 *   long_ago   -- something said long ago, read against now
 *
 * The material picks the cell, never the calendar. Worked out in code from
 * the rows a take cites, so nothing the model says about itself is trusted.
 */
export const CARRY_SOURCES = ['live', 'two_of_yours', 'the_world', 'long_ago'] as const
export type CarrySource = (typeof CARRY_SOURCES)[number]

/** Older than this, a note is "long ago". */
export const LONG_AGO_DAYS = 300

type SourceRow = { kind: string; id: string; projectId?: string | null; at?: string }

export function touchesProject(rows: SourceRow[], projectId: string | null | undefined): boolean {
  return !!projectId && rows.some(r => (r.kind === 'project' && r.id === projectId) || r.projectId === projectId)
}

export function sourceOf(
  rows: SourceRow[], outside: string | null | undefined, liveId: string | null | undefined, now: Date,
): CarrySource {
  if (touchesProject(rows, liveId)) return 'live'
  if (outside && outside.trim()) return 'the_world'
  const old = rows.some(r => r.at && now.getTime() - new Date(r.at).getTime() > LONG_AGO_DAYS * DAY_MS)
  return old ? 'long_ago' : 'two_of_yours'
}

/**
 * Empty cells stay empty. "Try this" with no project behind it is a game for
 * its own sake -- the forced one. A constraint has to serve something they
 * make: a project row, or a note filed under one. Returns why not, or null.
 */
export function formMisfits(form: TakeForm | undefined, _rows: SourceRow[]): string | null {
  if (!form || (DRAFT_FORMS as readonly string[]).includes(form)) return null
  return 'a "try this": retired, 0 of 11 were answered'
}

/** Rank added to a take about the live project: the default cell. A take
 *  from elsewhere still leads when it is clearly better. */
export const LIVE_BONUS = 8

/**
 * The most that where a take is from (live, crossing, trifecta) can add.
 * A tie-breaker, not a head start: measured (Dec 2026), the full bonus let
 * a 58% take on the book lead over a 68% zebra fact. Four rank points is
 * about a 5-point gap in the card's percentage.
 */
export const MAX_LIFT = 4

/** What taps have said about each form (prompt_type_scores, keyed by form). */
export type FormStats = Partial<Record<TakeForm, { shown: number; hits: number }>>

/** A form is only marked down after this many showings with almost nothing back. */
export const FORM_MIN_SHOWN = 6
/** Hit rate under this, after FORM_MIN_SHOWN showings, marks a form down. */
export const FORM_MIN_RATE = 0.1
/** Rank taken off a take whose form keeps not landing. It can still win. */
export const COLD_FORM_PENALTY = 8

/** The person's own taps: a form shown plenty that never landed is marked
 *  down, not banned, so a strong one can still win its place back. Pure. */
export function formPenalty(form: TakeForm | undefined, stats: FormStats = {}): number {
  const st = form ? stats[form] : undefined
  if (!st || st.shown < FORM_MIN_SHOWN) return 0
  return st.hits / st.shown < FORM_MIN_RATE ? COLD_FORM_PENALTY : 0
}

/**
 * The riddle opening: a note read back at them. "You noted X", "You spend
 * weeks...", "In your dream book notes, you...". Any sentence that starts
 * "In your <thing>, you" counts too: it is the second half of the same
 * shape. Returns what matched, or null.
 */
const READ_BACK_OPENER = /^\s*["'“]?you(?:'ve| have)? (noted|note|wrote|write|said|mentioned|recorded|described|told|talked|spend|spent|keep|kept|called|compared|listed|saved)\b/i
const IN_YOUR_YOU = /(?:^|[.!?]\s+)in your [^.!?]{1,60}?,?\s+you\b/i

export function readsANoteBack(text: string): string | null {
  const m = READ_BACK_OPENER.exec(text)
  if (m) return `opens "you ${m[1]}"`
  if (IN_YOUR_YOU.test(text)) return 'a sentence opens "in your ..., you"'
  return null
}

/** The last question offers two answers it supplied: "..., or does it...?",
 *  "is it X or Y?". "Or not" is not a choice of two things. */
export function endsOnAChoice(text: string): boolean {
  const qs = text.split(/(?<=[.!?])\s+/).filter(s => s.includes('?'))
  const q = qs[qs.length - 1]
  return !!q && /\bor\b(?!\s+not\b)/i.test(q)
}

/**
 * Best first, always. After that, each next one prefers a form not shown
 * yet, only within `tolerance` of the best one left, so the bank isn't four
 * facts in a row. No form is ever pushed to the front by the day.
 */
export function varyForms<T>(
  ranked: T[], formOf: (t: T) => TakeForm | undefined, rankOf: (t: T) => number, tolerance: number,
): T[] {
  const left = [...ranked]
  const out: T[] = []
  const used = new Set<TakeForm | undefined>()
  while (left.length > 0) {
    const best = Math.max(...left.map(rankOf))
    const pick = out.length === 0
      ? left.reduce((a, t) => (rankOf(t) > rankOf(a) ? t : a), left[0])
      : left.find(t => rankOf(t) >= best - tolerance && formOf(t) && !used.has(formOf(t))) ?? left[0]
    out.push(pick)
    used.add(formOf(pick))
    left.splice(left.indexOf(pick), 1)
  }
  return out
}

/** The circles of their Venn a take draws on. */
export type Circle = 'project' | 'taste' | 'reading' | 'recent' | 'older'

/** A note is "recent" for this long. */
export const RECENT_DAYS = 45

export function circlesOf(
  rows: { kind: string; at?: string }[], now: Date,
): Set<Circle> {
  const out = new Set<Circle>()
  for (const r of rows) {
    if (r.kind === 'project') out.add('project')
    else if (r.kind === 'list_item') out.add('taste')
    else if (r.kind === 'article') out.add('reading')
    else {
      const t = r.at ? new Date(r.at).getTime() : NaN
      out.add(Number.isFinite(t) && now.getTime() - t <= RECENT_DAYS * DAY_MS ? 'recent' : 'older')
    }
  }
  return out
}

/** Rank taken off a take that sits in one circle only: still shown when
 *  nothing better exists, never first over one that crosses. */
export const ONE_CIRCLE_PENALTY = 4

/**
 * The formula (owner, 15 Dec 2026: "they are all forced… they shouldn't
 * always be a then b then c"). Live, nearly every take had become: a dated
 * fact, a bridge, then "If your <project>…, which…?" -- "In 1925, Hemingway
 * wrote… If Going Analogue cuts deeper…, which clue…?". Marked down, never
 * banned, so a strong one can still win. Pure.
 */
const YEAR_OPEN = /^\s*(?:in|by|back in|around)\s+(?:the\s+)?\d{3,4}s?\b/i
const IF_QUESTION = /^\s*(?:if|when|as|once|now that)\b[^?]*\?\s*$/i

export function isStacked(text: string): string | null {
  const sentences = text.trim().split(/(?<=[.!?])\s+/).filter(Boolean)
  if (sentences.length < 2) return null
  const last = sentences[sentences.length - 1]
  if (IF_QUESTION.test(last)) return 'set-up, then an "if…" question'
  if (YEAR_OPEN.test(sentences[0]) && sentences.length >= 3) return 'a dated fact, a bridge, then more'
  return null
}

/** Rank taken off a stacked take. As big as a cold form: something
 *  built differently leads unless the stacked one is clearly better. */
export const STACKED_PENALTY = 14
