/**
 * The pure half of a project's space: turning the notes filed under a
 * project into what its page shows (their words, their photos, the links in
 * them). Tested on its own (project-space-ops.test.ts); project-space.ts
 * does the IO.
 */

export interface SpaceLink { url: string; title?: string; domain: string }

export interface SpaceNote {
  id: string
  /** Their words, with the links taken out (each link gets its own card). */
  text: string
  at: string
  images: string[]
  links: SpaceLink[]
  /** Said out loud rather than typed. */
  voice: boolean
  /** Saved by Update (project-update.ts). The newest one already shows as "where you are". */
  update?: true
}

/** project-update.ts names every Update's note this way. */
export const UPDATE_ID_PREFIX = 'update_'

/** A photo added from the project page with no words of its own. */
export const PHOTO_ONLY_BODY = '(photo)'

const URL_RE = /https?:\/\/[^\s<>"')\]]+/gi
const TRAILING = /[.,;:!?]+$/

/** Every https link in a piece of text, cleaned of trailing punctuation, in order, once each. */
export function extractLinks(text: string | null | undefined): string[] {
  if (!text) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of text.match(URL_RE) ?? []) {
    const url = raw.replace(TRAILING, '')
    if (!url.startsWith('https://')) continue
    try { new URL(url) } catch { continue }
    if (seen.has(url)) continue
    seen.add(url)
    out.push(url)
  }
  return out
}

/** "www.bbc.co.uk/news/x" -> "bbc.co.uk". Empty for something that isn't a URL. */
export function domainOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' }
}

/** The note's text with its links removed and the photo placeholder dropped. */
export function wordsOf(body: string | null | undefined): string {
  const text = (body ?? '').replace(URL_RE, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  return text === PHOTO_ONLY_BODY ? '' : text
}

export interface MemoryRow {
  id: string
  body?: string | null
  orig_transcript?: string | null
  audiopen_id?: string | null
  image_urls?: string[] | null
  source_reference?: unknown
  created_at: string
}

/** One memory as the page shows it. The link the note was saved for keeps the page title it was saved with. */
export function toSpaceNote(m: MemoryRow): SpaceNote {
  const ref = (m.source_reference && typeof m.source_reference === 'object') ? m.source_reference as { url?: unknown; title?: unknown } : null
  const refUrl = typeof ref?.url === 'string' && ref.url.startsWith('https://') ? ref.url : null
  const refTitle = typeof ref?.title === 'string' && ref.title.trim() ? ref.title.trim() : undefined
  const urls = extractLinks(m.body)
  if (refUrl && !urls.includes(refUrl)) urls.unshift(refUrl)
  return {
    id: m.id,
    text: wordsOf(m.body),
    at: m.created_at,
    images: (m.image_urls ?? []).filter(u => typeof u === 'string' && u.length > 0),
    links: urls.map(url => ({ url, domain: domainOf(url), ...(url === refUrl && refTitle ? { title: refTitle } : {}) })),
    voice: !!m.orig_transcript,
    ...(typeof m.audiopen_id === 'string' && m.audiopen_id.startsWith(UPDATE_ID_PREFIX) ? { update: true as const } : {}),
  }
}

/** One list from the three ways a note gets filed under a project: once each, newest first, nothing empty. */
export function mergeNotes(...lists: MemoryRow[][]): SpaceNote[] {
  const byId = new Map<string, MemoryRow>()
  for (const list of lists) for (const m of list) if (m?.id && !byId.has(m.id)) byId.set(m.id, m)
  return [...byId.values()]
    .map(toSpaceNote)
    .filter(n => n.text || n.images.length || n.links.length)
    .sort((a, b) => b.at.localeCompare(a.at))
}
