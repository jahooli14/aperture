/**
 * An Update is saved in the background (owner, 10 Dec 2026: "This screen
 * takes too long and should be handed off and done in the background").
 *
 * The sheet closes on Save. The server saves the note first, then reads it
 * (ticks rows, re-reads threads, writes the move): that reading is the slow
 * part. What they said stays in the sheet's draft slot until the server has
 * it, so a failed or killed request never loses their words; the next open
 * of Update shows them again. When it lands, one toast says what changed.
 */

export interface UpdateReply {
  changed?: boolean
  logged?: string
  project_done?: boolean
  ticked?: string[]
  /** One thing their words show beside earlier ones (api/_lib/update-insight.ts). */
  noticed?: string
}

export interface UpdateToast {
  title: string
  description?: string
  variant: 'success' | 'destructive'
  /** Offer "Mark it done" when the update sounds like the end of it. */
  offerDone: boolean
}

/** What the toast says once the server has read the update. Pure. */
export function updateToast(title: string, r: UpdateReply, repeating: boolean, shownInPlace = false): UpdateToast {
  const bits: string[] = []
  // Where the page shows it under their words, the toast doesn't say it twice.
  if (r.noticed && !shownInPlace) bits.push(r.noticed)
  if (r.ticked?.length) bits.push(`Ticked off: ${r.ticked.join(', ')}.`)
  if (r.logged) bits.push('Logged as done.')
  if (r.changed) bits.push('Threads updated.')
  if (r.project_done && !repeating) bits.push('Sounds finished.')
  return {
    title: `Saved to ${title}`,
    description: bits.join(' ') || undefined,
    variant: 'success',
    offerDone: !!r.project_done && !repeating,
  }
}

/** When the save itself failed: their words are kept. Pure. */
export function failedToast(title: string, online: boolean): UpdateToast {
  return {
    title: `Couldn't save your update to ${title}`,
    description: online
      ? 'What you said is kept. Open Update to try again.'
      : "You're offline. What you said is kept. Try again when you're back.",
    variant: 'destructive',
    offerDone: false,
  }
}

export interface BackgroundDeps {
  post: (text: string) => Promise<UpdateReply>
  keepDraft: (text: string) => void
  clearDraft: () => void
  refresh: () => void
  toast: (t: UpdateToast) => void
  /** The page shows the noticed line itself (the project page's brief). */
  shownInPlace?: boolean
}

/** Saves and reads an Update with nobody waiting on it. Never throws. */
export async function saveUpdateInBackground(
  text: string,
  title: string,
  repeating: boolean,
  deps: BackgroundDeps,
  online: () => boolean = () => (typeof navigator === 'undefined' ? true : navigator.onLine),
): Promise<void> {
  deps.keepDraft(text)
  let r: UpdateReply
  try {
    r = await deps.post(text)
  } catch {
    deps.toast(failedToast(title, online()))
    return
  }
  // Saved by now: nothing after this may read as "couldn't save".
  deps.clearDraft()
  try { deps.refresh() } catch { /* the next open refreshes */ }
  deps.toast(updateToast(title, r ?? {}, repeating, deps.shownInPlace))
}
