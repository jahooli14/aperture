import type { IndexEntry, Line, StoryIndex } from './types'

export type CallbackKind = 'person' | 'place' | 'thread'

export interface StoryCallback {
  kind: CallbackKind
  name: string
  note: string
  lastPosition: number
  ago: number
  isQuiet: boolean
  lastLine: {
    position: number
    body: string
    display_name: string
  } | null
}

/**
 * Surfaces earlier characters, places, and recurring threads from the story
 * index so writers can easily loop back to them while drafting.
 *
 * Strictly grounded: every item comes from the existing verified index and
 * points at the real line where it last appeared. Never invents suggestions.
 */
export function buildCallbacks(opts: {
  index: StoryIndex | null | undefined
  quietAfter?: number
  lines: Line[]
}): StoryCallback[] {
  const { index, quietAfter = 12, lines } = opts
  if (!index || lines.length === 0) return []

  const lastStoryPos = lines[lines.length - 1]?.position ?? 0
  const byPos = new Map(lines.map((l) => [l.position, l]))

  const tagged: { kind: CallbackKind; entry: IndexEntry }[] = [
    ...index.people.map((entry) => ({ kind: 'person' as const, entry })),
    ...index.threads.map((entry) => ({ kind: 'thread' as const, entry })),
    ...index.places.map((entry) => ({ kind: 'place' as const, entry })),
  ]

  const all: StoryCallback[] = []
  for (const { kind, entry } of tagged) {
    const lastPos = entry.trail?.last ?? entry.lines[entry.lines.length - 1] ?? 0
    if (lastPos <= 0) continue
    const ago = entry.trail?.ago ?? Math.max(0, lastStoryPos - lastPos)
    if (ago < 3) continue
    const found = byPos.get(lastPos) ?? null
    all.push({
      kind,
      name: entry.name,
      note: entry.note,
      lastPosition: lastPos,
      ago,
      isQuiet: ago >= quietAfter,
      lastLine: found
        ? { position: found.position, body: found.body, display_name: found.display_name }
        : null,
    })
  }

  // Longest-unseen first so forgotten characters & loose threads float to the top.
  all.sort((a, b) => b.ago - a.ago || a.name.localeCompare(b.name))
  return all
}
