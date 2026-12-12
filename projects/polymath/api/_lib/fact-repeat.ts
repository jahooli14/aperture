/**
 * The same fact, shown twice.
 *
 * Live (6 Dec 2026), one "go further" thread: Hilma af Klint's sealed
 * canvases, Malevich's X-rayed Black Square, then af Klint again and the
 * X-ray again, one press apart. And the 11 Dec restock banked Norman
 * Wilkinson's 1917 dazzle ships, five days after the owner had seen and
 * answered the same fact. The echo check (spark-echo.ts) only looks at the
 * last six rows' claims, and a thread writes six rows in a minute.
 *
 * A repeat is the same named thing AND the same story about it: two shared
 * names or years, plus two shared subject words. "Malevich hung the Black
 * Square in the icon corner" after "X-rays of Malevich's Black Square found
 * two paintings under it" shares the names but not the story, so it passes:
 * a thread may stay on one painting, it just can't say the same thing again.
 *
 * Pure except the fetch at the bottom.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { motifWords } from './spark-echo.js'

/** How far back a shown fact counts. A month: long enough that a banked
 *  take can't bring back last week's fact, short enough to let it return. */
export const SHOWN_LOOKBACK_DAYS = 30

/** Capitalised words that start clauses or are just grammar, not names. */
const NOT_NAMES = new Set([
  'the', 'a', 'an', 'in', 'on', 'at', 'by', 'for', 'of', 'and', 'but', 'or',
  'his', 'her', 'their', 'its', 'this', 'that', 'these', 'those', 'when',
  'after', 'before', 'during', 'while', 'your', 'you', 'it', 'he', 'she',
  'they', 'we', 'i', 'if', 'what', 'which', 'who', 'how', 'why', 'one',
])

/** Names (capitalised words, a sentence's first only when the name runs on) and years, lowercased. */
export function factKeys(text: string): Set<string> {
  const keys = new Set<string>()
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const words = sentence.split(/\s+/)
    words.forEach((raw, i) => {
      const w = raw.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '').replace(/'s$/, '')
      if (/^(1[0-9]|20)\d\d$/.test(w)) { keys.add(w); return }
      if (w.length < 3 || !/^[A-Z]/.test(w)) return
      // A sentence's first word is only a name when the name runs on:
      // "Hilma af Klint", "Norman Wilkinson".
      if (i === 0 && !/^([A-Z]|(af|de|da|di|du|la|le|van|von)$)/.test(words[1] ?? '')) return
      const lower = w.toLowerCase()
      if (!NOT_NAMES.has(lower)) keys.add(lower)
    })
  }
  return keys
}

/** Subject words that aren't names: what the fact says about them. */
function storyWords(text: string, keys: Set<string>): Set<string> {
  return new Set(motifWords(text).filter(w => !keys.has(w) && !keys.has(`${w}s`)))
}

/** Does `candidate` tell a fact one of `shown` already told? */
export function repeatsAFact(candidate: string, shown: string[]): boolean {
  const keys = factKeys(candidate)
  if (keys.size < 2) return false
  const story = storyWords(candidate, keys)
  return shown.some(text => {
    const theirKeys = factKeys(text)
    let names = 0
    for (const k of keys) if (theirKeys.has(k)) names++
    if (names < 2) return false
    let words = 0
    for (const w of storyWords(text, theirKeys)) if (story.has(w)) words++
    return words >= 2
  })
}

/** Every take shown in the last month. Empty on any failure: a check that
 *  can't read the history lets the take through rather than starving it. */
export async function fetchShownSparkTexts(
  supabase: SupabaseClient, userId: string, days: number = SHOWN_LOOKBACK_DAYS,
): Promise<string[]> {
  try {
    const cutoff = new Date(Date.now() - days * 86_400_000).toISOString()
    const { data, error } = await supabase
      .from('sparks')
      .select('text')
      .eq('user_id', userId)
      .eq('type', 'mull')
      .gte('shown_at', cutoff)
      .order('shown_at', { ascending: false })
      .limit(80)
    if (error || !data) return []
    return (data as { text?: unknown }[])
      .map(s => s.text)
      .filter((t): t is string => typeof t === 'string' && t.length > 0)
  } catch {
    return []
  }
}
