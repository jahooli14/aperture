/**
 * A voice note's body must start with what they said, not with a title.
 *
 * Processing hands the model the app-written title and the transcript, and
 * the model often opens the cleaned body with that title: "Simplifying
 * artificial intelligence through intellectual humility - All the people are
 * scared of AI…". Measured 12 Dec 2026: 31 of 83 voice notes stored like that,
 * and the body is what takes, threads and the podcast quote as their own
 * words. The old `stripEchoedTitle` only caught a quoted title.
 *
 * The test: the text after the first separator starts with the same words as
 * the raw transcript, and the body itself doesn't. Then the opener can't be
 * theirs. Pure; `orig_transcript` is never rewritten, so this is always
 * checkable after the fact.
 */

import { stripEchoedTitle } from './schemas.js'

const FILLER = new Set(['um', 'uh', 'erm', 'er', 'so', 'like', 'well', 'oh', 'okay', 'ok'])
const COMPARE_WORDS = 3
const MAX_OPENER = 140

/** First few real words, lowercased, filler and stutters dropped. */
export function leadWords(text: string, n = COMPARE_WORDS): string[] {
  const out: string[] = []
  for (const raw of text.toLowerCase().split(/\s+/)) {
    const w = raw.replace(/[^\p{L}\p{N}']/gu, '')
    if (!w || FILLER.has(w)) continue
    if (out[out.length - 1] === w) continue
    out.push(w)
    if (out.length >= n) break
  }
  return out
}

const same = (a: string[], b: string[]) => a.length > 0 && a.length === b.length && a.every((w, i) => w === b[i])

/**
 * The body without an app-written opener. With no transcript only a quoted
 * opener is stripped (the old rule), since there is nothing to check against.
 */
export function stripTitleEcho(body: string, transcript?: string | null): string {
  if (!body) return body
  const quoted = body.match(/^\s*["“]([^"”]{4,120})["”]\s*[-–—:]\s*(\S[\s\S]*)$/)
  if (!transcript?.trim()) return quoted ? quoted[2].trim() : body

  const spoken = leadWords(transcript)
  if (spoken.length === 0 || same(leadWords(body), spoken)) return body

  const sep = /\s[-–—]\s|:\s/g
  let m: RegExpExecArray | null
  while ((m = sep.exec(body)) && m.index <= MAX_OPENER) {
    const rest = body.slice(m.index + m[0].length).trim()
    if (same(leadWords(rest), spoken)) return rest
  }
  return body
}
