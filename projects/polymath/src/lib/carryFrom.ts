/**
 * The "why" line on the one thing to carry: what it was built from, in the
 * titles of their own things. Without it a good take reads as random
 * (owner, Dec 2026: "feels a bit forced/random"). Pure.
 *
 * Projects are named as they are; a note or list item is quoted, so it
 * reads as something they said or picked. The project already shown in the
 * card's header isn't repeated.
 */
const MAX_TITLE = 38
const MAX_PARTS = 3

const clip = (t: string) => (t.length > MAX_TITLE ? `${t.slice(0, MAX_TITLE - 1).trimEnd()}…` : t)

const STOP = new Set(['the', 'and', 'with', 'from', 'that', 'this', 'for', 'about', 'what', 'when', 'into', 'your'])
const words = (t: string) => (t.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter(w => !STOP.has(w)).map(w => w.replace(/(ing|es|s)$/, ''))

/** A later source that shares no word with the take reads as a made-up link
 *  ("Dazzle paint never hid a ship" + "The Rings of Saturn"), so it is left
 *  out. The first source is always kept: it is what the take began from. */
function mentioned(title: string, take: string | null | undefined): boolean {
  if (!take) return true
  const t = new Set(words(take))
  return words(title).some(w => t.has(w))
}

export function carryFromLine(
  sources: { kind: string; title: string }[] | null | undefined,
  headerProject?: string | null,
  take?: string | null,
): string | null {
  const parts: string[] = []
  const seen = new Set<string>()
  for (const s of sources ?? []) {
    if (s.kind === 'link') continue
    const title = (s.title ?? '').replace(/\s+/g, ' ').trim()
    const key = title.toLowerCase()
    if (!title || seen.has(key)) continue
    seen.add(key)
    if (headerProject && key === headerProject.trim().toLowerCase()) continue
    if (parts.length > 0 && !mentioned(title, take)) continue
    parts.push(s.kind === 'project' ? clip(title) : `“${clip(title)}”`)
    if (parts.length >= MAX_PARTS) break
  }
  if (parts.length === 0) return null
  return `From ${parts.join(' + ')}`
}
