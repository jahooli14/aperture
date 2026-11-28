/**
 * "One thing to carry" -- the daily item's four forms. Pure, no IO.
 *
 * The owner (Nov 2026): every take had become the same riddle, "You noted X.
 * In Y you... Does A, or B?". Live, scored 55%: "You spend weeks researching
 * comfortable shoes... In your dream book notes... Does physical comfort let
 * someone drift into deep sleep, or does it take an active escape?". So the
 * item now comes in one of four forms, rotating day by day, and the opening
 * that read a note back is checked in code, not just asked for.
 */

export const TAKE_FORMS = ['thought_experiment', 'constraint', 'fact', 'idea'] as const
export type TakeForm = (typeof TAKE_FORMS)[number]

/** The small label on the card. */
export const FORM_LABELS: Record<TakeForm, string> = {
  thought_experiment: 'A thought experiment',
  constraint: 'Try this',
  fact: 'A fact',
  idea: "An idea only you'd make",
}

/** What each form is, as the draft is told it. */
export const FORM_BRIEFS: Record<TakeForm, string> = {
  thought_experiment: 'a "what if" about one of their own things, ending on a question with no right answer',
  constraint: 'a small exercise for the mind, doable on a walk in a few minutes, with one odd rule',
  fact: 'one true, well-known fact from the world that opens up one of their things; no question needed',
  idea: 'a project only they would make, from where two or three of their things meet; one sentence of what it is',
}

/** The model's answer, refused rather than guessed when it isn't one of the four. */
export function readForm(raw: unknown): TakeForm | undefined {
  if (typeof raw !== 'string') return undefined
  const k = raw.trim().toLowerCase().replace(/[\s-]+/g, '_')
  return (TAKE_FORMS as readonly string[]).includes(k) ? (k as TakeForm) : undefined
}

const DAY_MS = 86_400_000

/** Today's lead form: the four in turn, one a day, nothing stored. */
export function leadFormFor(now: Date): TakeForm {
  const day = Math.floor(now.getTime() / DAY_MS)
  return TAKE_FORMS[((day % 4) + 4) % 4]
}

/** What taps have said about each form (prompt_type_scores, keyed by form). */
export type FormStats = Partial<Record<TakeForm, { shown: number; hits: number }>>

/** A form is only set aside after this many showings with almost nothing back. */
export const FORM_MIN_SHOWN = 6
/** Hit rate under this, after FORM_MIN_SHOWN showings, sets a form aside for the lead. */
export const FORM_MIN_RATE = 0.1

/**
 * Today's lead form, rotating as before, except a form that has been shown
 * plenty and never landed is skipped for the lead (it is still asked for
 * lower down, so it can win back its place). If every form has been set
 * aside, the plain rotation stands. Pure; the stats are the person's own taps.
 */
export function chooseLeadForm(now: Date, stats: FormStats = {}): TakeForm {
  const rotation = leadFormFor(now)
  const start = TAKE_FORMS.indexOf(rotation)
  for (let k = 0; k < TAKE_FORMS.length; k++) {
    const f = TAKE_FORMS[(start + k) % TAKE_FORMS.length]
    const st = stats[f]
    if (!st || st.shown < FORM_MIN_SHOWN || st.hits / st.shown >= FORM_MIN_RATE) return f
  }
  return rotation
}

/** The forms each parallel draft is asked for, starting from today's lead,
 *  so every form is asked for and the lead is asked for first. */
export function formSpread(lead: TakeForm, calls: number, perCall: number): TakeForm[][] {
  const start = TAKE_FORMS.indexOf(lead)
  const out: TakeForm[][] = []
  for (let c = 0; c < calls; c++) {
    const forms: TakeForm[] = []
    for (let k = 0; k < perCall; k++) forms.push(TAKE_FORMS[(start + c + k) % 4])
    out.push(forms)
  }
  return out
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
 * Lead with today's form, then vary it. The lead-form take only goes first
 * if it ranks within `tolerance` of whatever was first: rotation never
 * buries a much better one. After that, each next one prefers a form not
 * shown yet, again only within `tolerance` of the best one left.
 */
export function orderByForm<T>(
  ranked: T[], formOf: (t: T) => TakeForm | undefined, lead: TakeForm,
  rankOf: (t: T) => number, tolerance: number,
): T[] {
  const left = [...ranked]
  const out: T[] = []
  const used = new Set<TakeForm | undefined>()
  while (left.length > 0) {
    const best = Math.max(...left.map(rankOf))
    const want = (t: T) => rankOf(t) >= best - tolerance
    const pick = out.length === 0
      ? left.find(t => formOf(t) === lead && rankOf(t) >= rankOf(left[0]) - tolerance) ?? left[0]
      : left.find(t => want(t) && formOf(t) && !used.has(formOf(t))) ?? left[0]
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
export const ONE_CIRCLE_PENALTY = 10
