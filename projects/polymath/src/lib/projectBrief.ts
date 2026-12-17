/**
 * The project page's sit-down card, worked out once so each fact is said
 * once: where you are, what you've said since, what's next.
 *
 * Pure, so the rules can be tested without the page.
 */

/** Text the app wrote, not the person: the old close-out logged a ticked
 *  move as "Did: <move>. Done when <check>." and it was saved as if they'd
 *  said it. Never quote that back as their words. */
export function isOwnWords(text: string | null | undefined): text is string {
  if (!text) return false
  const t = text.trim()
  if (t.length < 25) return false // "Done." is an acknowledgement, not a note
  if (/^did:/i.test(t)) return false
  if (/\bdone when\b/i.test(t)) return false
  return true
}

export interface Dated { text: string; at: string }

/** One "where you are" line. The newest wins: your own last Update beats an
 *  older summary of your notes, and a summary beats an older Update. */
export function pickWhere(input: {
  summary?: { text: string; at: string | null } | null
  closeout?: { text: string | null; at: string | null } | null
}): { text: string; at: string | null; own: boolean } | null {
  const own = input.closeout && isOwnWords(input.closeout.text)
    ? { text: input.closeout.text!.trim(), at: input.closeout.at, own: true }
    : null
  const sum = input.summary?.text?.trim()
    ? { text: input.summary.text.trim(), at: input.summary.at, own: false }
    : null
  if (own && sum) {
    const o = own.at ? Date.parse(own.at) : 0
    const s = sum.at ? Date.parse(sum.at) : 0
    return o >= s ? own : sum
  }
  return own ?? sum
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()

/**
 * The same words, give or take tidying. An Update is saved as said, then
 * processing tidies the note ("page 3 out of 1_7" came back "17"), so an
 * exact match missed it and the one update showed twice on the page.
 */
export function sameWords(a: string, b: string): boolean {
  const wa = norm(a).split(' ').filter(Boolean)
  const wb = new Set(norm(b).split(' ').filter(Boolean))
  if (wa.length === 0 || wb.size === 0) return false
  const shared = new Set(wa.filter(w => wb.has(w))).size
  return shared / Math.min(new Set(wa).size, wb.size) >= 0.8
}

/** The Update box holds words the server already saved as the latest Update (a slow save that timed out, or an app closed mid-save). */
export function alreadySaved(boxText: string, lastSaved: unknown): boolean {
  const box = boxText.trim()
  if (!box || typeof lastSaved !== 'string' || !lastSaved.trim()) return false
  // Both ways round: the box must hold the whole saved update, not just
  // share a word with it. sameWords alone divides by the shorter side, so
  // one typed word ("the") matched and the box emptied mid-typing (17 Dec 2026).
  return sameWords(box, lastSaved) && sameWords(lastSaved, box)
    && Math.min(distinct(box), distinct(lastSaved)) / Math.max(distinct(box), distinct(lastSaved)) >= 0.8
}

const distinct = (s: string) => new Set(norm(s).split(' ').filter(Boolean)).size

/** An Update's note is saved a moment around the time it stamps, so allow this much. */
const SAME_SAVE_MS = 2 * 60 * 1000

/** Notes said after the "where you are" line, minus that line itself. */
export function sinceLastTime(updates: Dated[], whereAt: string | null, whereText: string | null): Dated[] {
  const cutoff = whereAt ? Date.parse(whereAt) : NaN
  return updates.filter(u => {
    if (whereText && sameWords(u.text, whereText)) return false
    if (Number.isNaN(cutoff)) return false
    return Date.parse(u.at) > cutoff + SAME_SAVE_MS
  })
}

const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'my', 'your', 'it', 'into', 'for', 'with', 'at', 'is', 'be', 'all', 'every', 'everything', 'this', 'that'])
const words = (s: string) => new Set(norm(s).split(' ').filter(w => w.length > 2 && !STOP.has(w)))

/** The move says what one of their own threads already says. On an ongoing
 *  project the thread is theirs and the move is the app's guess, so the
 *  move is the one that steps aside. */
export function moveRepeatsAThread(threads: string[], move: string | null): boolean {
  if (!move) return false
  const m = words(move)
  return threads.some(t => {
    const w = [...words(t)]
    if (w.length === 0) return false
    return w.filter(x => m.has(x)).length / w.length >= 0.6
  })
}

/** "Updates" rows arrive as "Title — body". The title is the app's
 *  summary of the body, so show the body: it's what was said. */
export function spokenPart(text: string): string {
  const i = text.indexOf(' — ')
  const body = i > 0 ? text.slice(i + 3).trim() : text.trim()
  return body.replace(/^spark response[,:]?\s*/i, '') || text.trim()
}

/**
 * The one thing noticed after their last Update (api/_lib/update-insight.ts),
 * only while that Update is still the one shown: an edit or a newer Update
 * retires it. Pure.
 */
export function noticedFor(metadata: unknown, lastWords: string | null | undefined): string | null {
  const n = (metadata as { update_insight?: { text?: unknown; for?: unknown } } | null | undefined)?.update_insight
  if (!n || typeof n.text !== 'string' || !n.text.trim() || typeof n.for !== 'string') return null
  if (!lastWords || !sameWords(n.for, lastWords)) return null
  // Checked on read too: a line kept before the no-number rule (13 Dec 2026)
  // still said "You finished chapter two today, after rewriting chapter one
  // earlier today" under the book: their words again, and wrong.
  if (!/\d/.test(n.text)) return null
  return n.text.trim()
}

/** The day a "Noticed" line was written, when that isn't today, so a line
 *  that says "today" is never read as today three days later. Pure. */
export function noticedOn(metadata: unknown, now: Date = new Date()): string | null {
  const at = (metadata as { update_insight?: { at?: unknown } } | null | undefined)?.update_insight?.at
  if (typeof at !== 'string') return null
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return null
  if (d.toDateString() === now.toDateString()) return null
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}
