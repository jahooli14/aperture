/**
 * Small rules for the Update loop on the client, kept pure so they can be
 * tested without a page: when their last Update really was, what they said
 * in the same sitting, and how the box keeps their words through a failed
 * or half-landed save.
 */

import { alreadySaved, sameWords, spokenPart, type Dated } from './projectBrief'

/** Updates this close together are one sitting (a thought, then "and just to be clear…"). */
export const SITTING_MS = 30 * 60 * 1000

/**
 * When their last Update was said. `last_active` moves on every touch (a
 * note's triage, a starred project, a piece added), so as the Update's time
 * it made "since then you said" swallow the very walk note that bumped it,
 * and dated the Update to the wrong day. The note itself knows. Pure.
 */
export function lastUpdateAt(updates: Dated[], closeout: string | null | undefined, fallback: string | null): string | null {
  const said = closeout?.trim()
  if (!said) return fallback
  const hit = updates
    .filter(u => sameWords(spokenPart(u.text), said) && sameWords(said, spokenPart(u.text)))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0]
  return hit?.at ?? fallback
}

/**
 * What they said just before their last Update, in the same sitting.
 * 10 Dec: the mix had "I've done mix eight, first long mix…" and, a minute
 * later, "And just to be clear, the art for each track is stuff I've already
 * made". The page showed only the second as where they are. Oldest first,
 * never the Update itself or a resend of it. Pure.
 */
export function sameSitting(updates: Dated[], lastAt: string | null, lastText: string | null | undefined): Dated[] {
  const end = lastAt ? Date.parse(lastAt) : NaN
  if (Number.isNaN(end) || !lastText?.trim()) return []
  const out: Dated[] = []
  let edge = end
  const older = updates
    .filter(u => Date.parse(u.at) < end - 1000)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  for (const u of older) {
    const t = Date.parse(u.at)
    if (edge - t > SITTING_MS) break
    edge = t
    const words = spokenPart(u.text)
    if (sameWords(words, lastText) || out.some(o => sameWords(o.text, words))) continue
    out.unshift({ text: words, at: u.at })
  }
  return out.slice(-2)
}

/**
 * The box without anything the server already has as their latest Update.
 * A save the phone gave up on often landed anyway. A failed save's words
 * are put back above whatever they'd started typing, so it goes paragraph
 * by paragraph: if that save landed after all, only its paragraph goes.
 * Pure.
 */
export function withoutSaved(box: string, lastSaved: unknown): string {
  const parts = box.split(/\n\s*\n/).filter(p => p.trim())
  // One block: all of it or none. Several: block by block, so a sentence
  // typed under landed words is never emptied along with them.
  if (parts.length < 2) return alreadySaved(box, lastSaved) ? '' : box
  const kept = parts.filter(p => !alreadySaved(p, lastSaved))
  return kept.length === parts.length ? box : kept.join('\n\n').trim()
}

/** Puts a failed save's words back without losing what they've typed since. Pure. */
export function restoreFailed(current: string, failed: string): string {
  const c = current.trim()
  const f = failed.trim()
  if (!f) return current
  if (!c) return f
  if (c.includes(f)) return current
  return `${f}\n\n${c}`
}
