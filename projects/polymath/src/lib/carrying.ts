/** Which take they chose to carry from the full-screen view (localStorage). */
const CARRY_KEY = 'theseus-carrying'
const FOUR_HOURS_MS = 4 * 60 * 60 * 1000

interface CarryingEntry {
  id: string
  carriedAt: number | null
}

function readCarrying(): CarryingEntry | null {
  try {
    const raw = localStorage.getItem(CARRY_KEY)
    if (!raw) return null
    try {
      const parsed = JSON.parse(raw) as unknown
      if (
        parsed &&
        typeof parsed === 'object' &&
        typeof (parsed as { id?: unknown }).id === 'string' &&
        (parsed as { id: string }).id.length > 0
      ) {
        const carriedAt = (parsed as { carriedAt?: unknown }).carriedAt
        return {
          id: (parsed as { id: string }).id,
          carriedAt: typeof carriedAt === 'number' && Number.isFinite(carriedAt) ? carriedAt : null,
        }
      }
    } catch {
      // Backwards-compatible: older builds stored a plain string ID.
    }
    return { id: raw, carriedAt: null }
  } catch {
    return null
  }
}

function startOfLocalDay(ts: number): number {
  const d = new Date(ts)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

export function getCarrying(): string | null {
  return readCarrying()?.id ?? null
}

export function setCarrying(id: string | null, now = Date.now()): void {
  try {
    if (id) {
      localStorage.setItem(CARRY_KEY, JSON.stringify({ id, carriedAt: now }))
    } else {
      localStorage.removeItem(CARRY_KEY)
    }
  } catch {
    /* private window */
  }
}

/** True when this take was carried ≥ 4 hours ago or on a previous local calendar day. */
export function isCarriedFromEarlier(id: string, now = Date.now()): boolean {
  const entry = readCarrying()
  if (!entry || entry.id !== id || entry.carriedAt === null) return false
  if (now - entry.carriedAt >= FOUR_HOURS_MS) return true
  return startOfLocalDay(entry.carriedAt) < startOfLocalDay(now)
}
