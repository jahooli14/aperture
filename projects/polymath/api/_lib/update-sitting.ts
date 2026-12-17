/**
 * Updates said close together are one sitting. Pure, used by
 * project-update.ts.
 *
 * Two things it fixes, both seen on real updates:
 * - A corrected resend is not a second update. 12 Dec, the book: "on page 3
 *   out of 1_7", then 9s later the same words with "147". Both were saved,
 *   so the project had two notes for one update. The fix replaces the first
 *   note's words.
 * - An add-on is read with what it adds to. 10 Dec, the mix: "I've done mix
 *   eight…", then a minute later "And just to be clear, the art for each
 *   track is stuff I've already made". Read alone, the add-on gave the move
 *   writer and "Noticed" nothing to go on, and the first update was invisible
 *   to both (a resend inside 30 minutes isn't an "earlier" update).
 */

/** Updates closer together than this are one sitting. */
export const SITTING_MS = 30 * 60 * 1000

const words = (t: string): Set<string> =>
  new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean))

/**
 * The same update said again with a word or number fixed: nearly all the
 * same words, and long enough that a match means something. Two short,
 * different updates ("finished chapter 3" / "finished chapter 4") are not
 * one. Pure.
 */
export function isCorrectedResend(earlier: string | null | undefined, now: string): boolean {
  if (!earlier) return false
  const a = words(earlier)
  const b = words(now)
  if (a.size < 8 || b.size < 8) return false
  let shared = 0
  for (const w of a) if (b.has(w)) shared++
  return shared / Math.max(a.size, b.size) >= 0.85
}

export interface SaidBefore { text: string; at: string }

/**
 * What they said in this sitting before `now`, oldest first: notes filed under
 * the project, each within SITTING_MS of the next, skipping any the new words
 * correct. At most two. Pure.
 */
export function earlierInSitting(notes: SaidBefore[], now: string, said: string): SaidBefore[] {
  let edge = Date.parse(now)
  if (!Number.isFinite(edge)) return []
  const out: SaidBefore[] = []
  const newestFirst = [...notes].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  for (const n of newestFirst) {
    const t = Date.parse(n.at)
    if (!Number.isFinite(t) || t > edge) continue
    if (edge - t > SITTING_MS) break
    edge = t
    const text = n.text.trim()
    if (!text || isCorrectedResend(text, said) || text.toLowerCase() === said.toLowerCase()) continue
    out.unshift({ text, at: n.at })
  }
  return out.slice(-2)
}

/** Their words for this sitting, for the readers (the move, "Noticed"). Never stored. Pure. */
export function sittingWords(before: SaidBefore[], said: string, maxChars = 2000): string {
  const all = [...before.map(b => b.text), said].join(' ')
  return all.length <= maxChars ? all : all.slice(all.length - maxChars)
}

export interface UpdateNote { id: string; orig_transcript: string | null }

/**
 * Which Update note an edit of "where you are" is fixing, newest first in
 * `notes`. The words on screen say which: an Update still saving has its
 * note already, so "the newest" was the new one, and the fix to the old
 * words landed on it. Falls back to the newest when nothing matches. Pure.
 */
export function noteToEdit(notes: UpdateNote[], was: string | null | undefined): { id: string; newest: boolean } | null {
  if (!notes.length) return null
  const k = (t: string) => t.replace(/\s+/g, ' ').trim().toLowerCase()
  if (was?.trim()) {
    const i = notes.findIndex(n => n.orig_transcript != null && (k(n.orig_transcript) === k(was) || isCorrectedResend(n.orig_transcript, was)))
    if (i >= 0) return { id: notes[i].id, newest: i === 0 }
  }
  return { id: notes[0].id, newest: true }
}
