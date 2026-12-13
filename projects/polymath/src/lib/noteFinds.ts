/**
 * The dot on Notes: a note's true thing (api/_lib/note-thread.ts) landed
 * and hasn't been opened. The server keeps it (`sparks.shown_at` empty on
 * the note's first step), so it shows on every device; opening the note
 * clears it. Gate, Priya: "I'll leave. Nothing tells me it's ready."
 */

/** After a save, look again this often for this long: the find takes 10–25s. */
export const WAIT_EVERY_MS = 10_000
export const WAIT_FOR_MS = 90_000

/** Pure: which note Notes should open, the newest landed one, or none. */
export function noteToOpen(landed: string[]): string | null {
  return landed[0] ?? null
}

/** A note was just saved: start looking for its find. */
export function waitForFind(): void {
  window.dispatchEvent(new Event('note-find-wait'))
}

/** A note was just opened: look again so its dot goes. */
export function seenFind(): void {
  window.dispatchEvent(new Event('note-find-seen'))
}
