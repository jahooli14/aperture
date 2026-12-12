/**
 * A project's space: everything the owner has put on it, in their own words,
 * in one call. `GET projects?resource=material&id=<project id>`.
 *
 * Notes reach a project three ways, and the page needs all three:
 *   - said on its page, old form:   source_reference "project:<id>"
 *   - said on its page, new form:   source_reference {type:'project', id, url?, title?}
 *   - filed by capture triage:      triage.project_id
 * Plus what they made (project_outputs, private signed URLs).
 *
 * No AI here: it shows what they said, not a summary of it. App-authored
 * notes are their own answers to the app's questions, so they stay: on the
 * page they're still their words. Every query reports its own error; an
 * empty project and a failed query must not look the same.
 *
 * `POST projects?resource=material {action:'link-meta', url}` reads a link's
 * title before it is saved as a note (same reader as "what you made").
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { SupabaseClient } from '@supabase/supabase-js'
import { mergeNotes, type MemoryRow } from './project-space-ops.js'
import { listOutputs, fetchLinkMeta } from './project-outputs.js'
import { cleanLink } from './made.js'

const PER_SOURCE = 80
const COLS = 'id, body, orig_transcript, audiopen_id, image_urls, source_reference, created_at'

export async function handleProjectSpace(req: VercelRequest, res: VercelResponse, supabase: SupabaseClient, userId: string) {
  if (req.method === 'POST' && req.body?.action === 'link-meta') {
    const link = cleanLink(req.body.url)
    if (!link) return res.status(400).json({ error: 'That needs to be a full https:// link.' })
    return res.status(200).json({ link, meta: await fetchLinkMeta(link) })
  }
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET, or POST with action link-meta' })

  const projectId = typeof req.query.id === 'string' ? req.query.id : ''
  if (!projectId) return res.status(400).json({ error: 'id required' })

  const { data: owned, error: ownErr } = await supabase.from('projects').select('id').eq('id', projectId).eq('user_id', userId).maybeSingle()
  if (ownErr) return res.status(500).json({ error: ownErr.message })
  if (!owned) return res.status(404).json({ error: 'project not found' })

  const memories = () => supabase.from('memories').select(COLS).eq('user_id', userId)
  const [pinned, linked, triaged, made] = await Promise.all([
    memories().filter('source_reference', 'eq', JSON.stringify(`project:${projectId}`))
      .order('created_at', { ascending: false }).limit(PER_SOURCE),
    memories().filter('source_reference->>type', 'eq', 'project').filter('source_reference->>id', 'eq', projectId)
      .order('created_at', { ascending: false }).limit(PER_SOURCE),
    memories().filter('triage->>project_id', 'eq', projectId)
      .order('created_at', { ascending: false }).limit(PER_SOURCE),
    listOutputs(supabase, userId, projectId),
  ])
  const failures = [pinned.error, linked.error, triaged.error].filter(Boolean)
  for (const e of failures) console.warn('[project-space] notes query failed:', e?.message)
  if (failures.length === 3) return res.status(500).json({ error: failures[0]?.message ?? 'notes failed' })
  if ('error' in made) console.warn('[project-space] made failed:', made.error)

  const notes = mergeNotes(
    (pinned.data ?? []) as MemoryRow[],
    (linked.data ?? []) as MemoryRow[],
    (triaged.data ?? []) as MemoryRow[],
  )
  return res.status(200).json({
    notes,
    made: 'items' in made ? made.items : [],
    made_available: 'available' in made ? made.available : false,
  })
}
