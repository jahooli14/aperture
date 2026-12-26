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

export interface CommitmentProject {
  id: string
  is_priority?: boolean | null
  metadata?: Record<string, unknown> | null
}

/**
 * Overarching Commitment Integrity rule:
 * - A project is actively being made iff its stage is 'active' AND it is not
 *   in 'composting' mode (composting = gathering quietly, never an active desk target).
 * - Singular flagship exclusivity: 'big' projects (e.g. a novel, album, film,
 *   major build) are high-commitment flagships that people don't half-work on
 *   two at once. When a priority 'big' project is active in the studio, other
 *   non-priority 'big' projects stay background/ideas rather than competing
 *   for an episode's closing focus. Ongoing and quick practices can coexist freely.
 */
export function isActivelyMakingProject(
  project: CommitmentProject,
  allProjects: CommitmentProject[],
): boolean {
  const meta = (project.metadata ?? {}) as Record<string, unknown>
  if (meta.stage !== 'active') return false
  if (meta.studio_mode === 'composting') return false
  if (meta.shape === 'big' && !project.is_priority) {
    const hasPriorityBig = allProjects.some(other => {
      if (other.id === project.id || !other.is_priority) return false
      const om = (other.metadata ?? {}) as Record<string, unknown>
      return om.stage === 'active' && om.studio_mode !== 'composting' && om.shape === 'big'
    })
    if (hasPriorityBig) return false
  }
  return true
}

const OWN_MOVE_FROM = ['closeout', 'reshape', 'answer', 'user']

/** Strips the app's "Done when …" tail from a move. */
function stripDoneWhen(text: string): string {
  return text.replace(/\s*Done when[\s\S]*$/i, '').trim()
}

/** How much of their last words the prompt gets. */
export const SAID_MAX = 320

/**
 * Cut at the last sentence end that fits, else the last whole word. Pure.
 * Why: a hard slice at 200 handed the draft "And yeah, I just need t" as
 * their open problem (the book, 17 Dec 2026).
 */
export function clipSaid(text: string, max = SAID_MAX): string {
  const t = text.trim()
  if (t.length <= max) return t
  const head = t.slice(0, max)
  const end = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '))
  if (end >= max * 0.4) return head.slice(0, end + 1)
  const space = head.lastIndexOf(' ')
  return `${(space > 0 ? head.slice(0, space) : head).replace(/[,;:\s]+$/, '')}…`
}

/**
 * A capture as it can be read aloud: whole sentences only. A note that trails
 * off ("…no rush to do mix nine, just can do a bit mo") is cut back to its last
 * finished sentence, so a half word is never put in their mouth. Pure.
 */
export function wholeSaid(text: string, max = SAID_MAX): string {
  const t = clipSaid(text, max).replace(/…$/, '').trim()
  if (/[.!?]["”')]?$/.test(t)) return t
  const end = Math.max(t.lastIndexOf('. '), t.lastIndexOf('? '), t.lastIndexOf('! '))
  return end >= 12 ? t.slice(0, end + 1) : t
}

/** Their own last words on a project, never app-written text. */
export function lastSaid(lastCloseout: string | null | undefined, metadata: Record<string, unknown> | null | undefined): string | null {
  const said = (lastCloseout ?? '').trim()
  if (said) return clipSaid(said)
  const move = (metadata?.next_move ?? null) as { text?: unknown; from?: unknown } | null
  if (move && typeof move.text === 'string' && OWN_MOVE_FROM.includes(String(move.from ?? ''))) {
    const text = stripDoneWhen(move.text)
    return text ? clipSaid(text) : null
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
