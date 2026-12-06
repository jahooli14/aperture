/**
 * What one piece of a project is called ("mix", "painting"), and the next
 * one's name ("Mix 8"). Something you keep at has no finish line, but each
 * piece does: mix 8 recorded is a finished thing. Pure; tested.
 */

function text(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim().toLowerCase() : undefined
}

/** `metadata.cycle.unit` first (set when a project repeats), else
 *  `metadata.output_unit` (set when it was shaped as something to keep at). */
export function pieceUnit(metadata: unknown): string | undefined {
  const m = (metadata ?? {}) as { cycle?: { unit?: unknown }; output_unit?: unknown }
  return text(m.cycle?.unit) ?? text(m.output_unit)
}

/** "Mix 8": one past what's on the shelf or counted done, whichever is more.
 *  Null when nothing says how many there have been (no guessed number). */
export function nextPieceLabel(unit: string, onShelf: number | null, metadata?: unknown): string | null {
  const done = (metadata as { cycle?: { done?: unknown } } | undefined)?.cycle?.done
  const counted = typeof done === 'number' && done >= 0 ? done : null
  if (onShelf === null && counted === null) return null
  const n = Math.max(onShelf ?? 0, counted ?? 0) + 1
  return `${unit.charAt(0).toUpperCase()}${unit.slice(1)} ${n}`
}
