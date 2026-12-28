/**
 * Private "audience of one" share links:
 *   POST ?resource=share-link                  (authenticated) -> { token, path }
 *   GET  ?resource=public-episode&token=...    (unauthenticated) -> public-safe episode view
 *   GET  ?resource=public-piece&token=...      (unauthenticated) -> public-safe piece view
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createShareToken, verifyShareToken, type ShareKind } from './share-token.js'
import { VOICE_BUCKET } from './voice-audio.js'
import { MADE_BUCKET } from './project-outputs.js'
import { HOSTS, type Who } from './walk-script.js'
import type { EpisodeSource } from './venn-recipe.js'

const LEGACY_BUCKET = 'thought-images'
const SIGNED_FOR_S = 3600
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function formatPublicScript(raw: unknown): { turns: { who: Who; speaker: string; line: string; start_sec?: number }[] } | null {
  if (!raw || typeof raw !== 'object') return null
  const rawTurns = (raw as { turns?: unknown }).turns
  if (!Array.isArray(rawTurns)) return null
  const turns: { who: Who; speaker: string; line: string; start_sec?: number }[] = []
  for (const item of rawTurns) {
    if (!item || typeof item !== 'object') continue
    const t = item as { who?: unknown; speaker?: unknown; line?: unknown; text?: unknown; start_sec?: unknown }
    const rawWho = String(t.who ?? t.speaker ?? '').trim().toUpperCase()
    const who: Who | null =
      rawWho === 'A' || rawWho === HOSTS.A.toUpperCase()
        ? 'A'
        : rawWho === 'B' || rawWho === HOSTS.B.toUpperCase()
          ? 'B'
          : null
    const line = typeof (t.line ?? t.text) === 'string' ? String(t.line ?? t.text).trim() : ''
    if (!who || !line) continue
    const startSec = typeof t.start_sec === 'number' && Number.isFinite(t.start_sec) && t.start_sec >= 0 ? t.start_sec : undefined
    turns.push(startSec !== undefined ? { who, speaker: HOSTS[who], line, start_sec: startSec } : { who, speaker: HOSTS[who], line })
  }
  return turns.length > 0 ? { turns } : null
}

function extractPublicSources(raw: unknown): EpisodeSource[] {
  if (!raw || typeof raw !== 'object') return []
  const list = (raw as { sources?: unknown }).sources
  if (!Array.isArray(list)) return []
  const out: EpisodeSource[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const o = item as { title?: unknown; url?: unknown; stance?: unknown }
    const title = typeof o.title === 'string' ? o.title.trim().slice(0, 120) : ''
    const url = typeof o.url === 'string' ? o.url.trim() : ''
    if (!title || !url) continue
    try {
      if (new URL(url).protocol !== 'https:') continue
    } catch { continue }
    const stance = typeof o.stance === 'string' && o.stance.trim() ? o.stance.trim().slice(0, 80) : undefined
    out.push(stance ? { title, url, stance } : { title, url })
  }
  return out
}

export async function handleCreateShareLink(
  req: VercelRequest,
  res: VercelResponse,
  supabase: SupabaseClient,
  userId: string,
) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })

  const body = (typeof req.body === 'object' && req.body ? req.body : {}) as {
    kind?: unknown
    id?: unknown
  }
  const kind: ShareKind | null = body.kind === 'episode' || body.kind === 'piece' ? body.kind : null
  const id = typeof body.id === 'string' ? body.id.trim() : ''

  if (!kind || !UUID_RE.test(id)) {
    return res.status(400).json({ error: 'Valid kind ("episode" or "piece") and id required' })
  }

  const table = kind === 'episode' ? 'venn_episodes' : 'project_outputs'
  const selectCols = kind === 'episode' ? 'id, status, script' : 'id'
  const { data, error } = await supabase
    .from(table)
    .select(selectCols)
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle()

  if (error) return res.status(500).json({ error: error.message })
  if (!data) return res.status(404).json({ error: 'Not found' })

  if (kind === 'episode') {
    const ep = data as { status?: string; script?: unknown }
    if (ep.status !== 'ready') {
      return res.status(409).json({ error: 'Episode is not ready to share yet' })
    }
    const baseScript = ep.script && typeof ep.script === 'object' ? (ep.script as Record<string, unknown>) : {}
    const { error: shareMarkErr } = await supabase
      .from('venn_episodes')
      .update({ script: { ...baseScript, shared_at: new Date().toISOString() } })
      .eq('id', id)
      .eq('user_id', userId)
    if (shareMarkErr) {
      return res.status(500).json({ error: 'Could not prepare share link' })
    }
  }

  const token = createShareToken(kind, id)
  const path = kind === 'episode' ? `/listen/${token}` : `/piece/${token}`
  return res.status(200).json({ token, path })
}

export async function handlePublicEpisode(
  req: VercelRequest,
  res: VercelResponse,
  supabase: SupabaseClient,
) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET required' })

  const token = typeof req.query.token === 'string' ? req.query.token.trim() : ''
  const id = verifyShareToken('episode', token)
  if (!id || !UUID_RE.test(id)) {
    return res.status(404).json({ error: 'This link is not valid.' })
  }

  const { data, error } = await supabase
    .from('venn_episodes')
    .select('id, status, title, summary, threads, outside_lens, carry, audio_path, seconds, script, created_at')
    .eq('id', id)
    .maybeSingle()

  if (error) return res.status(500).json({ error: 'Could not load this episode.' })
  if (!data || data.status !== 'ready') {
    return res.status(404).json({ error: 'Episode not found.' })
  }

  let url: string | null = null
  if (typeof data.audio_path === 'string' && data.audio_path) {
    const { data: signed } = await supabase.storage
      .from(VOICE_BUCKET)
      .createSignedUrl(data.audio_path, SIGNED_FOR_S)
    url = signed?.signedUrl ?? null
  }

  res.setHeader('Cache-Control', 'no-store')
  return res.status(200).json({
    episode: {
      id: data.id,
      title: data.title ?? null,
      summary: data.summary ?? null,
      threads: Array.isArray(data.threads)
        ? data.threads.filter((t): t is string => typeof t === 'string')
        : [],
      outside_lens: data.outside_lens ?? null,
      carry: data.carry ?? null,
      seconds: typeof data.seconds === 'number' ? data.seconds : null,
      script: formatPublicScript(data.script),
      sources: extractPublicSources(data.script),
      created_at: data.created_at,
      url,
      audio_expired: !data.audio_path,
    },
  })
}

export async function handlePublicPiece(
  req: VercelRequest,
  res: VercelResponse,
  supabase: SupabaseClient,
) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET required' })

  const token = typeof req.query.token === 'string' ? req.query.token.trim() : ''
  const id = verifyShareToken('piece', token)
  if (!id || !UUID_RE.test(id)) {
    return res.status(404).json({ error: 'This link is not valid.' })
  }

  const { data, error } = await supabase
    .from('project_outputs')
    .select('id, project_id, path, bucket, kind, title, note, link, link_meta, made_on, created_at')
    .eq('id', id)
    .maybeSingle()

  if (error) return res.status(500).json({ error: 'Could not load this piece.' })
  if (!data) {
    return res.status(404).json({ error: 'Piece not found.' })
  }

  let projectTitle: string | null = null
  if (typeof data.project_id === 'string' && data.project_id) {
    const { data: proj } = await supabase
      .from('projects')
      .select('title')
      .eq('id', data.project_id)
      .maybeSingle()
    projectTitle = typeof proj?.title === 'string' ? proj.title : null
  }

  let url: string | null = null
  if (typeof data.path === 'string' && data.path) {
    const bucket = data.bucket === MADE_BUCKET ? MADE_BUCKET : LEGACY_BUCKET
    const { data: signed } = await supabase.storage
      .from(bucket)
      .createSignedUrl(data.path, SIGNED_FOR_S)
    url = signed?.signedUrl ?? null
    if (!url && bucket === LEGACY_BUCKET) {
      url = supabase.storage.from(LEGACY_BUCKET).getPublicUrl(data.path).data.publicUrl
    }
  }

  res.setHeader('Cache-Control', 'no-store')
  return res.status(200).json({
    piece: {
      id: data.id,
      title: data.title ?? null,
      note: data.note ?? null,
      kind: data.kind,
      made_on: data.made_on ?? (typeof data.created_at === 'string' ? data.created_at.slice(0, 10) : null),
      link: data.link ?? null,
      link_meta: data.link_meta ?? null,
      project_title: projectTitle,
      url,
    },
  })
}
