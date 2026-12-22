/**
 * "Update": the one thing you do about a project. Say where you got to (or
 * type it). It is kept as a note on THAT project, with no guessing which, then
 * the project's lines are re-read against it and the line under the title
 * ("You stopped with...") becomes your own words.
 *
 * It replaces the Go timer: nobody presses start and stop, but everybody can
 * say a sentence, and a sentence feeds everything: the lines, the catch-up,
 * the days you touched it.
 */

import { tickFromSaid, readParts, partsLine } from './project-parts.js'
import { writeUpdateInsight, type EarlierUpdate } from './update-insight.js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { processMemory } from './process-memory.js'
import { moveFromUpdate } from './move-say.js'
import { earlierInSitting, isCorrectedResend, noteToEdit, sittingWords } from './update-sitting.js'

export const MAX_UPDATE_CHARS = 2000

/** A second send of the same words inside this window is the same update. */
export const REPEAT_WINDOW_MS = 10 * 60 * 1000

/** The words already saved, as sent (orig_transcript is never tidied). Pure. */
export function isRepeatSend(saved: string | null | undefined, clean: string): boolean {
  if (!saved) return false
  const k = (t: string) => t.replace(/\s+/g, ' ').trim().toLowerCase()
  return k(saved) === k(clean)
}
/** The note is saved first; the rest (reading it, re-reading the lines, the next move) gets this long in total, so the request answers before the phone gives up and the function is cut off. */
export const UPDATE_BUDGET_MS = 45_000

/** Resolves to `fallback` if `p` hasn't finished by the deadline. */
function within<T>(p: Promise<T>, deadline: number, fallback: T): Promise<T> {
  const left = deadline - Date.now()
  if (left <= 0) return Promise.resolve(fallback)
  return new Promise<T>(resolve => {
    const t = setTimeout(() => resolve(fallback), left)
    p.then(v => { clearTimeout(t); resolve(v) }, () => { clearTimeout(t); resolve(fallback) })
  })
}

export async function saveProjectUpdate(
  supabase: SupabaseClient, userId: string, projectId: string, text: string,
): Promise<
  | {
      ok: true
      ticked?: string[]
      /** A project with a stored move: the next one, and what it logged as done. */
      move?: { text: string; kind: 'move' | 'fork' } | null
      logged?: string
      project_done?: boolean
      /** One thing their words show side by side with earlier ones (update-insight.ts). */
      noticed?: string
    }
  | { ok: false; status: number; error: string }
> {
  const clean = text.replace(/\s+/g, ' ').trim().slice(0, MAX_UPDATE_CHARS)
  if (!clean) return { ok: false, status: 400, error: 'Say or type something first.' }

  const { data: project, error: projErr } = await supabase
    .from('projects').select('id, title, metadata').eq('id', projectId).eq('user_id', userId).single()
  if (projErr || !project) return { ok: false, status: 404, error: 'project not found' }

  const deadline = Date.now() + UPDATE_BUDGET_MS
  const now = new Date().toISOString()

  // The same words again within minutes is a repeat send (a double tap, or a
  // retry after a slow reply), not a second update: 12 Dec, the book got two
  // identical notes 9s apart and the page showed them both. Keep the first.
  const { data: recent } = await supabase
    .from('memories').select('id, orig_transcript')
    .eq('user_id', userId)
    .filter('source_reference', 'eq', JSON.stringify(`project:${projectId}`))
    .like('audiopen_id', 'update_%')
    .gte('created_at', new Date(Date.now() - REPEAT_WINDOW_MS).toISOString())
    .order('created_at', { ascending: false })
    .limit(5)
  const recentRows = (recent ?? []) as { id: string; orig_transcript: string | null }[]
  if (recentRows.some(r => isRepeatSend(r.orig_transcript, clean))) {
    return { ok: true }
  }
  // The same update with a word or number fixed ("page 3 out of 1_7", then
  // "147" 9s later) replaces the first note's words instead of adding one.
  const correcting = recentRows.find(r => isCorrectedResend(r.orig_transcript, clean)) ?? null

  // Their earlier updates & filed project notes, for the one thing worth noticing.
  const since60d = new Date(Date.now() - 60 * 86_400_000).toISOString()
  const [earlierStrRes, earlierObjRes] = await Promise.all([
    supabase
      .from('memories').select('id, orig_transcript, body, created_at')
      .eq('user_id', userId)
      .filter('source_reference', 'eq', JSON.stringify(`project:${projectId}`))
      .gte('created_at', since60d)
      .order('created_at', { ascending: false })
      .limit(6),
    supabase
      .from('memories').select('id, orig_transcript, body, created_at')
      .eq('user_id', userId)
      .filter('source_reference->>type', 'eq', 'project')
      .filter('source_reference->>id', 'eq', projectId)
      .gte('created_at', since60d)
      .order('created_at', { ascending: false })
      .limit(6),
  ])
  const seenEarlierIds = new Set<string>()
  const earlierRows = [...(earlierStrRes.data ?? []), ...(earlierObjRes.data ?? [])]
    .filter((r: { id?: string }) => {
      if (!r.id) return true
      if (seenEarlierIds.has(r.id)) return false
      seenEarlierIds.add(r.id)
      return true
    })
    .sort((a: { created_at: string }, b: { created_at: string }) => b.created_at.localeCompare(a.created_at))
    .slice(0, 6)
  const earlier: EarlierUpdate[] = (earlierRows as { orig_transcript: string | null; body: string | null; created_at: string }[])
    .map(r => ({ text: (r.orig_transcript || r.body || '').trim(), at: r.created_at }))
    .filter(e => e.text)
  // What they said earlier in this sitting: the move and "Noticed" read the
  // new words with it, so "and just to be clear…" isn't read on its own.
  const before = earlierInSitting(earlier, now, clean)
  const sitting = sittingWords(before, clean, MAX_UPDATE_CHARS)
  const inSitting = new Set(before.map(b => b.at))

  const { data: memory, error: insertErr } = correcting
    ? await supabase.from('memories')
      .update({ title: clean.slice(0, 60), body: clean, orig_transcript: clean, processed: false })
      .eq('id', correcting.id).eq('user_id', userId)
      .select('id').single()
    : await supabase
    .from('memories')
    .insert({
      user_id: userId,
      audiopen_id: `update_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      title: clean.slice(0, 60),
      body: clean,
      orig_transcript: clean,
      tags: [],
      audiopen_created_at: now,
      // No memory_type: the live check constraint may not allow 'quick-note'
      // (migration 010 not run), and processing sets the type anyway.
      // Pins the note to this project (explicit-project.ts), whatever the
      // model would have guessed.
      source_reference: `project:${projectId}`,
      processed: false,
    })
    .select('id')
    .single()
  if (insertErr || !memory) {
    console.error('[project-update] could not save the note:', insertErr?.message)
    return { ok: false, status: 500, error: "Couldn't save that. What you wrote is still here." }
  }

  // Straight away, not after the reading: the page shows the new words on its
  // next look, and an edit of "where you are" meanwhile fixes the right note.
  await supabase
    .from('projects')
    .update({ last_active: now, last_closeout_text: clean.slice(0, 1000) })
    .eq('id', projectId).eq('user_id', userId)

  // Starts now, beside the reading below: it only needs their words.
  const parts = readParts((project as { metadata?: unknown }).metadata)
  const insight = writeUpdateInsight({
    title: String((project as { title?: string }).title ?? ''),
    said: sitting, earlier: earlier.filter(e => !inSitting.has(e.at)), now,
    parts: parts.length ? partsLine(parts) : null,
  }).catch((e: unknown) => {
    console.warn('[project-update] nothing noticed:', e instanceof Error ? e.message : e)
    return null
  })

  // Inside the request: a note that is only "saved" and not yet read changes
  // nothing the person can see. A failed read is retried by the daily job.
  // Capped well short of the whole budget so the lines and the move still get a go.
  await within(
    processMemory(memory.id as string).catch((e: unknown) => {
      console.warn('[project-update] processing failed, the daily job will retry:', e instanceof Error ? e.message : e)
    }),
    Math.min(deadline, Date.now() + 15_000), undefined,
  )

  // One after the other: both read-then-write the project's metadata, and
  // run together the second write would wipe the first.
  // "Finished chapter 4" ticks Chapter 4 (project-parts.ts).
  const ticked = await within(tickFromSaid(supabase, userId, projectId, clean).catch(() => [] as string[]), deadline, [] as string[])
  // The last row just ticked: offer to call it finished.
  let allTicked = false
  if (ticked.length) {
    const { data: fresh } = await supabase.from('projects').select('metadata').eq('id', projectId).eq('user_id', userId).single()
    const parts = readParts(fresh?.metadata)
    allTicked = parts.length > 0 && parts.every(p => p.done)
  }
  // The note is saved by now, so a model failure below must not read as
  // "couldn't save": the person would retry and file it twice.
  const moved = await within(moveFromUpdate(supabase, userId, projectId, sitting).catch((e: unknown) => {
    console.warn('[project-update] move not rewritten:', e instanceof Error ? e.message : e)
    return null
  }), deadline, null)
  const noticed = await within(insight, deadline, null)
  // Kept on the project so the page shows it under their words until the next Update.
  {
    const { data: fresh } = await supabase.from('projects').select('metadata').eq('id', projectId).eq('user_id', userId).single()
    const meta = (fresh?.metadata ?? {}) as Record<string, unknown>
    const { update_insight: _old, ...rest } = meta
    void _old
    await supabase.from('projects')
      .update({ metadata: noticed ? { ...rest, update_insight: { text: noticed, at: new Date().toISOString(), for: clean.slice(0, 1000) } } : rest })
      .eq('id', projectId).eq('user_id', userId)
  }
  return {
    ok: true,
    ...(noticed ? { noticed } : {}),
    ...(ticked.length ? { ticked } : {}),
    ...(moved ? { move: moved.move ? { text: moved.move.text, kind: moved.move.kind } : null, ...(moved.logged ? { logged: moved.logged } : {}), ...(moved.projectDone ? { project_done: true } : {}) } : {}),
    ...(allTicked ? { project_done: true } : {}),
  }
}

/**
 * Correct the last Update in place (the project page's "where you are" line).
 * The note and the line on the card take the new words; nothing is re-read:
 * it's a fix to what was said, not a new session.
 */
export async function editLastUpdate(
  supabase: SupabaseClient, userId: string, projectId: string, text: string,
  /** The words on screen being fixed: says which note, if a newer Update is still saving. */
  was?: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const clean = text.replace(/\s+/g, ' ').trim().slice(0, MAX_UPDATE_CHARS)
  if (!clean) return { ok: false, status: 400, error: 'Say or type something first.' }

  const { data: project, error: projErr } = await supabase
    .from('projects').select('id').eq('id', projectId).eq('user_id', userId).single()
  if (projErr || !project) return { ok: false, status: 404, error: 'project not found' }

  const { data: notes, error: findErr } = await supabase
    .from('memories').select('id, orig_transcript')
    .eq('user_id', userId)
    .filter('source_reference', 'eq', JSON.stringify(`project:${projectId}`))
    .like('audiopen_id', 'update_%')
    .order('created_at', { ascending: false })
    .limit(5)
  if (findErr) return { ok: false, status: 500, error: findErr.message }
  const target = noteToEdit((notes ?? []) as { id: string; orig_transcript: string | null }[], was)
  const noteId = target?.id

  if (noteId) {
    const { error } = await supabase.from('memories')
      .update({ body: clean, orig_transcript: clean, title: clean.slice(0, 60) })
      .eq('id', noteId).eq('user_id', userId)
    if (error) return { ok: false, status: 500, error: error.message }
  }
  // A newer Update still saving owns the line on the card; it sets its own.
  if (target && !target.newest) return { ok: true }
  const { error: projUpdErr } = await supabase.from('projects')
    .update({ last_closeout_text: clean.slice(0, 1000) })
    .eq('id', projectId).eq('user_id', userId)
  if (projUpdErr) return { ok: false, status: 500, error: projUpdErr.message }
  return { ok: true }
}
