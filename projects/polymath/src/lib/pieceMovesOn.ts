/**
 * A piece just made is the end of a session: the project's next move should
 * move on from it. This writes what's said to the move-writer (`resource=move`
 * `say`, `keep: false`, so the app's words never become a note).
 *
 * Why (Dec 2026, autopilot): the petrol stations book got No 3 and No 4 on
 * the shelf two nights running while its move still said "look at the first
 * two photos", written in October. Only the home card's "Made mix 8" moved
 * the move on; adding a piece from the project page or Notes did nothing.
 *
 * Measured on the owner's data: "It's on the shelf" made the writer put the
 * painting on a real shelf ("Take No 4 off the shelf…"), so the wording says
 * what was saved and that the piece is done. Pure; tested.
 */

export interface AddedPiece {
  title?: string | null
  note?: string | null
  kind?: string | null
  made_on?: string | null
}

/** A piece made longer ago than this is a backfill (old photos dated from
 *  their EXIF), not a session that just ended. */
export const FRESH_DAYS = 7
const DAY = 86_400_000

export function isFresh(madeOn: string | null | undefined, now = new Date()): boolean {
  if (!madeOn) return true // no date given: it went on today
  const t = new Date(`${madeOn.slice(0, 10)}T00:00:00Z`).getTime()
  if (Number.isNaN(t)) return false
  return now.getTime() - t <= FRESH_DAYS * DAY
}

function nameOf(p: AddedPiece, fallback: string): string {
  const t = p.title?.trim()
  return t ? t : fallback
}

function savedAs(kind: string | null | undefined): string {
  if (kind === 'link') return 'saved the link'
  if (kind === 'audio') return 'saved the recording'
  return 'saved a photo of it'
}

/**
 * What to tell the move-writer, or null when nothing should move: no piece
 * made in the last week (a backfill of old work).
 *
 * `pieceName` is the card's own name for the next one ("mix 8") when the
 * piece has no title; `unit` ("painting") is the fallback after that. A
 * one-off (a quick job) has no "next one": a photo of it is just what was done.
 */
export function pieceSaid(
  added: AddedPiece[],
  opts: { pieceName?: string | null; unit?: string | null; oneOff?: boolean; now?: Date } = {},
): string | null {
  const now = opts.now ?? new Date()
  const fresh = added.filter(p => isFresh(p.made_on, now))
  if (!fresh.length) return null
  const fallback = opts.pieceName?.trim() || (opts.unit?.trim() ? `a ${opts.unit.trim()}` : 'a new piece')
  if (fresh.length === 1) {
    const p = fresh[0]
    const note = p.note?.trim()
    const about = note && note.length <= 120 ? ` (${note})` : ''
    const head = `Finished ${nameOf(p, fallback)}${about} and ${savedAs(p.kind)}.`
    return opts.oneOff ? head : `${head} That one is done; on to the next one.`
  }
  const named = fresh.map(p => p.title?.trim()).filter((t): t is string => !!t).slice(0, 4)
  const list = named.length ? ` (${named.join(', ')})` : ''
  const head = `Finished ${fresh.length} pieces${list} and saved them.`
  return opts.oneOff ? head : `${head} Those are done; on to the next one.`
}
