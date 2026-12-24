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
import { bookTitle, draftCheckedScript, type ParsedVennScript } from './venn-script.js'
import { orderViews, keepFor, pickLead, pickShape, settleShape } from './venn-shape.js'
import { buildInsightPrompt, endingFor, liveInsightDeps, pickConnectedThread, stateBlock, type InsightPlan } from './venn-insight.js'
import { draftInsightScript, liveInsightDraftDeps } from './venn-gates.js'
import { speakScript } from './walk-tts.js'
import { HOSTS, type Who } from './walk-script.js'
import { VOICE_BUCKET } from './voice-audio.js'
import { gatherCorpus, type VennMode } from './venn-corpus.js'
import { buildVennPrompt, type VennLength } from './venn-prompt.js'
import { matchCarryProject, type MakingProject } from './venn-carry.js'
import { pickRecipe, varietyReport, type Recipe } from './venn-recipe.js'
import { nearestMaking, pickThread, threadCaptures, threadRecipe, toItem, type ThreadPick, type Usage } from './venn-graph.js'
import { loadGraphNodes, loadUsage, recordUse } from './venn-thread.js'
import { findOutsideMaterial } from './venn-research.js'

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
  const url = status === 'ready' && row.audio_path ? await signed(supabase, row.audio_path) : null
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
    url,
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
  const { data } = await supabase
    .from('venn_episodes')
    .select('id, audio_path')
    .eq('user_id', userId)
    .eq('status', 'ready')
    .not('audio_path', 'is', null)
    .order('created_at', { ascending: false })
    .range(KEEP_AUDIO_EPISODES, KEEP_AUDIO_EPISODES + 50)

  const old = (data ?? []) as { id: string; audio_path: string | null }[]
  if (!old.length) return
  const paths = old.map(o => o.audio_path).filter((p): p is string => !!p)
  if (paths.length) await supabase.storage.from(VOICE_BUCKET).remove(paths)
  await supabase
    .from('venn_episodes')
    .update({ audio_path: null })
    .eq('user_id', userId)
    .in('id', old.map(o => o.id))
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
    if (path) await supabase.storage.from(VOICE_BUCKET).remove([path]).catch(() => {})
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
    const corpus = await gatherCorpus(supabase, userId, mode, projectId, projectIds)
    lap('gather')
    trace.push(`corpus: ${corpus.focusProjects.length} focus, ${corpus.recentNotes.length} recent notes, ${corpus.olderNotes.length} older, ${corpus.taste.length} taste`)

    // The default episode: one insight from a trigger note and what it really
    // connects to, set against two outside views that disagree (venn-insight.ts).
    // Asked-for episodes (a project, a note, their own words) and a brand-new
    // user with too little to connect use the older recipe below.
    let recipe: Recipe | null = null
    let pick: ThreadPick | null = null
    let usage: Usage = new Map()
    let anchor: MakingProject | null = null
    let insightPath = false
    if (mode === 'venn' && !projectId && !customPrompt && projectIds.length === 0) {
      try {
        const nodes = await loadGraphNodes(supabase, userId)
        usage = await loadUsage(supabase, userId, corpus.pastRecipes)
        lap('graph')
        trace.push(`graph: ${nodes.length} things`)
        const found = await pickConnectedThread(nodes, usage, corpus.pastRecipes, trace, liveInsightDeps)
        lap('connection')
        if (found) {
          pick = found.pick
          const items = [toItem(pick.trigger), ...pick.links.map(l => toItem(l.node))]
          trace.push(`thread: ${pick.pool} trigger "${pick.trigger.title.slice(0, 40)}" links ${pick.links.map(l => `${l.node.kind}:${l.node.title.slice(0, 30)} ${l.sim.toFixed(2)}`).join(', ')}`)
          // How this one is laid out is picked in code, away from the last two, before the search
          // (a 'fan' keeps three views); it settles on what the web check actually passed.
          const pastShapes = corpus.pastRecipes.map(r => ({ shape: r.thread?.shape ?? null, lead: r.thread?.lead ?? null }))
          const planned = pickShape(pastShapes, 3)
          const outside = await findOutsideMaterial(items, corpus.pastEpisodes.map(e => e.outside_lens).filter((l): l is string => !!l), deadline, trace, undefined, found.connection.question, keepFor(planned))
          lap('research')
          const shape = settleShape(planned, outside.claims.length, pastShapes)
          const lead = pickLead(pastShapes)
          trace.push(`shape: ${shape} (planned ${planned}, ${outside.claims.length} views), ${lead === 'A' ? 'A' : 'B'} tells it`)
          const nearest = nearestMaking(pick, nodes, corpus.pastRecipes)
          anchor = nearest ? corpus.making.find(m => m.id === nearest.id) ?? null : null
          recipe = threadRecipe(pick, { ...outside, shared: found.connection.shared, shape, lead }, anchor)
          insightPath = true
        } else {
          // Never leave the user empty-handed when they explicitly asked for an episode:
          // fall through to pickRecipe below (active project, books, taste, far pool).
          trace.push('graph: no connected thread passed — falling back to pickRecipe')
        }
      } catch (e) {
        pick = null
        trace.push(`graph failed: ${e instanceof Error ? e.message.slice(0, 80) : String(e)}`)
      }
    }
    // Otherwise code picks the project, its problem, a far thing and a far field (venn-recipe.ts).
    if (!recipe) {
      recipe = pickRecipe({
        making: corpus.making,
        liveId: corpus.liveId,
        forcedAnchorId: projectId,
        farPool: corpus.farPool,
        books: corpus.books,
        patterns: corpus.patterns,
        past: corpus.pastRecipes,
      })
    }
    trace.push(`recipe: ${recipe.format}${recipe.thread ? ` (${recipe.thread.pool}: ${1 + recipe.thread.links.length} things, ${recipe.thread.outside.length} outside)` : recipe.pattern ? ` (“${recipe.pattern.name.slice(0, 50)}” · ${recipe.pattern.evidence.length} captures)` : ''} on ${recipe.anchor_title ?? 'no project'} | field ${recipe.field ?? 'none'} | far ${recipe.far ? `${recipe.far.kind}: ${recipe.far.text.slice(0, 60)}` : 'none'}${corpus.lastTry ? ' | opens on the last try' : ''}`)
    trace.push(varietyReport([recipe, ...corpus.pastRecipes]).line)
    // The recipe column comes with 20261213_venn_recipe.sql; without it, carry on.
    const { error: recipeErr } = await updateRow({ stage: 'writing', recipe })
    if (recipeErr) await updateRow({ stage: 'writing' })

    let parsed: ParsedVennScript
    if (insightPath && recipe.thread) {
      const th = recipe.thread
      const things = [th.trigger, ...th.links]
      const state = stateBlock(anchor)
      // A step needs their own last words on the project to rest on; a description alone makes homework.
      const ending = endingFor(corpus.pastEpisodes.map(e => e.carry), !!state && !!anchor?.lastSaid)
      const talkBack = corpus.pendingTalkBack ?? null
      const plan: InsightPlan = {
        things,
        question: th.question ?? '',
        shared: th.shared ?? null,
        outside: th.outside.map((claim, i) => ({ claim, stance: th.stances?.[i] ?? '' })),
        // The project only enters when the ending is a step on it; otherwise it was shoehorned in.
        state: ending === 'step' ? state : null,
        anchorTitle: anchor?.title ?? null,
        ending,
        shape: th.shape ?? 'versus',
        lead: th.lead ?? 'A',
        past: corpus.pastEpisodes.map(e => ({ title: e.title, summary: e.summary })),
        talkBack,
      }
      // Only raw notes are protected from being read back verbatim; a short Talk Back reply can be referenced cleanly.
      const theirWords = [...things.filter(t => t.kind === 'memory').map(t => t.said), anchor?.lastSaid ?? ''].filter(Boolean)
      const allowed = [...theirWords, talkBack?.said ?? '', ...things.map(t => t.said), ...things.map(t => t.title), plan.state ?? '', anchor?.description ?? '', talkBack?.episodeTitle ?? '', talkBack?.carry ?? '', ...th.outside]
      // Only the views this shape actually tells are sources (a one-case episode leaves the other out).
      const told = orderViews(plan.shape, th.outside)
      trace.push(`ending: ${ending}${state ? '' : ' (no project state)'}${talkBack ? ' | picks up Talk Back' : ''}`)
      const sourceThings = [
        ...things.map(t => `${t.title}. ${t.said}${t.month ? ` (${t.month})` : ''}`),
        ...(talkBack ? [`Their Talk Back reply after "${talkBack.episodeTitle}": ${talkBack.said}`] : []),
      ]
      parsed = await draftInsightScript(
        buildInsightPrompt(plan),
        {
          maxTurns: 40, deadline, trace, theirWords, allowed, known: told, lap,
          sources: { things: sourceThings, state: plan.state, outside: told },
        },
        liveInsightDraftDeps(8192),
      )
    } else {
      const prompt = buildVennPrompt(mode, length, corpus, customPrompt, recipe)
      const maxTurns = length === 'deep' ? 74 : 44
      parsed = await draftCheckedScript(prompt, {
        maxTurns,
        maxTokens: length === 'deep' ? 8192 : 4096,
        deadline,
        hasTaste: corpus.taste.length > 0,
        trace,
        past: corpus.pastEpisodes.map(e => ({ title: e.title, summary: e.summary })),
        book: recipe.format === 'book' && recipe.far ? bookTitle(recipe.far.text) : null,
        captures: recipe.thread ? threadCaptures(recipe.thread) : recipe.pattern?.evidence,
        // The outside cases were checked when they were found; the script may copy them.
        known: recipe.thread?.outside,
        minWords: recipe.thread ? (recipe.thread.outside.length ? 500 : 300) : undefined,
      })
      lap('draft')
    }

    await updateRow({
      stage: 'recording',
      title: parsed.title,
      summary: parsed.summary,
      threads: parsed.threads,
      outside_lens: parsed.outside_lens,
      carry: parsed.carry,
      // The project a step is tried on, so Talk back can be an Update on it. A question to
      // think about belongs to no project.
      project_id: insightPath && /\?\s*$/.test(parsed.carry)
        ? null
        : projectId ?? recipe.anchor_id ?? matchCarryProject(parsed.carry_project, corpus.making),
    })

    const { audio, contentType, ext, seconds, model, turnStartSeconds } = await speakScript(parsed.turns, deadline - Date.now(), trace)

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
        script: { turns: timedTurns, model },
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
    // so it greets the user on the Studio Desk after their walk.
    const hostTargetId = (readyRow as EpisodeRow).project_id ?? projectId ?? recipe.anchor_id ?? corpus.liveId ?? null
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
