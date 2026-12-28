/**
 * Venn Podcast Studio — on-demand two-voice audio episodes tailored to the
 * intersection of the listener's projects, notes, reading, and taste.
 *
 * Route: `utilities?resource=venn-podcast`
 *   GET                → { available, episodes: VennEpisodeView[] }
 *   GET ?id=<uuid>     → { available, episode: VennEpisodeView | null }
 *   POST { mode, length?, project_id?, project_ids?, prompt? }
 *                      → creates + brews an episode, returning the finished view
 *   DELETE ?id=<uuid>  → deletes an episode and its audio object
 *
 * Audio lives in the private `voice` bucket under `<user_id>/venn/<id>.wav`.
 * The last KEEP_AUDIO_EPISODES keep their audio in storage; older episodes keep
 * their title, summary, threads, outside_lens, carry, and script forever.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { SupabaseClient } from '@supabase/supabase-js'
import { waitUntil } from '@vercel/functions'
import webpush from 'web-push'
import { type ParsedVennScript } from './venn-script.js'
import { orderViews } from './venn-shape.js'
import { buildInsightPrompt } from './venn-insight.js'
import { draftInsightScript, liveInsightDraftDeps } from './venn-gates.js'
import { buildEpisodePlan } from './venn-plan.js'
import { speakScript } from './walk-tts.js'
import { HOSTS, type Who } from './walk-script.js'
import { VOICE_BUCKET } from './voice-audio.js'
import { gatherCorpus, type VennMode } from './venn-corpus.js'
import { type VennLength } from './venn-prompt.js'
import { matchCarryProject } from './venn-carry.js'
import { varietyReport, type EpisodeSource } from './venn-recipe.js'
import { type GraphNode, type Usage } from './venn-graph.js'
import { loadGraphNodes, loadUsage, recordUse } from './venn-thread.js'

export type { VennMode, VennLength }
export type VennStatus = 'making' | 'ready' | 'failed'

interface ScriptTurnView {
  who: Who
  speaker: string
  line: string
  start_sec?: number
}

interface EpisodeScriptView {
  turns: ScriptTurnView[]
}

interface EpisodeRow {
  id: string
  mode: VennMode
  length: VennLength
  status: VennStatus
  stage: string | null
  title: string | null
  summary: string | null
  threads: string[] | null
  outside_lens: string | null
  carry: string | null
  project_id: string | null
  prompt: string | null
  audio_path: string | null
  seconds: number | null
  script: unknown
  error: string | null
  created_at: string
  updated_at: string
}

const SIGNED_FOR_S = 3600
const MAKING_STALE_MS = 4 * 60_000
const KEEP_AUDIO_EPISODES = 12
const TOTAL_BUDGET_MS = 240_000
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MODES = new Set<VennMode>(['venn', 'project', 'weekly', 'custom'])

const SELECT_COLS =
  'id, mode, length, status, stage, title, summary, threads, outside_lens, carry, project_id, prompt, audio_path, seconds, script, error, created_at, updated_at'

function formatScript(raw: unknown): EpisodeScriptView | null {
  if (!raw || typeof raw !== 'object') return null
  const rawTurns = (raw as { turns?: unknown }).turns
  if (!Array.isArray(rawTurns)) return null
  const turns: ScriptTurnView[] = []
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
    const startSec =
      typeof t.start_sec === 'number' && Number.isFinite(t.start_sec) && t.start_sec >= 0
        ? t.start_sec
        : undefined
    turns.push(startSec !== undefined ? { who, speaker: HOSTS[who], line, start_sec: startSec } : { who, speaker: HOSTS[who], line })
  }
  return turns.length > 0 ? { turns } : null
}

function extractSources(raw: unknown): EpisodeSource[] {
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

function notSetUp(error: { code?: string } | null | undefined): boolean {
  return ['42P01', 'PGRST205', '42703', 'PGRST204'].includes(error?.code ?? '')
}

async function signed(supabase: SupabaseClient, path: string | null): Promise<string | null> {
  if (!path) return null
  const { data } = await supabase.storage.from(VOICE_BUCKET).createSignedUrl(path, SIGNED_FOR_S)
  return data?.signedUrl ?? null
}

async function toView(supabase: SupabaseClient, row: EpisodeRow) {
  const stale = row.status === 'making' && Date.now() - Date.parse(row.updated_at) > MAKING_STALE_MS
  const status: VennStatus = stale ? 'failed' : row.status
  const rawObj = (row.script && typeof row.script === 'object' ? row.script : {}) as Record<string, unknown>
  const previewPath = status === 'making' && typeof rawObj.preview_path === 'string' ? rawObj.preview_path : null
  const [url, previewUrl] = await Promise.all([
    status === 'ready' && row.audio_path ? signed(supabase, row.audio_path) : Promise.resolve(null),
    previewPath ? signed(supabase, previewPath) : Promise.resolve(null),
  ])
  return {
    id: row.id,
    mode: row.mode,
    length: row.length,
    status,
    stage: status === 'making' ? (row.stage ?? 'gathering') : null,
    title: row.title,
    summary: row.summary,
    threads: Array.isArray(row.threads) ? row.threads.filter((t): t is string => typeof t === 'string') : [],
    outside_lens: row.outside_lens,
    carry: row.carry,
    project_id: row.project_id,
    prompt: row.prompt,
    seconds: row.seconds,
    script: formatScript(row.script),
    sources: extractSources(row.script),
    url,
    preview_url: previewUrl,
    preview_seconds: typeof rawObj.preview_seconds === 'number' ? rawObj.preview_seconds : null,
    audio_expired: status === 'ready' && !row.audio_path,
    error: status === 'failed' ? (stale ? 'Timed out while brewing — tap to try again.' : row.error) : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

async function notifyEpisodeReady(supabase: SupabaseClient, userId: string, title: string | null): Promise<void> {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  if (!pub || !priv) return
  try {
    webpush.setVapidDetails('mailto:your@email.com', pub, priv)
    const { data: subscriptions } = await supabase
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('user_id', userId)
    if (!subscriptions?.length) return
    const payload = JSON.stringify({
      title: 'Your walk episode is ready',
      body: title || 'Ready to play',
      url: '/podcast',
    })
    await Promise.allSettled(
      (subscriptions as { id: string; endpoint: string; p256dh: string; auth: string }[]).map(async sub => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
          )
        } catch (err: any) {
          if (err?.statusCode === 410 || err?.statusCode === 404) {
            await supabase.from('push_subscriptions').delete().eq('id', sub.id)
          }
        }
      }),
    )
  } catch {
    // Silent fallback: push issues must never affect episode creation.
  }
}

async function pruneOldAudio(supabase: SupabaseClient, userId: string) {
  const [{ data }, { data: clipMems }, { data: recentFinished }] = await Promise.all([
    supabase
      .from('venn_episodes')
      .select('id, audio_path, script')
      .eq('user_id', userId)
      .eq('status', 'ready')
      .not('audio_path', 'is', null)
      .order('created_at', { ascending: false })
      .range(KEEP_AUDIO_EPISODES, KEEP_AUDIO_EPISODES + 50),
    supabase
      .from('memories')
      .select('source_reference, tags')
      .eq('user_id', userId)
      .contains('tags', ['podcast-clip'])
      .limit(200),
    supabase
      .from('venn_episodes')
      .select('id, updated_at')
      .eq('user_id', userId)
      .in('status', ['ready', 'failed'])
      .order('updated_at', { ascending: false })
      .limit(20),
  ])

  const clippedEpisodeIds = new Set<string>()
  for (const m of (clipMems ?? []) as { source_reference?: { type?: string; id?: string; episode_id?: string } | null; tags?: string[] | null }[]) {
    if (typeof m.source_reference?.episode_id === 'string' && m.source_reference.episode_id) {
      clippedEpisodeIds.add(m.source_reference.episode_id)
    }
    if (m.source_reference?.type !== 'project' && typeof m.source_reference?.id === 'string' && m.source_reference.id) {
      clippedEpisodeIds.add(m.source_reference.id)
    }
    for (const tag of m.tags ?? []) {
      if (tag.startsWith('podcast-ep:') && tag.length > 11) {
        clippedEpisodeIds.add(tag.slice(11))
      }
    }
  }

  const old = ((data ?? []) as { id: string; audio_path: string | null; script?: unknown }[]).filter(row => {
    const scriptObj = row.script && typeof row.script === 'object' ? (row.script as { shared_at?: unknown }) : {}
    if (scriptObj.shared_at) return false
    if (clippedEpisodeIds.has(row.id)) return false
    return true
  })

  if (old.length) {
    const paths = old.map(o => o.audio_path).filter((p): p is string => !!p)
    if (paths.length) await supabase.storage.from(VOICE_BUCKET).remove(paths)
    await supabase
      .from('venn_episodes')
      .update({ audio_path: null })
      .eq('user_id', userId)
      .in('id', old.map(o => o.id))
  }

  // Clean up stale preview files for episodes finished >10 min ago
  const cutoff = Date.now() - 10 * 60_000
  const stalePreviewPaths: string[] = []
  for (const ep of (recentFinished ?? []) as { id: string; updated_at: string }[]) {
    if (Date.parse(ep.updated_at) < cutoff) {
      stalePreviewPaths.push(`${userId}/venn/${ep.id}.preview.mp3`, `${userId}/venn/${ep.id}.preview.wav`)
    }
  }
  if (stalePreviewPaths.length) {
    await supabase.storage.from(VOICE_BUCKET).remove(stalePreviewPaths).catch(() => {})
  }
}

export async function handleVennPodcast(
  req: VercelRequest,
  res: VercelResponse,
  supabase: SupabaseClient,
  userId: string,
) {
  if (req.method === 'GET') {
    const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : ''
    if (rawId) {
      if (!UUID_RE.test(rawId)) return res.status(400).json({ error: 'bad episode id' })
      const { data, error } = await supabase
        .from('venn_episodes')
        .select(SELECT_COLS)
        .eq('user_id', userId)
        .eq('id', rawId)
        .maybeSingle()
      if (notSetUp(error)) return res.status(200).json({ available: false, episode: null })
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({
        available: true,
        episode: data ? await toView(supabase, data as EpisodeRow) : null,
      })
    }

    const { data, error } = await supabase
      .from('venn_episodes')
      .select(SELECT_COLS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20)
    if (notSetUp(error)) return res.status(200).json({ available: false, episodes: [] })
    if (error) return res.status(500).json({ error: error.message })
    const rows = (data ?? []) as EpisodeRow[]
    const episodes = await Promise.all(rows.map(r => toView(supabase, r)))
    return res.status(200).json({ available: true, episodes })
  }

  if (req.method === 'DELETE') {
    const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : ''
    if (!UUID_RE.test(rawId)) return res.status(400).json({ error: 'bad episode id' })
    const { data } = await supabase
      .from('venn_episodes')
      .select('audio_path')
      .eq('user_id', userId)
      .eq('id', rawId)
      .maybeSingle()
    const path = (data as { audio_path?: string | null } | null)?.audio_path
    const toRemove = [
      ...(path ? [path] : []),
      `${userId}/venn/${rawId}.preview.mp3`,
      `${userId}/venn/${rawId}.preview.wav`,
    ]
    await supabase.storage.from(VOICE_BUCKET).remove(toRemove).catch(() => {})
    const { error } = await supabase.from('venn_episodes').delete().eq('user_id', userId).eq('id', rawId)
    if (error) return res.status(500).json({ error: error.message })
    return res.status(200).json({ deleted: true })
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'GET, POST, or DELETE' })

  const body = (req.body ?? {}) as {
    mode?: string
    length?: string
    project_id?: string | null
    project_ids?: string[]
    prompt?: string | null
  }

  const mode: VennMode = MODES.has(body.mode as VennMode) ? (body.mode as VennMode) : 'venn'
  const length: VennLength = body.length === 'deep' ? 'deep' : 'quick'
  const projectId = typeof body.project_id === 'string' && UUID_RE.test(body.project_id) ? body.project_id : null
  const projectIds = Array.isArray(body.project_ids)
    ? body.project_ids.filter((id): id is string => typeof id === 'string' && UUID_RE.test(id)).slice(0, 4)
    : []
  const customPrompt = typeof body.prompt === 'string' && body.prompt.trim() ? body.prompt.trim().slice(0, 300) : null

  // Guard: prevent accidental double-taps from brewing two episodes at once.
  const { data: activeMaking, error: checkErr } = await supabase
    .from('venn_episodes')
    .select(SELECT_COLS)
    .eq('user_id', userId)
    .eq('status', 'making')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (notSetUp(checkErr)) return res.status(200).json({ available: false })
  if (activeMaking) {
    const row = activeMaking as EpisodeRow
    if (Date.now() - Date.parse(row.updated_at) <= MAKING_STALE_MS) {
      return res.status(200).json({ available: true, already_making: true, episode: await toView(supabase, row) })
    }
    // Mark stale row as failed before starting a fresh one
    await supabase
      .from('venn_episodes')
      .update({ status: 'failed', error: 'Timed out while brewing.', updated_at: new Date().toISOString() })
      .eq('id', row.id)
  }

  const started = Date.now()
  const deadline = started + TOTAL_BUDGET_MS
  const trace: string[] = []
  // Seconds in each step, so "why did it take 3 minutes" has an answer.
  const timings: Record<string, number> = {}
  let lapAt = started
  const lap = (label: string) => {
    const now = Date.now()
    timings[label] = Math.round((now - lapAt) / 100) / 10
    lapAt = now
  }
  const timingsLine = () => `timings: ${Object.entries(timings).map(([k, v]) => `${k} ${v}s`).join(', ')} | total ${Math.round((Date.now() - started) / 100) / 10}s`

  const { data: inserted, error: insertErr } = await supabase
    .from('venn_episodes')
    .insert({
      user_id: userId,
      mode,
      length,
      status: 'making',
      stage: 'gathering',
      project_id: projectId,
      prompt: customPrompt,
    })
    .select(SELECT_COLS)
    .single()

  if (insertErr || !inserted) {
    return res.status(500).json({ error: insertErr?.message ?? 'Could not start episode' })
  }

  const episodeId = (inserted as EpisodeRow).id
  const updateRow = (fields: Record<string, unknown>) =>
    supabase
      .from('venn_episodes')
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq('id', episodeId)

  try {
    const [corpus, nodes] = await Promise.all([
      gatherCorpus(supabase, userId, mode, projectId, projectIds),
      loadGraphNodes(supabase, userId).catch(() => [] as GraphNode[]),
    ])
    const usage: Usage = await loadUsage(supabase, userId, corpus.pastRecipes).catch(() => new Map())
    lap('gather')
    trace.push(`corpus: ${corpus.focusProjects.length} focus, ${corpus.recentNotes.length} recent notes, ${corpus.olderNotes.length} older, ${corpus.taste.length} taste, ${nodes.length} graph nodes`)

    const { plan, recipe, pick, anchor, sources } = await buildEpisodePlan({
      mode,
      length,
      projectId,
      projectIds,
      customPrompt,
      corpus,
      nodes,
      usage,
      deadline,
      trace,
      lap,
    })

    trace.push(`recipe: ${recipe.format}${recipe.thread ? ` (${recipe.thread.pool}: ${1 + recipe.thread.links.length} things, ${recipe.thread.outside.length} outside, ${sources.length} sources)` : ''} on ${recipe.anchor_title ?? 'no project'}${corpus.lastTry ? ' | opens on the last try' : ''}`)
    trace.push(varietyReport([recipe, ...corpus.pastRecipes]).line)
    // The recipe column comes with 20261213_venn_recipe.sql; without it, carry on.
    const { error: recipeErr } = await updateRow({ stage: 'writing', recipe })
    if (recipeErr) await updateRow({ stage: 'writing' })

    const things = plan.things
    const talkBack = plan.talkBack ?? null
    const showMemoryLines = (plan.showMemory ?? []).map(
      m => `Past episode "${m.title}"${m.anchorTitle ? ` (${m.anchorTitle})` : ''}${m.carry ? ` ended on "${m.carry}"` : ''}`,
    )
    const lastTryLine = plan.lastTry
      ? `Last episode's step on ${plan.lastTry.project}: "${plan.lastTry.carry}" → they replied: "${plan.lastTry.said}"`
      : ''
    // Only raw notes are protected from being read back verbatim; a short Talk Back reply can be referenced cleanly.
    const theirWords = [...things.filter(t => t.kind === 'memory').map(t => t.said), anchor?.lastSaid ?? ''].filter(Boolean)
    const outsideClaims = plan.outside.map(o => o.claim)
    const allowed = [
      ...theirWords,
      talkBack?.said ?? '',
      ...things.map(t => t.said),
      ...things.map(t => t.title),
      plan.state ?? '',
      plan.dossierBlock ?? '',
      plan.customPrompt ?? '',
      lastTryLine,
      ...showMemoryLines,
      anchor?.description ?? '',
      talkBack?.episodeTitle ?? '',
      talkBack?.carry ?? '',
      ...outsideClaims,
    ]
    const told = orderViews(plan.shape, outsideClaims)
    trace.push(`ending: ${plan.ending}${plan.state ? '' : ' (no project state)'}${talkBack ? ' | picks up Talk Back' : ''}`)
    const sourceThings = [
      ...things.map(t => `${t.title}. ${t.said}${t.month ? ` (${t.month})` : ''}`),
      ...(plan.dossierBlock ? [plan.dossierBlock] : []),
      ...(plan.customPrompt ? [`Listener requested topic: ${plan.customPrompt}`] : []),
      ...(lastTryLine ? [lastTryLine] : []),
      ...showMemoryLines,
      ...(talkBack ? [`Their Talk Back reply after "${talkBack.episodeTitle}": ${talkBack.said}`] : []),
    ]

    const maxTurns = length === 'deep' ? 54 : 40
    const maxTokens = length === 'deep' ? 8192 : 6144
    const parsed: ParsedVennScript = await draftInsightScript(
      buildInsightPrompt(plan),
      {
        maxTurns,
        deadline,
        trace,
        theirWords,
        allowed,
        known: told,
        lap,
        sources: { things: sourceThings, state: plan.state, outside: told },
      },
      liveInsightDraftDeps(maxTokens, length === 'quick'),
    )

    const resolvedProjectId = projectId ?? recipe.anchor_id ?? matchCarryProject(parsed.carry_project, corpus.making)
    await updateRow({
      stage: 'recording',
      title: parsed.title,
      summary: parsed.summary,
      threads: parsed.threads,
      outside_lens: parsed.outside_lens,
      carry: parsed.carry,
      script: { turns: parsed.turns, sources },
      // Keep the episode wired to its active anchor project so Walk Mode's
      // "Catch a thought" and the Studio Desk's "Ana & Cal asked" stay aligned.
      project_id: resolvedProjectId,
    })

    const { audio, contentType, ext, seconds, model, turnStartSeconds } = await speakScript(
      parsed.turns,
      deadline - Date.now(),
      trace,
      {
        onFirstChunk: async (preview) => {
          const previewPath = `${userId}/venn/${episodeId}.preview.${preview.ext}`
          const { error: prevUpErr } = await supabase.storage
            .from(VOICE_BUCKET)
            .upload(previewPath, preview.audio, { contentType: preview.contentType, upsert: true })
          if (prevUpErr) return
          await updateRow({
            stage: 'streaming',
            script: {
              turns: parsed.turns,
              sources,
              preview_path: previewPath,
              preview_seconds: Math.round(preview.seconds),
            },
          })
        },
      },
    )

    lap('voice')
    const timedTurns = parsed.turns.map((turn, idx) => {
      const startSec = turnStartSeconds[idx]
      return typeof startSec === 'number' && Number.isFinite(startSec)
        ? { ...turn, start_sec: startSec }
        : turn
    })

    await updateRow({ stage: 'uploading' })
    const path = `${userId}/venn/${episodeId}.${ext}`
    const { error: upErr } = await supabase.storage
      .from(VOICE_BUCKET)
      .upload(path, audio, { contentType, upsert: true })
    if (upErr) throw new Error(`Audio upload failed: ${upErr.message}`)
    lap('upload')

    const { data: readyRow, error: readyErr } = await supabase
      .from('venn_episodes')
      .update({
        status: 'ready',
        stage: null,
        audio_path: path,
        seconds: Math.round(seconds),
        script: { turns: timedTurns, model, sources },
        error: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', episodeId)
      .select(SELECT_COLS)
      .single()

    if (readyErr || !readyRow) throw new Error(readyErr?.message ?? 'Could not finalise episode')

    // Quiet push notification when the episode finishes brewing.
    waitUntil(notifyEpisodeReady(supabase, userId, (readyRow as EpisodeRow).title).catch(() => {}))

    // Save the hosts' pointed question back onto the target project's Living Dossier
    // only when this episode was actually about that project.
    const hostTargetId = (readyRow as EpisodeRow).project_id ?? projectId ?? recipe.anchor_id ?? null
    const hostQ = parsed.host_question || (/\?\s*$/.test(parsed.carry) ? parsed.carry : null)
    if (hostTargetId && hostQ) {
      waitUntil((async () => {
        const { data: proj } = await supabase
          .from('projects')
          .select('metadata')
          .eq('id', hostTargetId)
          .eq('user_id', userId)
          .single()
        if (!proj) return
        const meta = (proj.metadata && typeof proj.metadata === 'object' ? proj.metadata : {}) as Record<string, unknown>
        const prevDossier = (meta.dossier && typeof meta.dossier === 'object' ? meta.dossier : {}) as Record<string, unknown>
        const nowIso = new Date().toISOString()
        await supabase
          .from('projects')
          .update({
            metadata: {
              ...meta,
              dossier: {
                vision: typeof prevDossier.vision === 'string' ? prevDossier.vision : '',
                tension: typeof prevDossier.tension === 'string' ? prevDossier.tension : '',
                taste_anchors: Array.isArray(prevDossier.taste_anchors) ? prevDossier.taste_anchors : [],
                anti_goals: Array.isArray(prevDossier.anti_goals) ? prevDossier.anti_goals : [],
                ...prevDossier,
                host_question: hostQ,
                host_question_at: nowIso,
                updated_at: typeof prevDossier.updated_at === 'string' ? prevDossier.updated_at : nowIso,
              },
            },
          })
          .eq('id', hostTargetId)
          .eq('user_id', userId)
      })().catch(() => {}))
    }

    trace.push(timingsLine())
    // Best effort: the recipe column keeps how long each step took.
    await updateRow({ recipe: { ...recipe, timings } }).then(() => {}, () => {})
    // Only a finished episode uses up its material (podcast_uses; a missing table is fine).
    if (pick) await recordUse(supabase, userId, usage, pick).catch(() => {})
    await pruneOldAudio(supabase, userId).catch(() => {})
    return res.status(200).json({ available: true, episode: await toView(supabase, readyRow as EpisodeRow), trace })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    trace.push(timingsLine())
    console.error('[venn-podcast]', message, trace.join(' | '))
    const { data: failedRow } = await supabase
      .from('venn_episodes')
      .update({ status: 'failed', stage: null, error: message.slice(0, 400), updated_at: new Date().toISOString() })
      .eq('id', episodeId)
      .select(SELECT_COLS)
      .single()
    return res.status(200).json({
      available: true,
      episode: failedRow ? await toView(supabase, failedRow as EpisodeRow) : null,
      error: message,
      trace,
    })
  }
}
