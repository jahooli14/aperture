/**
 * Which notes are still finding their true thing (api/_lib/note-thread.ts),
 * and which found one they haven't opened yet. Gate, Priya: "I'll leave.
 * Nothing tells me it's ready." A quiet dot on Notes says so; opening the
 * note clears it. Kept in this browser only.
 */

const KEY = 'note-finds:v1'
/** Stop waiting on a note after this: the server gives up well before. */
export const WAIT_MS = 2 * 60 * 1000

export interface NoteFinds { waiting: Record<string, number>; landed: string[] }

const EMPTY: NoteFinds = { waiting: {}, landed: [] }

/** Pure: forget notes waited on too long. */
export function dropStale(f: NoteFinds, now: number): NoteFinds {
  const waiting = Object.fromEntries(Object.entries(f.waiting).filter(([, at]) => now - at < WAIT_MS))
  return { waiting, landed: f.landed }
}

/** Pure: a note's true thing has arrived. */
export function markLanded(f: NoteFinds, id: string): NoteFinds {
  const { [id]: _gone, ...waiting } = f.waiting
  return { waiting, landed: f.landed.includes(id) ? f.landed : [...f.landed, id].slice(-20) }
}

/** Pure: they opened it. */
export function markSeen(f: NoteFinds, id: string): NoteFinds {
  const { [id]: _gone, ...waiting } = f.waiting
  return { waiting, landed: f.landed.filter(x => x !== id) }
}

export function readFinds(): NoteFinds {
  try { return { ...EMPTY, ...(JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? {}) } } catch { return EMPTY }
}

export function writeFinds(f: NoteFinds): void {
  try { localStorage.setItem(KEY, JSON.stringify(f)) } catch { /* private window */ }
  window.dispatchEvent(new Event('note-finds-changed'))
}

export function waitForFind(id: string): void {
  const f = readFinds()
  writeFinds({ ...f, waiting: { ...f.waiting, [id]: Date.now() } })
}

export function seenFind(id: string): void {
  const f = readFinds()
  if (f.landed.includes(id) || f.waiting[id]) writeFinds(markSeen(f, id))
}
