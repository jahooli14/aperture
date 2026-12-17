/**
 * Pull the thread on any note, right after saying it.
 *
 * Before this, a thought went in and nothing came back until a take was
 * baked overnight, maybe. The one thing that makes saying a thought worth
 * it is getting it back sharper, so any note can now start a thread at once:
 * one checked, true thing from the world that opens it up, then "go further"
 * as on the home card (goFurther in mull-thread.ts walks the same rows).
 *
 * The first step is a `sparks` row with `subject_kind = 'note_thread'` and
 * `subject_id` = the note. Later steps are ordinary `thread` rows pointing at
 * the step before. Sensitive notes and notes the app elicited never start one.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { generateGroundedStep, loadFastThreadContext, THREAD_MEMORY } from './mull-thread.js'
import { noteSeedLine, noteAnchorLine, loadProjectContext, type NoteRow } from './thread-context.js'
import { SHELF_LIFE_HOURS } from './mull-generator.js'
import { isAppAuthored } from './corpus-provenance.js'
import { isSensitive } from './sensitive.js'
import { fetchShownSparkTexts } from './fact-repeat.js'
import { filedProjectId } from './mull-corpus.js'
import { stepText } from './thread-turn.js'

const BUDGET_MS = 24_000
const MIN_WORDS = 3

export { noteSeedLine, type NoteRow }

/** Pure: whether this note may start a thread. */
export function canPullNote(note: NoteRow): { ok: true } | { ok: false; why: string } {
  if (isAppAuthored(note)) return { ok: false, why: 'an answer to the app' }
  const seed = noteSeedLine(note)
  if (seed.split(/\s+/).filter(Boolean).length < MIN_WORDS) return { ok: false, why: 'too short' }
  if (isSensitive(`${note.title ?? ''} ${seed}`)) return { ok: false, why: 'personal' }
  return { ok: true }
}

const SELECT = 'id, type, text, project_id, subject_id, subject_kind, shown_at, answered_at, expires_at, sources, created_at'

type Spark = Record<string, unknown> & { id: string; text: string }

async function loadNote(supabase: SupabaseClient, userId: string, memoryId: string): Promise<NoteRow | null> {
  const { data } = await supabase.from('memories')
    .select('id, title, body, orig_transcript, tags, source_reference, triage')
    .eq('user_id', userId).eq('id', memoryId).limit(1)
  return ((data as NoteRow[] | null) ?? [])[0] ?? null
}

/** The thread already pulled from this note, every step oldest first, or null. */
export async function latestNoteThread(
  supabase: SupabaseClient, userId: string, memoryId: string,
): Promise<{ steps: Spark[] } | null> {
  const { data } = await supabase.from('sparks').select(SELECT)
    .eq('user_id', userId).eq('subject_kind', 'note_thread').eq('subject_id', memoryId)
    .order('created_at', { ascending: false }).limit(1)
  const first = ((data as Spark[] | null) ?? [])[0]
  if (!first) return null
  // Looking at it is opening it: the dot on Notes goes.
  // Every find on this note, not only the newest, or an older one keeps the dot.
  if (!first.shown_at) {
    await supabase.from('sparks').update({ shown_at: new Date().toISOString() })
      .eq('user_id', userId).eq('subject_kind', 'note_thread').eq('subject_id', memoryId).is('shown_at', null)
  }
  const steps: Spark[] = [first]
  while (steps.length < THREAD_MEMORY * 3) {
    const { data: next } = await supabase.from('sparks').select(SELECT)
      .eq('user_id', userId).eq('subject_kind', 'thread').eq('subject_id', steps[steps.length - 1].id)
      .order('created_at', { ascending: false }).limit(1)
    const row = ((next as Spark[] | null) ?? [])[0]
    if (!row) break
    steps.push(row)
  }
  return { steps }
}

export type NoteThreadResult =
  | { ok: true; spark: Record<string, unknown> }
  | { ok: false; status: number; error: string; slow?: boolean }

/** Start a thread from one note: one checked, true thing from the world that opens it up. */
export async function startNoteThread(
  supabase: SupabaseClient, userId: string, memoryId: string, trace: string[] = [],
): Promise<NoteThreadResult> {
  const deadline = Date.now() + BUDGET_MS
  const [note, context, shown] = await Promise.all([
    loadNote(supabase, userId, memoryId),
    loadFastThreadContext(supabase, userId),
    fetchShownSparkTexts(supabase, userId),
  ])
  if (!note) return { ok: false, status: 404, error: 'note not found' }
  const allowed = canPullNote(note)
  if (!allowed.ok) return { ok: false, status: 422, error: allowed.why }

  const seed = noteSeedLine(note)
  // A note filed under a project carries it, so the turn can land on it.
  const threadContext = await loadProjectContext(supabase, userId, context, filedProjectId(note))
  const generated = await generateGroundedStep([noteAnchorLine(note)], undefined, threadContext, deadline, trace, shown)
  if (!generated) return { ok: false, status: 200, error: 'nothing held up', slow: true }
  const { step, link } = generated

  const now = new Date()
  const title = (note.title ?? '').trim() || seed.slice(0, 60)
  const row: Record<string, unknown> = {
    user_id: userId,
    type: 'mull',
    text: stepText(step),
    subject_id: note.id,
    subject_kind: 'note_thread',
    sources: [{ kind: 'note', title }, ...(link ? [{ kind: 'link', ...link }] : [])],
    // Not a take: answered at birth, so Home never serves it and the
    // drafter never reads it as a take left to expire. shown_at stays empty
    // until they open the note: that's the dot on Notes (unopenedNoteFinds).
    answered_at: now.toISOString(),
    shown_at: null,
    expires_at: new Date(now.getTime() + SHELF_LIFE_HOURS * 3600_000).toISOString(),
  }
  const select = 'id, type, text, project_id, shown_at, answered_at, expires_at, sources'
  let ins = await supabase.from('sparks').insert(row).select(select)
  if (ins.error && (ins.error.code === '42703' || ins.error.code === 'PGRST204')) {
    const { sources: _s, ...bare } = row
    ins = await supabase.from('sparks').insert(bare).select(select.replace(', sources', ''))
  }
  if (ins.error) return { ok: false, status: 500, error: ins.error.message }
  return { ok: true, spark: (ins.data as Record<string, unknown>[])[0] }
}

/** Most notes a day that pull their thread on their own (each is two short Flash calls). */
export const AUTO_PULLS_PER_DAY = 20

/**
 * Every new note finds its true thing by itself, behind the save (gate, Sam:
 * "I'm driving. I won't see the toast… have it waiting"). Never throws.
 */
export async function autoPullNote(supabase: SupabaseClient, userId: string, memoryId: string): Promise<void> {
  try {
    const since = new Date(Date.now() - 24 * 3600_000).toISOString()
    const { count } = await supabase.from('sparks').select('id', { count: 'exact', head: true })
      .eq('user_id', userId).eq('subject_kind', 'note_thread').gte('created_at', since)
    if ((count ?? 0) >= AUTO_PULLS_PER_DAY) return
    if (await latestNoteThread(supabase, userId, memoryId)) return
    const trace: string[] = []
    const out = await startNoteThread(supabase, userId, memoryId, trace)
    if (!out.ok && out.status !== 422) console.warn('[note-thread] auto pull found nothing:', out.error, trace.join(' | '))
  } catch (e) {
    console.warn('[note-thread] auto pull failed:', e)
  }
}

/** Notes whose true thing landed in the last 3 days and hasn't been opened: the dot on Notes. */
export async function unopenedNoteFinds(supabase: SupabaseClient, userId: string): Promise<string[]> {
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString()
  const { data } = await supabase.from('sparks').select('subject_id, created_at')
    .eq('user_id', userId).eq('subject_kind', 'note_thread').is('shown_at', null).gte('created_at', since)
    .order('created_at', { ascending: false }).limit(20)
  const ids = [...new Set(((data as { subject_id: string | null }[] | null) ?? []).map(r => r.subject_id).filter((x): x is string => !!x))]
  if (!ids.length) return []
  // A deleted note can't be opened, so its find would light the dot for 3 days.
  const { data: notes } = await supabase.from('memories').select('id').eq('user_id', userId).in('id', ids)
  const alive = new Set(((notes as { id: string }[] | null) ?? []).map(n => n.id))
  return ids.filter(id => alive.has(id))
}
