/**
 * Mend notes processed before 12 Dec 2026, on the 2-hourly job.
 *
 * 1. Bodies that open with an app-written title (31 of 83 voice notes):
 *    stripped back to their own words (`stripTitleEcho`, checked against
 *    `orig_transcript`, which is never touched). Idempotent: a mended body
 *    starts with their words, so it is never changed again.
 * 2. Recent voice notes filed under no project: triage read once more with
 *    the fixed prompt, and only `triage` is written (no title, body, list or
 *    fragment side effects). Marked `refiled` either way, so each note is
 *    asked about once. The 12 Dec note about Going Analogue ("going over
 *    log") sat unfiled because the capture title had misled the filer.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { stripTitleEcho } from './title-echo.js'
import { explicitProjectId } from './explicit-project.js'
import { isAppAuthored } from './corpus-provenance.js'

interface Row {
  id: string
  user_id: string | null
  body: string | null
  orig_transcript: string | null
  created_at: string
  tags: string[] | null
  source_reference: unknown
  triage: Record<string, unknown> | null
}

export interface RepairRun { mended: number; refiled: number; checked: number; error?: string }

const REFILE_WITHIN_DAYS = 14

/** Pure: should this note's filing be read again? */
export function needsRefile(row: Row, now: number): boolean {
  if (!row.orig_transcript || isAppAuthored(row)) return false
  if (explicitProjectId(row.source_reference)) return false
  if (row.triage?.project_id || row.triage?.refiled) return false
  return now - new Date(row.created_at).getTime() < REFILE_WITHIN_DAYS * 86_400_000
}

export async function repairNotes(
  supabase: SupabaseClient,
  opts: { refileLimit?: number; now?: number } = {},
): Promise<RepairRun> {
  const now = opts.now ?? Date.now()
  const { data, error } = await supabase
    .from('memories')
    .select('id, user_id, body, orig_transcript, created_at, tags, source_reference, triage')
    .eq('processed', true)
    .not('orig_transcript', 'is', null)
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) return { mended: 0, refiled: 0, checked: 0, error: error.message }
  const rows = (data ?? []) as Row[]

  let mended = 0
  for (const r of rows) {
    if (!r.body) continue
    const body = stripTitleEcho(r.body, r.orig_transcript)
    if (body === r.body) continue
    const { error: e } = await supabase.from('memories').update({ body }).eq('id', r.id)
    if (!e) mended++
  }

  let refiled = 0
  const todo = rows.filter(r => needsRefile(r, now)).slice(0, opts.refileLimit ?? 3)
  if (todo.length) {
    const { extractMetadata } = await import('./process-memory.js')
    for (const r of todo) {
      const { data: projects } = await supabase
        .from('projects')
        .select('id, title, description, summary:metadata->summary->>text')
        .eq('status', 'active')
        .eq('user_id', r.user_id ?? '')
      try {
        const m = await extractMetadata('', r.orig_transcript ?? '', projects ?? [], 'prose', [])
        const known = (projects ?? []).some((p: { id: string }) => p.id === m.triage?.project_id)
        const triage = known
          ? { ...(r.triage ?? {}), category: m.triage?.category, project_id: m.triage?.project_id, refiled: true }
          : { ...(r.triage ?? {}), refiled: true }
        const { error: e } = await supabase.from('memories').update({ triage }).eq('id', r.id)
        if (!e && known) refiled++
      } catch {
        // Try again next firing: nothing was written.
      }
    }
  }
  return { mended, refiled, checked: rows.length }
}
