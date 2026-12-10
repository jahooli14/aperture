/**
 * Where an episode's one thing to try lands. Pure + tested.
 *
 * Why: the owner made four episodes in three days (7–9 Dec 2026) while no
 * project got a note. Only one of the four takeaways touched something they
 * were making ("write three sentences of chapter two"); the rest were for
 * nobody ("play a track and refuse to attach any cover art"). Three of four
 * also asked the same question in new words (why every project gets an
 * archive / a container / an audience). So: the takeaway is tried on one
 * project they're making now, the episode remembers which, and every past
 * episode's question is handed back so it isn't asked again.
 */

export interface MakingProject {
  id: string
  title: string
  description: string
  /** Their own last words on it: an Update, or a move their words started. */
  lastSaid: string | null
  /** "27 made, latest 29 Nov" when it makes pieces. */
  made: string | null
}

const OWN_MOVE_FROM = ['closeout', 'reshape', 'answer', 'user']

/** Strips the app's "Done when …" tail from a move. */
function stripDoneWhen(text: string): string {
  return text.replace(/\s*Done when[\s\S]*$/i, '').trim()
}

/** Their own last words on a project, never app-written text. */
export function lastSaid(lastCloseout: string | null | undefined, metadata: Record<string, unknown> | null | undefined): string | null {
  const said = (lastCloseout ?? '').trim()
  if (said) return said.slice(0, 200)
  const move = (metadata?.next_move ?? null) as { text?: unknown; from?: unknown } | null
  if (move && typeof move.text === 'string' && OWN_MOVE_FROM.includes(String(move.from ?? ''))) {
    const text = stripDoneWhen(move.text)
    return text ? text.slice(0, 200) : null
  }
  return null
}

/** "27 made, latest 29 Nov". Null with nothing made. */
export function madeLine(count: number, latest: string | null): string | null {
  if (count <= 0) return null
  if (!latest) return `${count} made`
  const d = new Date(latest)
  if (Number.isNaN(d.getTime())) return `${count} made`
  const when = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return `${count} made, latest ${when}`
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/**
 * The project the takeaway names, matched to a real one. The model is asked
 * for the exact title; a near miss ("Going Analogue novel") still matches
 * when exactly one title is inside it or it's inside exactly one title.
 */
export function matchCarryProject(name: string | null | undefined, projects: { id: string; title: string }[]): string | null {
  const n = norm(name ?? '')
  if (!n) return null
  const exact = projects.find(p => norm(p.title) === n)
  if (exact) return exact.id
  const near = projects.filter(p => {
    const t = norm(p.title)
    return t.length >= 4 && (n.includes(t) || t.includes(n))
  })
  return near.length === 1 ? near[0].id : null
}

/** The block of what they're making now, for the prompt. */
export function makingBlock(making: MakingProject[]): string {
  return making
    .map(p => {
      const bits = [`- ${p.title}`]
      if (p.description) bits.push(`: ${p.description}`)
      if (p.made) bits.push(` | ${p.made}`)
      if (p.lastSaid) bits.push(` | their last words on it: "${p.lastSaid}"`)
      return bits.join('')
    })
    .join('\n')
}
