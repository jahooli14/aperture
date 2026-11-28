/**
 * The audio of voice notes, kept privately, and "a year ago today".
 * Routed from api/memories.ts by `action`:
 *
 *   POST audio-upload-url { fileType }        → { path, signedUrl } (one-time signed upload)
 *   POST audio-attach     { memory_id, path } → stamps memories.audio_path
 *   GET  audio-url        ?id=<memory id>     → { url } (signed, an hour)
 *   GET  year-ago                             → { note, label } or { note: null }
 *
 * Recordings live in the PRIVATE `voice` bucket under the person's own
 * folder ("<user_id>/notes/…"), the same shape as the `made` bucket
 * (project-outputs.ts). The client uploads straight to storage after the
 * note is saved, so a failed upload costs the audio and never the note.
 * Needs 20261128_voice_audio.sql; until it's run every action answers
 * `available: false` and nothing breaks.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { SupabaseClient } from '@supabase/supabase-js'
export const VOICE_BUCKET = 'voice'
import { pickYearAgo, type YearAgoRow } from './year-ago.js'

const SIGNED_FOR_S = 3600
const MIN_AGE_DAYS = 182
const EXT: Record<string, string> = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' }
const OBJECT = /^[0-9a-f-]{36}\/notes\/[\w.-]{1,120}$/i

export const VOICE_AUDIO_ACTIONS = new Set(['audio-upload-url', 'audio-attach', 'audio-url', 'year-ago'])

function notSetUp(error: { code?: string } | null | undefined): boolean {
  return ['42P01', 'PGRST205', '42703', 'PGRST204'].includes(error?.code ?? '')
}

/** "audio/webm;codecs=opus" → "audio/webm". Pure. */
export function baseMime(type: unknown): string {
  return typeof type === 'string' ? type.split(';')[0].trim().toLowerCase() : ''
}

async function body(req: VercelRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') return req.body as Record<string, unknown>
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  try { return JSON.parse(Buffer.concat(chunks).toString() || '{}') } catch { return {} }
}

export async function handleVoiceAudio(req: VercelRequest, res: VercelResponse, supabase: SupabaseClient, userId: string, action: string) {
  if (action === 'audio-upload-url' && req.method === 'POST') {
    const ext = EXT[baseMime((await body(req)).fileType)]
    if (!ext) return res.status(400).json({ error: 'Voice recordings only.' })
    const path = `${userId}/notes/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`
    const { data, error } = await supabase.storage.from(VOICE_BUCKET).createSignedUploadUrl(path)
    if (error || !data?.signedUrl) return res.status(200).json({ available: false })
    return res.status(200).json({ available: true, path, signedUrl: data.signedUrl })
  }

  if (action === 'audio-attach' && req.method === 'POST') {
    const b = await body(req)
    const path = typeof b.path === 'string' ? b.path : ''
    const memoryId = typeof b.memory_id === 'string' ? b.memory_id : ''
    if (!memoryId || !OBJECT.test(path) || !path.startsWith(`${userId}/`)) return res.status(400).json({ error: 'That recording was not uploaded here.' })
    const { data, error } = await supabase.from('memories').update({ audio_path: path }).eq('id', memoryId).eq('user_id', userId).select('id')
    if (notSetUp(error)) return res.status(200).json({ available: false })
    if (error) return res.status(500).json({ error: error.message })
    if (!data?.length) return res.status(404).json({ error: 'note not found' })
    return res.status(200).json({ available: true, audio_path: path })
  }

  if (action === 'audio-url' && req.method === 'GET') {
    const id = typeof req.query.id === 'string' ? req.query.id : ''
    if (!id) return res.status(400).json({ error: 'id required' })
    const { data, error } = await supabase.from('memories').select('audio_path').eq('id', id).eq('user_id', userId).maybeSingle()
    if (notSetUp(error)) return res.status(200).json({ url: null })
    if (error) return res.status(500).json({ error: error.message })
    const path = (data as { audio_path?: string | null } | null)?.audio_path
    if (!path) return res.status(200).json({ url: null })
    const { data: s } = await supabase.storage.from(VOICE_BUCKET).createSignedUrl(path, SIGNED_FOR_S)
    return res.status(200).json({ url: s?.signedUrl ?? null })
  }

  if (action === 'year-ago' && req.method === 'GET') {
    const before = new Date(Date.now() - MIN_AGE_DAYS * 86_400_000).toISOString()
    let rows: YearAgoRow[] = []
    for (const cols of ['id, title, body, created_at, tags, source_reference, audio_path', 'id, title, body, created_at, tags, source_reference']) {
      const { data, error } = await supabase.from('memories').select(cols).eq('user_id', userId).lte('created_at', before)
        .order('created_at', { ascending: false }).limit(2000)
      if (error?.code === '42703') continue
      if (error) return res.status(500).json({ error: error.message })
      rows = (data ?? []) as unknown as YearAgoRow[]
      break
    }
    const pick = pickYearAgo(rows)
    if (!pick) return res.status(200).json({ note: null })
    const n = pick.note
    return res.status(200).json({ label: pick.label, note: { id: n.id, title: n.title ?? null, body: n.body, created_at: n.created_at, has_audio: !!n.audio_path } })
  }

  return res.status(405).json({ error: 'method not allowed' })
}
