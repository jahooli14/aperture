/**
 * The prompt that turns a voice recording into words. Pure, so the names
 * block can be tested.
 *
 * The client sends their own project titles (`src/lib/voiceVocab.ts`). The
 * route is unauthenticated, so the list is treated as untrusted text: only
 * short, plain names survive, never instructions.
 */

const MAX_NAMES = 30
const MAX_NAME_CHARS = 60

/** Parse the `vocab` form field (a JSON array of names). Bad input → []. */
export function readVocab(raw: unknown): string[] {
  const text = Array.isArray(raw) ? raw[0] : raw
  if (typeof text !== 'string' || text.length > 4000) return []
  let parsed: unknown
  try { parsed = JSON.parse(text) } catch { return [] }
  if (!Array.isArray(parsed)) return []
  const out: string[] = []
  for (const v of parsed) {
    if (typeof v !== 'string') continue
    const name = v.replace(/\s+/g, ' ').trim()
    if (name.length < 3 || name.length > MAX_NAME_CHARS) continue
    // Names only: letters, numbers and ordinary title punctuation.
    if (!/^[\p{L}\p{N} '’&,.:!?()\-–—/]+$/u.test(name)) continue
    if (!out.includes(name)) out.push(name)
    if (out.length >= MAX_NAMES) break
  }
  return out
}

export function transcribePrompt(names: readonly string[] = []): string {
  const namesBlock = names.length
    ? `\n- They often say the names of their own projects. If you hear something that sounds like one of these, write it exactly like this (for example "going over log" is "Going Analogue" if that's on the list). Only when it sounds like it; never add a name they didn't say:\n${names.map((n) => `  • ${n}`).join('\n')}`
    : ''
  return `Transcribe this voice recording word for word. It is one person talking to themselves, usually about their own projects.
- Write all of it, start to finish. Never stop early or summarise.
- Leave out filler sounds (um, uh, er) and false starts. Keep every real word, repeated or not.
- Add normal punctuation and paragraph breaks where they pause to change subject.
- Names, titles and jargon: use the spelling that makes sense in context.${namesBlock}
- If a stretch is silent or unclear, skip it. Never invent words.
Return only the transcript. No intro, no quotes, no notes.`
}
