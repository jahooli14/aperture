/**
 * Keep one signed URL per stored file until it nearly expires.
 *
 * Private photos (pieces made, covers) are read through Supabase signed
 * URLs. Every API read signs them again, and each new token is a new URL,
 * so the browser treated a photo it downloaded a minute ago as a new file
 * and fetched it in full. Reusing the URL we already hold for the same
 * bucket/path lets the browser's own cache answer instead.
 *
 * Only safe for paths whose contents never change under them. Pieces and
 * note photos get a fresh path on every upload. A cover is rewritten in
 * place, so its regenerate path calls rememberSignedUrl to replace the entry.
 */

const STORE_KEY = 'signed-urls:v1'
/** Stop reusing a URL this long before its token runs out. */
const MARGIN_MS = 15 * 60 * 1000
const MAX_ENTRIES = 400

interface Entry { url: string; exp: number }
type Store = Record<string, Entry>

let memory: Store | null = null

function read(): Store {
  if (memory) return memory
  try { memory = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Store } catch { memory = {} }
  return memory ?? {}
}

function write(store: Store) {
  memory = store
  try {
    const keys = Object.keys(store)
    if (keys.length > MAX_ENTRIES) {
      // Keep the ones with the most life left.
      keys.sort((a, b) => store[a].exp - store[b].exp).slice(0, keys.length - MAX_ENTRIES).forEach(k => { delete store[k] })
    }
    localStorage.setItem(STORE_KEY, JSON.stringify(store))
  } catch { /* private window or full: the in-memory copy still works */ }
}

/** bucket/path and expiry (ms) of a Supabase signed URL, or null for any other URL. */
export function parseSignedUrl(url: string): { key: string; exp: number } | null {
  const m = /\/storage\/v1\/object\/sign\/([^?]+)\?(?:.*&)?token=([^&#]+)/.exec(url)
  if (!m) return null
  const payload = m[2].split('.')[1]
  if (!payload) return null
  try {
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number }
    if (typeof json.exp !== 'number') return null
    return { key: decodeURIComponent(m[1]), exp: json.exp * 1000 }
  } catch {
    return null
  }
}

/** The URL to show for this file: the one already held if it has life left, else this one. */
export function stableSignedUrl(url: string, now = Date.now()): string {
  const parsed = parseSignedUrl(url)
  if (!parsed) return url
  const store = read()
  const held = store[parsed.key]
  if (held && held.exp - MARGIN_MS > now) return held.url
  if (parsed.exp - MARGIN_MS > now) write({ ...store, [parsed.key]: { url, exp: parsed.exp } })
  return url
}

/** Replace the held URL for this file (its contents changed). */
export function rememberSignedUrl(url: string): void {
  const parsed = parseSignedUrl(url)
  if (!parsed) return
  write({ ...read(), [parsed.key]: { url, exp: parsed.exp } })
}

/** True while a signed URL still has life left (other URLs always count as live). */
export function signedUrlLive(url: string, now = Date.now()): boolean {
  const parsed = parseSignedUrl(url)
  return !parsed || parsed.exp - MARGIN_MS > now
}

/** Every signed URL anywhere in an API response, swapped for the held one. */
export function stableSignedUrlsIn<T>(data: T): T {
  if (typeof data === 'string') return stableSignedUrl(data) as unknown as T
  if (Array.isArray(data)) return data.map(v => stableSignedUrlsIn(v)) as unknown as T
  if (data && typeof data === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(data as Record<string, unknown>)) out[k] = stableSignedUrlsIn(v)
    return out as T
  }
  return data
}

/** For tests. */
export function resetSignedUrlCache(): void {
  memory = null
  try { localStorage.removeItem(STORE_KEY) } catch { /* ignore */ }
}
