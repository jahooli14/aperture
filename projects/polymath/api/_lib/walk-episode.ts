/**
 * The walk episode: about three minutes of two voices on the day's take,
 * made once per spark and kept privately. `utilities?resource=walk-episode`.
 *
 *   GET  ?spark_id=…  → { available, status: 'none'|'making'|'ready'|'failed', url?, seconds?, carry? }
 *   POST { spark_id? } → makes it (or returns the one already made). With no
 *        spark_id it takes the standing spark, which is what the by-hand job
 *        (job=walk-episode, cron-authenticated) does; nothing makes one overnight.
 *
 * One request does the whole thing: script (Flash, ~10s), then TTS in
 * parallel chunks (walk-tts.ts), then a private upload, inside the 90s the
 * route gets. The row is marked `making` first so a second press, or the
 * phone locking mid-request, doesn't start a second one; a `making` row
 * older than MAKING_STALE_MS is treated as dead and can be retried.
 *
 * Audio lives in the private `voice` bucket under the person's folder, read
 * through hour-long signed URLs. WAV is ~2.9 MB a minute, so only the last
 * KEEP_EPISODES are kept. Needs 20261128_voice_audio.sql; until it's run,
 * GET says available: false and the button hides.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { SupabaseClient } from '@supabase/supabase-js'
import { generateText } from './gemini-chat.js'
import { earlierLines } from './mull-thread.js'
import { MODELS } from './models.js'
import { buildWalkScriptPrompt, parseWalkScript, groundScript, scriptWords, type WalkInput, type WalkScript } from './walk-script.js'
import { speakScript } from './walk-tts.js'
import { userSaid } from './corpus-provenance.js'
import { isSensitive } from './sensitive.js'
import { readThemes } from './project-themes.js'

import { VOICE_BUCKET } from './voice-audio.js'
const SIGNED_FOR_S = 3600
const MAKING_STALE_MS = 3 * 60_000
const KEEP_EPISODES = 7
const TOTAL_BUDGET_MS = 82_000
const SPARK_ID = /^[0-9a-zA-Z-]{1,64}$/

type Status = 'making' | 'ready' | 'failed'
interface EpisodeRow { spark_id: string; status: Status; audio_path: string | null; seconds: number | null; carry: string | null; error: string | null; updated_at: string }
interface SparkRow { id: string; text: string; project_id?: string | null; stake?: string | null; sources?: { kind?: string; title?: string }[] | null; projects?: { title?: string } | null; metadata?: Record<string, unknown> | null }

function notSetUp(error: { code?: string } | null | undefined): boolean {
  return ['42P01', 'PGRST205', '42703', 'PGRST204'].includes(error?.code ?? '')
}

async function signed(supabase: SupabaseClient, path: string | null): Promise<string | null> {
  if (!path) return null
  const { data } = await supabase.storage.from(VOICE_BUCKET).createSignedUrl(path, SIGNED_FOR_S)
  return data?.signedUrl ?? null
}

async function view(supabase: SupabaseClient, row: EpisodeRow | null) {
  if (!row) return { available: true, status: 'none' as const }
  const stale = row.status === 'making' && Date.now() - Date.parse(row.updated_at) > MAKING_STALE_MS
  const status = stale ? 'failed' : row.status
  return {
    available: true, status, seconds: row.seconds, carry: row.carry,
    url: status === 'ready' ? await signed(supabase, row.audio_path) : null,
    ...(status === 'failed' ? { error: stale ? 'ran out of time' : row.error } : {}),
  }
}

async function loadSpark(supabase: SupabaseClient, userId: string, sparkId: string | null): Promise<SparkRow | null> {
  for (const cols of ['id, text, project_id, subject_id, subject_kind, stake, sources, projects(title)', 'id, text, project_id, stake, sources, projects(title)', 'id, text, sources, projects(title)', 'id, text, projects(title)']) {
    let q = supabase.from('sparks').select(cols).eq('user_id', userId)
    q = sparkId ? q.eq('id', sparkId) : q.is('answered_at', null).gt('expires_at', new Date().toISOString()).eq('type', 'mull').order('expires_at', { ascending: true })
    const { data, error } = await q.limit(1)
    if (error?.code === '42703') continue
    if (error) throw new Error(`spark read failed: ${error.message}`)
    return ((data ?? [])[0] as unknown as SparkRow | undefined) ?? null
  }
  return null
}

/** The take, its project context, 5★ taste, thread history, and source notes: everything the script may use. */
async function walkInput(supabase: SupabaseClient, userId: string, spark: SparkRow): Promise<WalkInput> {
  const sources = (spark.sources ?? []).filter(s => typeof s?.title === 'string')
  const titles = sources.filter(s => s.kind !== 'link').map(s => s.title!).slice(0, 8)

  const [notesRes, projRes, favsRes, earlier] = await Promise.all([
    titles.length
      ? supabase.from('memories').select('title, body, tags').eq('user_id', userId).in('title', titles).limit(8)
      : Promise.resolve({ data: [] as unknown[] }),
    spark.project_id
      ? supabase.from('projects').select('description, last_closeout_text, metadata').eq('user_id', userId).eq('id', spark.project_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from('list_items').select('content, user_rating, lists(title, type)').eq('user_id', userId).gte('user_rating', 4).order('user_rating', { ascending: false }).limit(6),
    earlierLines(supabase, userId, spark as any).catch(() => [] as string[]),
  ])

  const notes = userSaid((notesRes.data ?? []) as { title: string; body: string; tags: string[] | null }[])
    .filter(n => n.body && !isSensitive(n.body))
    .map(n => ({ title: n.title, body: n.body }))

  let projectContext: string | null = null
  if (projRes.data) {
    const p = projRes.data as { description?: string | null; last_closeout_text?: string | null; metadata?: Record<string, unknown> | null }
    const structuredThemes = readThemes(p.metadata).map(t => t.text.trim())
    const themes = structuredThemes.length > 0
      ? structuredThemes
      : Array.isArray(p.metadata?.themes)
        ? (p.metadata.themes as unknown[])
            .filter((t): t is string => typeof t === 'string' && !!t.trim())
            .map(t => t.trim())
            .slice(0, 3)
        : []
    const parts = [
      p.description ? p.description.slice(0, 260) : null,
      themes.length ? `Themes: ${themes.join('; ')}` : null,
      p.last_closeout_text ? `Last stopped at: ${p.last_closeout_text.slice(0, 180)}` : null,
    ].filter(Boolean)
    if (parts.length) projectContext = parts.join(' | ')
  }

  const taste = ((favsRes.data ?? []) as { content?: string; user_rating?: number; lists?: { title?: string; type?: string } | null }[])
    .filter(f => typeof f.content === 'string' && f.content.trim())
    .map(f => `${f.content}${f.lists?.title ? ` (${f.lists.title}, ${f.user_rating}★)` : ''}`)

  return {
    take: spark.text,
    stake: spark.stake ?? null,
    sources: sources.map(s => s.title!),
    notes,
    project: spark.projects?.title ?? null,
    projectContext,
    taste,
    earlier,
  }
}

async function writeScript(input: WalkInput, deadline: number, trace: string[]): Promise<WalkScript> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const left = deadline - Date.now()
    if (left < 40_000) break
    const t0 = Date.now()
    const text = await generateText(buildWalkScriptPrompt(input), { model: MODELS.FLASH, responseFormat: 'json', thinkingLevel: 'minimal', maxTokens: 4096, timeoutMs: Math.min(28_000, left - 25_000) })
    const parsed = parseWalkScript(text)
    if (!parsed) { trace.push(`script ${attempt}: unreadable (${((Date.now() - t0) / 1000).toFixed(1)}s)`); continue }
    const g = groundScript(parsed, input)
    trace.push(`script ${attempt}: ${parsed.turns.length} turns, ${scriptWords(parsed)} words, ${g.dropped.length} turns dropped${g.dropped.length ? ` (${g.dropped.join('; ')})` : ''} in ${((Date.now() - t0) / 1000).toFixed(1)}s`)
    if (g.script) return g.script
    trace.push(`script ${attempt}: ${g.reason}`)
  }
  throw new Error('no script survived the fact check')
}

async function prune(supabase: SupabaseClient, userId: string) {
  const { data } = await supabase.from('walk_episodes').select('spark_id, audio_path').eq('user_id', userId).order('created_at', { ascending: false }).range(KEEP_EPISODES, KEEP_EPISODES + 50)
  const old = (data ?? []) as { spark_id: string; audio_path: string | null }[]
  if (!old.length) return
  const paths = old.map(o => o.audio_path).filter((p): p is string => !!p)
  if (paths.length) await supabase.storage.from(VOICE_BUCKET).remove(paths)
  await supabase.from('walk_episodes').delete().eq('user_id', userId).in('spark_id', old.map(o => o.spark_id))
}

export async function makeWalkEpisode(supabase: SupabaseClient, userId: string, sparkId: string | null, trace: string[] = []) {
  const started = Date.now()
  const deadline = started + TOTAL_BUDGET_MS
  const spark = await loadSpark(supabase, userId, sparkId)
  if (!spark) return { available: true, status: 'none' as const, error: 'no standing take', trace }

  const { data: existing, error: readErr } = await supabase.from('walk_episodes').select('spark_id, status, audio_path, seconds, carry, error, updated_at').eq('user_id', userId).eq('spark_id', spark.id).maybeSingle()
  if (notSetUp(readErr)) return { available: false, trace }
  const current = await view(supabase, existing as EpisodeRow | null)
  if (current.status === 'ready' || current.status === 'making') return { ...current, trace }

  const mark = (fields: Record<string, unknown>) => supabase.from('walk_episodes')
    .upsert({ user_id: userId, spark_id: spark.id, updated_at: new Date().toISOString(), ...fields }, { onConflict: 'spark_id' })
  const { error: markErr } = await mark({ status: 'making', error: null })
  if (notSetUp(markErr)) return { available: false, trace }
  if (markErr) throw new Error(`walk_episodes write failed: ${markErr.message}`)

  try {
    const input = await walkInput(supabase, userId, spark)
    trace.push(`take: "${spark.text.slice(0, 80)}" with ${input.notes?.length ?? 0} notes`)
    const script = await writeScript(input, deadline, trace)
    const { wav, seconds, model } = await speakScript(script.turns, deadline - Date.now(), trace)
    const path = `${userId}/walk/${spark.id}.wav`
    const { error: upErr } = await supabase.storage.from(VOICE_BUCKET).upload(path, wav, { contentType: 'audio/wav', upsert: true })
    if (upErr) throw new Error(`upload to the voice bucket failed: ${upErr.message}`)
    const { error: readyErr } = await mark({ status: 'ready', audio_path: path, seconds: Math.round(seconds), carry: script.carry, script: { turns: script.turns, model }, error: null })
    if (readyErr) throw new Error(`walk_episodes ready write failed: ${readyErr.message}`)
    trace.push(`ready in ${((Date.now() - started) / 1000).toFixed(1)}s`)
    await prune(supabase, userId).catch(e => trace.push(`prune failed: ${e instanceof Error ? e.message : String(e)}`))
    return { available: true, status: 'ready' as const, url: await signed(supabase, path), seconds: Math.round(seconds), carry: script.carry, trace }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    trace.push(`FAILED: ${message}`)
    console.error('[walk-episode]', trace.join(' | '))
    await mark({ status: 'failed', error: message.slice(0, 500) })
    return { available: true, status: 'failed' as const, error: message, trace }
  }
}

export async function handleWalkEpisode(req: VercelRequest, res: VercelResponse, supabase: SupabaseClient, userId: string) {
  const raw = req.method === 'GET' ? req.query.spark_id : (req.body ?? {}).spark_id
  const sparkId = typeof raw === 'string' && SPARK_ID.test(raw) ? raw : null
  if (raw && !sparkId) return res.status(400).json({ error: 'bad spark_id' })

  if (req.method === 'GET') {
    if (!sparkId) return res.status(400).json({ error: 'spark_id required' })
    const { data, error } = await supabase.from('walk_episodes').select('spark_id, status, audio_path, seconds, carry, error, updated_at').eq('user_id', userId).eq('spark_id', sparkId).maybeSingle()
    if (notSetUp(error)) return res.status(200).json({ available: false })
    if (error) return res.status(500).json({ error: error.message })
    return res.status(200).json(await view(supabase, data as EpisodeRow | null))
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST' })
  try {
    return res.status(200).json(await makeWalkEpisode(supabase, userId, sparkId))
  } catch (e) {
    return res.status(500).json({ error: e instanceof Error ? e.message : String(e) })
  }
}
