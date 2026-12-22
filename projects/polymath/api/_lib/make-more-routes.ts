/**
 * Routes for the push from thinking to making (Dec 2026):
 *
 *   take-act  POST { project_id, take }            -> { act, minutes } | { act: null }
 *   stuck     POST { project_id, problem }         -> { fix, step, source? }
 *   first-make POST { thoughts, avoid? }         -> { makes: FirstMake[] } (onboarding, no project yet)
 *   ledger    GET [?project_id]                    -> { ledgers: { [projectId]: Ledger } }
 *             POST { project_id, size_up: 'yes'|'no' } -> marks the size up answered
 *
 * Nothing here writes a move: Do it on an act or a step goes through
 * `resource=move action=set`, so what's saved is what they accepted.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadMoveContext } from './next-move-store.js'
import { writeTakeAct, NEW_TITLE } from './take-act.js'
import { writeStuckFix } from './stuck-fix.js'
import { writeFirstMakes } from './first-make.js'
import { writeLedger, ledgerHash, MIN_WORDED_PIECES, type Ledger, type LedgerPiece } from './ledger.js'
import { madeLine, numberPieces, pieceHasWords, type LinkMeta, type MadeKind } from './made.js'
import { APP_AUTHORED_TAGS } from './corpus-provenance.js'
import { isGraveyarded } from './project-state.js'

export const MAKE_MORE_RESOURCES = new Set(['take-act', 'stuck', 'ledger', 'first-make'])

const MAX_TAKE = 1200
const MAX_PROBLEM = 1000
const LEDGERS_PER_CALL = 3

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** Their own earlier words on a project, newest first: notes filed under it,
 *  what they said about each piece, and what the move context already has. */
async function loadPast(
  supabase: SupabaseClient, userId: string, projectId: string,
  input: { note: string | null; pastNotes: string[]; captures: string[] },
): Promise<string[]> {
  const [pinned, pinnedObj, triaged, pieces] = await Promise.all([
    supabase.from('memories').select('body, orig_transcript, tags, created_at').eq('user_id', userId)
      .filter('source_reference', 'eq', JSON.stringify(`project:${projectId}`)).order('created_at', { ascending: false }).limit(20),
    supabase.from('memories').select('body, orig_transcript, tags, created_at').eq('user_id', userId)
      .filter('source_reference->>type', 'eq', 'project').filter('source_reference->>id', 'eq', projectId)
      .order('created_at', { ascending: false }).limit(20),
    supabase.from('memories').select('body, orig_transcript, tags, created_at').eq('user_id', userId)
      .filter('triage->>project_id', 'eq', projectId).order('created_at', { ascending: false }).limit(20),
    supabase.from('project_outputs').select('title, note, made_on').eq('user_id', userId).eq('project_id', projectId)
      .not('note', 'is', null).order('made_on', { ascending: false }).limit(20),
  ])
  type M = { body: string | null; orig_transcript: string | null; tags: string[] | null; created_at: string }
  const notes = [...(pinned.data ?? []), ...(pinnedObj.data ?? []), ...(triaged.data ?? [])] as M[]
  const own = notes
    .filter(m => !(m.tags ?? []).some(t => (APP_AUTHORED_TAGS as readonly string[]).includes(t)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map(m => (m.orig_transcript || m.body || '').trim())
  const pieceWords = ((pieces.error ? [] : pieces.data ?? []) as { title: string | null; note: string | null }[])
    .map(p => `${p.title ? `${p.title}: ` : ''}${p.note ?? ''}`.trim())
  const all = [input.note, ...own, ...pieceWords, ...input.pastNotes, ...input.captures]
    .filter((t): t is string => !!t && t.length >= 8).map(t => t.replace(/\s+/g, ' ').slice(0, 500))
  return [...new Set(all)].slice(0, 30)
}

export async function handleMakeMore(
  req: VercelRequest, res: VercelResponse, supabase: SupabaseClient, userId: string,
): Promise<void> {
  const resource = req.query.resource as string
  const body = (req.body || {}) as Record<string, unknown>

  if (resource === 'first-make') {
    if (req.method !== 'POST') { res.status(405).json({ error: 'POST required' }); return }
    const thoughts = (Array.isArray(body.thoughts) ? body.thoughts : []).filter((t): t is string => typeof t === 'string')
    const avoid = (Array.isArray(body.avoid) ? body.avoid : []).filter((t): t is string => typeof t === 'string')
    res.status(200).json({ makes: await writeFirstMakes(thoughts, avoid) })
    return
  }

  // A take with nothing being made yet: the act starts their first thing.
  if (resource === 'take-act' && !str(body.project_id, 64)) {
    if (req.method !== 'POST') { res.status(405).json({ error: 'POST required' }); return }
    const take = str(body.take, MAX_TAKE)
    if (!take) { res.status(400).json({ error: 'take required' }); return }
    const { data } = await supabase.from('memories').select('body, orig_transcript, tags')
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(12)
    const thoughts = ((data ?? []) as { body: string | null; orig_transcript: string | null; tags: string[] | null }[])
      .filter(m => !(m.tags ?? []).some(t => (APP_AUTHORED_TAGS as readonly string[]).includes(t)))
      .map(m => (m.orig_transcript || m.body || '').replace(/\s+/g, ' ').trim().slice(0, 300))
      .filter(t => t.length >= 8).slice(0, 6)
    const act = await writeTakeAct({ take, title: NEW_TITLE, description: null, said: null, made: null, thoughts })
    res.status(200).json(act ?? { act: null })
    return
  }

  if (resource === 'take-act' || resource === 'stuck') {
    if (req.method !== 'POST') { res.status(405).json({ error: 'POST required' }); return }
    const projectId = str(body.project_id, 64)
    if (!projectId) { res.status(400).json({ error: 'project_id required' }); return }
    const ctx = await loadMoveContext(supabase, userId, projectId)
    if (!ctx) { res.status(404).json({ error: 'project not found' }); return }
    const { title, description, made, note } = ctx.input

    if (resource === 'take-act') {
      const take = str(body.take, MAX_TAKE)
      if (!take) { res.status(400).json({ error: 'take required' }); return }
      const act = await writeTakeAct({ take, title, description, said: note, made: made ?? null })
      res.status(200).json(act ?? { act: null })
      return
    }
    const problem = str(body.problem, MAX_PROBLEM)
    if (!problem) { res.status(400).json({ error: 'Say what went wrong first.' }); return }
    res.status(200).json(await writeStuckFix({ problem, title, description, made: made ?? null, past: await loadPast(supabase, userId, projectId, ctx.input) }))
    return
  }

  // ── ledger ──
  if (req.method === 'POST') {
    const projectId = str(body.project_id, 64)
    const answer = body.size_up === 'yes' ? 'yes' : body.size_up === 'no' ? 'no' : null
    if (!projectId || !answer) { res.status(400).json({ error: 'project_id and size_up required' }); return }
    const { data: p, error } = await supabase.from('projects').select('metadata')
      .eq('id', projectId).eq('user_id', userId).single()
    if (error || !p) { res.status(404).json({ error: 'project not found' }); return }
    const md = (p.metadata ?? {}) as Record<string, unknown>
    const ledger = (md.ledger ?? {}) as Record<string, unknown>
    const { error: upErr } = await supabase.from('projects')
      .update({ metadata: { ...md, ledger: { ...ledger, size_up_answer: answer } } })
      .eq('id', projectId).eq('user_id', userId)
    if (upErr) { res.status(500).json({ error: upErr.message }); return }
    res.status(200).json({ ok: true })
    return
  }

  const [projectsRes, outputsRes, notesRes] = await Promise.all([
    supabase.from('projects').select('id, title, description, status, state, metadata').eq('user_id', userId).limit(300),
    supabase.from('project_outputs').select('id, project_id, kind, title, note, link_meta, made_on, created_at').eq('user_id', userId).limit(2000),
    supabase.from('memories').select('body, orig_transcript, tags, source_reference, triage, created_at')
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(500),
  ])
  if (projectsRes.error) { res.status(500).json({ error: projectsRes.error.message }); return }
  // Before the made-things migration: no pieces, so no ledger.
  if (outputsRes.error) { res.status(200).json({ ledgers: {} }); return }

  type Out = { id: string; project_id: string; kind: MadeKind; title: string | null; note: string | null; link_meta: LinkMeta | null; made_on: string | null; created_at: string }
  const byProject = new Map<string, Out[]>()
  for (const o of (outputsRes.data ?? []) as Out[]) {
    if (!o.project_id) continue
    byProject.set(o.project_id, [...(byProject.get(o.project_id) ?? []), o])
  }

  const notesFor = new Map<string, string[]>()
  for (const m of (notesRes.data ?? []) as { body: string | null; orig_transcript: string | null; tags: string[] | null; source_reference: unknown; triage: { project_id?: string } | null }[]) {
    if ((m.tags ?? []).some(t => (APP_AUTHORED_TAGS as readonly string[]).includes(t))) continue
    const ref = m.source_reference
    const pid = typeof ref === 'string' && ref.startsWith('project:') ? ref.slice(8)
      : ref && typeof ref === 'object' && (ref as { type?: string }).type === 'project' ? String((ref as { id?: string }).id ?? '')
        : m.triage?.project_id ?? ''
    const text = (m.orig_transcript || m.body || '').trim()
    if (!pid || !text) continue
    notesFor.set(pid, [...(notesFor.get(pid) ?? []), text.slice(0, 600)])
  }

  const ledgers: Record<string, Ledger & { size_up_answer?: string }> = {}
  const toWrite: { id: string; md: Record<string, unknown>; input: Parameters<typeof writeLedger>[0]; hash: string }[] = []
  // ?project_id= (the project page) works out just that one.
  const only = typeof req.query.project_id === 'string' ? req.query.project_id : ''
  for (const p of projectsRes.data ?? []) {
    if (isGraveyarded(p)) continue
    if (only && p.id !== only) continue
    const outs = byProject.get(p.id) ?? []
    const numbers = numberPieces(outs)
    const pieces: LedgerPiece[] = outs
      .filter(o => pieceHasWords(o, String(p.title ?? '')))
      .map(o => ({ n: numbers.get(o.id) ?? 0, line: madeLine(o) }))
      .sort((a, b) => a.n - b.n)
      .slice(-30)
    if (pieces.length < MIN_WORDED_PIECES) continue
    const md = (p.metadata ?? {}) as Record<string, unknown>
    const input = { title: p.title as string, description: (p.description as string | null) ?? null, pieces, notes: notesFor.get(p.id) ?? [] }
    const hash = ledgerHash(input)
    const stored = md.ledger as (Ledger & { hash?: string; size_up_answer?: string }) | undefined
    if (stored && stored.hash === hash) {
      ledgers[p.id] = stored
      continue
    }
    if (stored) ledgers[p.id] = stored
    toWrite.push({ id: p.id, md, input, hash })
  }

  await Promise.all(toWrite.slice(0, LEDGERS_PER_CALL).map(async w => {
    const fresh = await writeLedger(w.input)
    const prev = w.md.ledger as { size_up_answer?: string; size_up?: string | null } | undefined
    // A size up they've answered stays answered, whatever is written next.
    const size_up_answer = prev?.size_up_answer
    const stored = { ...(fresh ?? { can: [], still: null, size_up: null, size_up_title: null }), hash: w.hash, at: new Date().toISOString(), ...(size_up_answer ? { size_up_answer } : {}) }
    // Re-read just before writing: metadata is written whole, and anything
    // saved since the list was read must survive.
    const { data: now } = await supabase.from('projects').select('metadata').eq('id', w.id).eq('user_id', userId).single()
    const md = ((now?.metadata ?? w.md) ?? {}) as Record<string, unknown>
    const { error } = await supabase.from('projects').update({ metadata: { ...md, ledger: stored } }).eq('id', w.id).eq('user_id', userId)
    if (error) console.warn('[ledger] save failed:', error.message)
    ledgers[w.id] = stored
  }))

  res.status(200).json({ ledgers })
}
