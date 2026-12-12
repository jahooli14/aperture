/**
 * The names a voice note is most likely to say and a transcriber is most
 * likely to mishear: their own project titles. Sent with each recording so
 * "Going Analogue" isn't written down as "going over log" (12 Dec 2026, a
 * note about the book that the book never saw).
 *
 * Pure. Active projects first (what they're making is what they talk about),
 * then the rest, newest touched first; capped so the form field stays small.
 */
export interface VocabProject {
  title?: string | null
  status?: string | null
  updated_at?: string | null
}

export const MAX_VOCAB_NAMES = 30
const MAX_NAME_CHARS = 60

export function voiceVocab(projects: readonly VocabProject[]): string[] {
  const rank = (p: VocabProject) => (p.status === 'active' ? 0 : p.status === 'dormant' ? 1 : 2)
  const sorted = [...projects].sort((a, b) =>
    rank(a) - rank(b) || String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')))
  const seen = new Set<string>()
  const out: string[] = []
  for (const p of sorted) {
    const name = (p.title ?? '').replace(/\s+/g, ' ').trim()
    if (name.length < 3 || name.length > MAX_NAME_CHARS) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(name)
    if (out.length >= MAX_VOCAB_NAMES) break
  }
  return out
}
