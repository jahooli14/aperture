/**
 * Shared two-voice podcast script helpers: host names, spoken-line cleanup,
 * word-balanced TTS chunking, and transcript formatting.
 * Used by venn-prompt.ts, venn-script.ts, venn-podcast.ts, and walk-tts.ts.
 */

export const HOSTS = { A: 'Ana', B: 'Cal' } as const
export type Who = keyof typeof HOSTS

export interface WalkTurn { who: Who; line: string }

const WORDS = (s: string) => s.split(/\s+/).filter(Boolean).length

/** Spoken text only: no stage directions, markup, tags or "Ana:" prefixes. */
export function cleanLine(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]|\([^)]*\)|<[^>]*>|\*+/g, ' ')
    .replace(new RegExp(`^\\s*(${HOSTS.A}|${HOSTS.B}|A|B)\\s*:\\s*`, 'i'), '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Contiguous groups of turns, balanced by words, so each TTS call is about
 * a minute of audio and chunks can run concurrently inside the time limit.
 * Joined back in order afterwards.
 */
export function chunkTurns(turns: WalkTurn[], maxWords = 90): WalkTurn[][] {
  const out: WalkTurn[][] = []
  let cur: WalkTurn[] = []
  let n = 0
  for (const t of turns) {
    const w = WORDS(t.line)
    if (cur.length && n + w > maxWords) { out.push(cur); cur = []; n = 0 }
    cur.push(t)
    n += w
  }
  if (cur.length) out.push(cur)
  return out
}

/** The transcript one TTS call reads: "Ana: ...", one turn per line. */
export function ttsTranscript(turns: WalkTurn[]): string {
  return turns.map(t => `${HOSTS[t.who]}: ${t.line}`).join('\n')
}
