/**
 * Utilities API - Consolidated endpoint for small utility functions
 *
 * Resources in one file (respecting 12-API cap):
 *   POST ?resource=shape-project            — One dump in, a whole project out (title, labels, steps)
 *   POST ?resource=upload-image             — Generate signed upload URL for images (and audio clips)
 *   GET/POST/DELETE ?resource=outputs       — What you made: photos/audio attached to a project
 *   POST ?resource=find-outside             — Weekly cron: one outside find for the live project
 *   GET/POST ?resource=outside-find         — Read / resolve this week's outside find
 *   GET  ?resource=book-search&q=...        — Google Books auto-complete
 *   POST ?resource=refine-idea              — Reshape an idea given voice feedback
 *   GET  ?resource=project-ideas             — Latest batch of generated project ideas
 *   POST ?resource=project-ideas-feedback    — Mark an idea saved/rejected/built
 *   POST ?resource=generate-project-ideas    — Generate a fresh batch (cron + manual)
 *   GET  ?resource=idea-prompt               — User's custom "suggest an idea" brief (+ default)
 *   POST ?resource=idea-prompt               — Update or reset the brief (null/empty = reset)
 *
 *   -- Execution rebuild (SPEC.md) — folded in here rather than as their own
 *   -- files (sessions.ts / sparks.ts / proposals.ts) because that put the
 *   -- polymath deployment at 14 top-level api/*.ts files, over Vercel's
 *   -- 12-function cap and silently un-deployable. Bodies are otherwise
 *   -- unchanged from the original three files; see EXECUTION_SESSIONS_RESOURCES
 *   -- / EXECUTION_SPARKS_RESOURCES / EXECUTION_PROPOSALS_RESOURCES below for
 *   -- the exact resource lists each wrapped handler answers.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { GoogleGenAI } from '@google/genai'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getSupabaseClient } from './_lib/supabase.js'
import { getUserId } from './_lib/auth.js'
import { recordCarrySignal } from './_lib/carry-signal.js'
import { generateText } from './_lib/gemini-chat.js'
import { MODELS } from './_lib/models.js'
import { PLAIN_ENGLISH_RULES } from './_lib/plain-english.js'
import { DEFAULT_IDEA_BRIEF } from './_lib/project-ideas/default-prompt.js'
import { shapeProjectFromDump } from './_lib/project-shaping.js'
import { generateTaskSpine, toStoredTasks } from './_lib/task-spine.js'
import { writeNextMove, addFeedback, type NextMove } from './_lib/next-move.js'
import { loadMoveContext, saveMove, clearMove } from './_lib/next-move-store.js'
import { writeMoveFromSaid } from './_lib/move-from-said.js'
import { plainlyDone } from './_lib/move-said.js'
import { applySaidToMove } from './_lib/move-say.js'
import { normalizeTaskOrder } from './_lib/task-order.js'
import { readCycleState, cycleLabel, rollToNextCycle, lastCycleSteps } from './_lib/project-cycles.js'
import { bakeMull, loadTakeBrief, probeLatency, SHELF_LIFE_HOURS, NIGHTLY_BUDGET_MS, LIVE_BUDGET_MS } from './_lib/mull-generator.js'
import { runDriftDecay } from './_lib/drift-runner.js'
import { SPARK_RESPONSE_TAG, SPARK_CORRECTION_TAG } from './_lib/corpus-provenance.js'
import { handleProjectOutputs } from './_lib/project-outputs.js'
import { findOutside, handleOutsideFind } from './_lib/outside-find.js'
import { handleUpToSpeed } from './_lib/project-catchup-routes.js'
import { handleSeason } from './_lib/season-routes.js'
import { withErrorLog } from './_lib/error-log.js'
import { servable, holdsTheBake, pickToday, bankNeedsTakes } from './_lib/spark-servable.js'
import { repeatsAFact, fetchShownSparkTexts } from './_lib/fact-repeat.js'
import { insertSparks, topUpBank, lastBakeOnOpen } from './_lib/spark-bank.js'

/** Bearer-token cron auth, duplicated per-file to match this codebase's
 *  existing convention (projects.ts and idea-engine.ts each keep their own
 *  copy rather than sharing one from _lib). */
function getCronUserId(req: VercelRequest): string | null {
  const authHeader = req.headers.authorization
  const expectedToken = process.env.IDEA_ENGINE_SECRET
  if (!expectedToken || authHeader !== `Bearer ${expectedToken}`) return null
  return process.env.IDEA_ENGINE_USER_ID ?? null
}

const EXECUTION_SESSIONS_RESOURCES = new Set([
  'shape-project',
  'log-retro', 'declare-live',
  'harvest', 'mirror', 'book',
  'next-cycle', 'move',
])
const EXECUTION_SPARKS_RESOURCES = new Set(['bake', 'today', 'spotlight', 'respond', 'spark-followup', 'dismiss-spark', 'reroll-spark', 'spark-further', 'retire-and-rebake', 'topup-bank', 'take-brief', 'prompt-preview', 'carry-signal', 'project-update', 'project-updates', 'catch-up'])
const EXECUTION_PROPOSALS_RESOURCES = new Set([
  'drift-decay', 'reembed-articles', 'backfill-embeddings', 'reprocess-backlog',
])
export const config = {
  // Vercel caps execution at 60s by default. Bumped to 300s for
  // generate-project-ideas, which can run several Flash calls in a
  // retry loop. Other utilities resources run far shorter — bumping
  // the cap is harmless for them.
  maxDuration: 300,
  api: {
    bodyParser: {
      sizeLimit: '10mb',
    },
  },
}

async function route(req: VercelRequest, res: VercelResponse) {
  const resource = req.query.resource as string

  // Private "audience of one" share links: public reads MUST run before any getUserId gate.
  if (resource === 'public-episode') {
    const { handlePublicEpisode } = await import('./_lib/public-share.js')
    return handlePublicEpisode(req, res, getSupabaseClient())
  }
  if (resource === 'public-piece') {
    const { handlePublicPiece } = await import('./_lib/public-share.js')
    return handlePublicPiece(req, res, getSupabaseClient())
  }
  if (resource === 'share-link') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const { handleCreateShareLink } = await import('./_lib/public-share.js')
    return handleCreateShareLink(req, res, getSupabaseClient(), userId)
  }

  // Execution rebuild (SPEC.md) — routed by disjoint resource-name sets so
  // none of the checks below cost anything extra for the pre-existing
  // utilities resources.
  if (EXECUTION_SESSIONS_RESOURCES.has(resource)) return handleExecutionSessions(req, res)
  if (EXECUTION_SPARKS_RESOURCES.has(resource)) return handleExecutionSparks(req, res)
  if (EXECUTION_PROPOSALS_RESOURCES.has(resource)) return handleExecutionProposals(req, res)

  // Weekly, cron-only: one thing from outside for the live project.
  if (resource === 'find-outside') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const userId = getCronUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    return res.status(200).json(await findOutside(getSupabaseClient(), userId))
  }

  // Venn Podcast Studio: on-demand two-voice episodes from the intersection of
  // projects, notes, reading, and taste (venn-podcast.ts).
  if (resource === 'venn-podcast') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const { handleVennPodcast } = await import('./_lib/venn-podcast.js')
    return handleVennPodcast(req, res, getSupabaseClient(), userId)
  }

  // Thinking into making: a take's small act, help when stuck, the ledger
  // of what the pieces show (make-more-routes.ts).
  if (resource === 'take-act' || resource === 'stuck' || resource === 'ledger' || resource === 'first-make') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const { handleMakeMore } = await import('./_lib/make-more-routes.js')
    return handleMakeMore(req, res, getSupabaseClient(), userId)
  }

  if (resource === 'outside-find') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    return handleOutsideFind(req, res, getSupabaseClient(), userId)
  }

  // Themes (what an active project steers by) and the catch-up for a
  // project you've put down. See project-themes.ts / up-to-speed.ts.
  if (resource === 'season') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    return handleSeason(req, res, getSupabaseClient(), userId)
  }
  if (resource === 'studio-bench' || resource === 'studio-mode' || resource === 'studio-spark' || resource === 'studio-dossier') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const supabase = getSupabaseClient()
    const mod = await import('./_lib/studio-routes.js')
    if (resource === 'studio-bench') return mod.handleStudioBench(req, res, supabase, userId)
    if (resource === 'studio-mode') return mod.handleStudioMode(req, res, supabase, userId)
    if (resource === 'studio-dossier') return mod.handleStudioDossier(req, res, supabase, userId)
    return mod.handleStudioSpark(req, res, supabase, userId)
  }
  // The picture of them (portrait.ts): read by the "What it knows" page.
  if (resource === 'portrait') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const supabase = getSupabaseClient()
    const { loadPortrait, buildPortrait } = await import('./_lib/portrait.js')
    if (req.method === 'GET') {
      const portrait = await loadPortrait(supabase, userId)
      if (!portrait) {
        try {
          const { waitUntil } = await import('@vercel/functions')
          waitUntil(buildPortrait(supabase, userId, { force: true }).catch(() => null))
        } catch {
          void buildPortrait(supabase, userId, { force: true }).catch(() => null)
        }
      }
      return res.status(200).json({ portrait })
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST required' })
    return res.status(200).json({ portrait: await buildPortrait(supabase, userId, { force: true }) })
  }

  // Monthly 4-line postcard recap for Notes > Your year.
  if (resource === 'monthly-postcard') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const supabase = getSupabaseClient()
    const now = new Date()
    const monthParam = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
      ? req.query.month
      : `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
    const [yr, mo] = monthParam.split('-').map(Number)
    const start = new Date(Date.UTC(yr, mo - 1, 1))
    const end = new Date(Date.UTC(yr, mo, 1))
    const monthLabel = start.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

    const startIso = start.toISOString()
    const endIso = end.toISOString()

    const [memRes, projRes, listRes] = await Promise.all([
      supabase.from('memories').select('title, body, created_at').eq('user_id', userId).gte('created_at', startIso).lt('created_at', endIso).order('created_at', { ascending: false }).limit(30),
      supabase.from('projects').select('title, status, last_active, last_closeout_text').eq('user_id', userId).gte('last_active', startIso).lt('last_active', endIso).limit(15),
      supabase.from('list_items').select('content, status, metadata, created_at, updated_at').eq('user_id', userId).or(`and(created_at.gte.${startIso},created_at.lt.${endIso}),and(updated_at.gte.${startIso},updated_at.lt.${endIso})`).limit(25),
    ])

    const mems = (memRes.data ?? []) as any[]
    const projs = (projRes.data ?? []) as any[]
    const items = (listRes.data ?? []) as any[]

    if (mems.length + projs.length + items.length < 2) {
      return res.status(200).json({ postcard: null, month: monthParam, monthLabel })
    }

    const { generateText } = await import('./_lib/gemini-chat.js')
    const { parseModelJson } = await import('./_lib/schemas.js')
    const { PLAIN_ENGLISH_RULES } = await import('./_lib/plain-english.js')
    const { MODELS } = await import('./_lib/models.js')

    const notesText = mems.slice(0, 20).map(m => `- ${m.title ? `${m.title}: ` : ''}${String(m.body ?? '').slice(0, 140)}`).join('\n')
    const projText = projs.map(p => `- ${p.title} (${p.status})${p.last_closeout_text ? `: "${String(p.last_closeout_text).slice(0, 100)}"` : ''}`).join('\n')
    const itemText = items.map(i => {
      const stop = i.metadata?.stopped_reason || i.metadata?.stopped_note
      return `- ${i.content} (${i.status}${stop ? `, stopped: ${stop}` : ''})`
    }).join('\n')

    const prompt = `Write a short 4-line monthly postcard for ${monthLabel} based only on what this person actually captured, worked on, finished, or put down this month.

Notes:
${notesText || '(none)'}

Projects touched:
${projText || '(none)'}

Taste / reading items:
${itemText || '(none)'}

Rules:
- Return exactly 3 or 4 short, plain-English sentences (each under 20 words).
- Cover: what they moved forward, what they kept or put down, and one quiet thread running through the month.
- Be specific (use real names/titles from above), never generic praise or coaching.
${PLAIN_ENGLISH_RULES}

JSON only: { "lines": ["...", "...", "..."] }`

    try {
      const raw = await generateText(prompt, {
        responseFormat: 'json',
        model: MODELS.DEFAULT_CHAT,
        maxTokens: 512,
        timeoutMs: 12_000,
      })
      const parsed = parseModelJson(raw) as { lines?: unknown }
      const lines = Array.isArray(parsed?.lines)
        ? parsed.lines.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 4)
        : []
      return res.status(200).json({
        postcard: lines.length > 0 ? { month: monthParam, monthLabel, lines } : null,
      })
    } catch {
      return res.status(200).json({ postcard: null })
    }
  }

  // The parts of a project you tick off (project-parts.ts).
  if (resource === 'project-parts') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const supabase = getSupabaseClient()
    const projectId = req.method === 'GET' ? req.query.project_id : req.body?.project_id
    if (typeof projectId !== 'string' || !projectId) return res.status(400).json({ error: 'project_id required' })
    const { readParts, setPartLabels, tickPart } = await import('./_lib/project-parts.js')
    try {
      if (req.method === 'GET') {
        const { data } = await supabase.from('projects').select('metadata').eq('id', projectId).eq('user_id', userId).single()
        return res.status(200).json({ parts: readParts(data?.metadata) })
      }
      if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST required' })
      const { action, labels, id, done } = req.body || {}
      if (action === 'set' && Array.isArray(labels) && labels.every((l: unknown) => typeof l === 'string')) {
        return res.status(200).json({ parts: await setPartLabels(supabase, userId, projectId, labels) })
      }
      if (action === 'tick' && typeof id === 'string' && typeof done === 'boolean') {
        return res.status(200).json({ parts: await tickPart(supabase, userId, projectId, id, done) })
      }
      return res.status(400).json({ error: 'action must be set (labels) or tick (id, done)' })
    } catch (e) {
      return res.status(500).json({ error: e instanceof Error ? e.message : String(e) })
    }
  }

  // "What it is now" -- one paragraph per project (project-summary.ts).
  // GET drafts or refreshes it from the notes; POST {text} makes it theirs.
  if (resource === 'project-summary') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const supabase = getSupabaseClient()
    const projectId = (req.method === 'GET' ? req.query.project_id : req.body?.project_id)
    if (typeof projectId !== 'string' || !projectId) return res.status(400).json({ error: 'project_id required' })
    const { currentSummary, setSummary } = await import('./_lib/project-summary.js')
    if (req.method === 'GET') return res.status(200).json({ summary: await currentSummary(supabase, userId, projectId) })
    if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST required' })
    const text = req.body?.text
    if (typeof text !== 'string') return res.status(400).json({ error: 'text required' })
    try {
      return res.status(200).json({ summary: await setSummary(supabase, userId, projectId, text) })
    } catch (e) {
      return res.status(500).json({ error: e instanceof Error ? e.message : String(e) })
    }
  }

  if (resource === 'up-to-speed') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const supabase = getSupabaseClient()
    return handleUpToSpeed(req, res, supabase, userId)
  }

  if (resource === 'outputs') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    return handleProjectOutputs(req, res, getSupabaseClient(), userId)
  }

  if (resource === 'project-cover') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const { handleProjectCover } = await import('./_lib/project-cover.js')
    return handleProjectCover(req, res, getSupabaseClient(), userId)
  }

  if (resource === 'list-cover') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const { handleListCover } = await import('./_lib/project-cover.js')
    return handleListCover(req, res, getSupabaseClient(), userId)
  }

  if (req.method === 'POST' && resource === 'upload-image') {
    return handleUploadImage(req, res)
  }

  if (req.method === 'GET' && resource === 'book-search') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    return handleBookSearch(req, res)
  }

  if (req.method === 'POST' && resource === 'refine-idea') {
    return handleRefineIdea(req, res)
  }


  if (req.method === 'GET' && resource === 'project-ideas') {
    return handleProjectIdeasGet(req, res)
  }

  if (req.method === 'POST' && resource === 'project-ideas-feedback') {
    return handleProjectIdeasFeedback(req, res)
  }

  if (req.method === 'POST' && resource === 'generate-project-ideas') {
    return handleGenerateProjectIdeas(req, res)
  }

  if (resource === 'idea-prompt') {
    return handleIdeaPrompt(req, res)
  }

  return res.status(404).json({ error: 'Not found' })
}

// ── Upload Image ───────────────────────────────────────────────────────────
async function handleUploadImage(req: VercelRequest, res: VercelResponse) {
  try {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Sign in to upload' })

    const supabase = getSupabaseClient()
    const { fileName, fileType } = req.body

    if (!fileName || !fileType) {
      console.error('[utilities/upload-image] Missing required fields:', { fileName, fileType })
      return res.status(400).json({
        error: 'Missing required fields: fileName, fileType',
        details: 'Both fileName and fileType are required'
      })
    }

    // Validate file type. Audio is allowed for "what you made" clips
    // (project-outputs.ts) -- a mix or a demo is the output for some projects.
    if (!fileType.startsWith('image/') && !fileType.startsWith('audio/')) {
      console.error('[utilities/upload-image] Invalid file type:', fileType)
      return res.status(400).json({
        error: 'Invalid file type',
        details: 'Only images and audio are allowed'
      })
    }

    // The client's name only lends its extension. The object name is minted
    // here under the caller's id, so nobody can sign an upload over someone
    // else's file (uploads are upserts).
    const ext = (String(fileName).split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin'
    const objectName = `${userId}/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`

    console.log('[utilities/upload-image] Generating signed URL for:', { objectName, fileType })

    // Create a Signed Upload URL
    // Tries to upload to 'thought-images' bucket
    // The token allows uploading a specific file for a limited time (e.g. 60s)
    const { data, error } = await supabase.storage
      .from('thought-images')
      .createSignedUploadUrl(objectName)

    if (error) {
      console.error('[utilities/upload-image] Supabase error creating signed URL:', {
        message: error.message,
        name: error.name
      })
      return res.status(500).json({
        error: 'Failed to create upload URL',
        details: error.message || 'Supabase storage error'
      })
    }

    if (!data || !data.signedUrl) {
      console.error('[utilities/upload-image] No signed URL returned from Supabase')
      return res.status(500).json({
        error: 'Failed to create upload URL',
        details: 'No signed URL returned from storage'
      })
    }

    // Return the signed URL for the frontend to PUT the file to
    // And the public URL for reference after upload
    const { data: publicUrlData } = supabase.storage
      .from('thought-images')
      .getPublicUrl(objectName)

    console.log('[utilities/upload-image] Successfully generated URLs for:', objectName)

    return res.status(200).json({
      success: true,
      signedUrl: data.signedUrl,
      path: data.path, // Internal storage path
      token: data.token, // Upload token if needed manually
      publicUrl: publicUrlData.publicUrl
    })

  } catch (error) {
    console.error('[utilities/upload-image] Unexpected error:', {
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    })
    return res.status(500).json({
      error: 'Upload preparation failed',
      details: error instanceof Error ? error.message : String(error)
    })
  }
}

// ── Book Search ────────────────────────────────────────────────────────────
async function handleBookSearch(req: VercelRequest, res: VercelResponse) {
  const query = (req.query.q as string || '').trim()
  if (!query || query.length < 2) {
    return res.status(400).json({ error: 'Query too short' })
  }

  const apiKey = process.env.GOOGLE_BOOKS_API_KEY
  if (!apiKey) {
    return res.status(500).json({ error: 'Google Books API key not configured' })
  }

  try {
    const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=5&key=${apiKey}`
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)

    const response = await fetch(url, { signal: controller.signal })
    clearTimeout(timeout)

    if (!response.ok) {
      throw new Error(`Google Books API error: ${response.status}`)
    }

    const data: any = await response.json()
    const results = (data.items || []).map((item: any) => {
      const info = item.volumeInfo || {}
      return {
        title: info.title || 'Untitled',
        author: (info.authors || []).join(', ') || 'Unknown author',
        thumbnail: (info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || '').replace('http://', 'https://'),
        description: (info.description || '').slice(0, 200),
      }
    })

    return res.status(200).json({ results })
  } catch (error: any) {
    console.error('[utilities/book-search] Book search error:', error.message)
    return res.status(500).json({ error: 'Book search failed' })
  }
}

// ── Refine Idea ────────────────────────────────────────────────────────────
async function handleRefineIdea(req: VercelRequest, res: VercelResponse) {
  const userId = await getUserId(req)
  if (!userId) return res.status(401).json({ error: 'Sign in to access your data' })
  try {
    const { original, feedback, attempt, context } = req.body as {
      original: { title: string; description: string; reasoning: string }
      feedback: string
      attempt?: number
      context?: {
        themes?: string[]
        capabilities?: string[]
        transcripts?: string[]
        grounding_phrases?: string[]
      }
    }

    if (!original || !feedback) {
      return res.status(400).json({ error: 'original and feedback are required' })
    }

    // Grounded context keeps refinement rounds 2 and 3 anchored to what the
    // user actually said rather than drifting into generic themes.
    const transcripts = Array.isArray(context?.transcripts) ? context!.transcripts : []
    const phrases = Array.isArray(context?.grounding_phrases) ? context!.grounding_phrases : []
    const transcriptBlock = transcripts.length > 0
      ? `\n\nWhat they actually said during onboarding (use their own words when you can):\n${transcripts.map((t, i) => `${i + 1}. "${t}"`).join('\n')}`
      : ''
    const phraseBlock = phrases.length > 0
      ? `\n\nShort exact phrases to lean on (grounding):\n${phrases.slice(0, 10).map(p => `- "${p}"`).join('\n')}`
      : ''

    const prompt = `You're a friend helping me reshape a project idea I'm not quite sold on. Keep what worked, change what didn't, lean on words I actually said.

Original idea:
Title: ${original.title}
Description: ${original.description}
Why them: ${original.reasoning}

User feedback (attempt ${attempt || 1}): "${feedback}"

User's themes: ${(context?.themes || []).join(', ')}
User's capabilities: ${(context?.capabilities || []).join(', ')}${transcriptBlock}${phraseBlock}

${PLAIN_ENGLISH_RULES}
Never invent hyphenated phrases in scare-quotes. If a term needs scare-quotes, rewrite it.
No coach voice. No "this idea taps into your deep interest in X."

Bad: "A project that leverages your interest in woodwork to unlock fresh creative momentum."
Good: "Build the case for the Raspberry Pi synth. The woodwork class gave you the skill — use it."

Title is a noun or verb phrase. Think album title, not task description. "Ambient Recipe Engine" not "Build an Ambient Recipe Engine."

Reshape the idea around their feedback. Use their own words from the transcripts/phrases above where they fit. Don't fall back to generic themes.

Respond with JSON only:
{
  "title": "short noun or verb phrase",
  "description": "1-2 sentences. What it is, in plain English.",
  "reasoning": "why this fits them specifically — quote one short phrase they actually said if you can"
}`

    const response = await generateText(prompt, { responseFormat: 'json', temperature: 0.7 })
    const suggestion = JSON.parse(response)

    return res.status(200).json({ suggestion })
  } catch (error) {
    console.error('[utilities/refine-idea] Error:', error)
    return res.status(500).json({ error: 'Failed to refine idea' })
  }
}

// ── Project Ideas — homepage headline surface ─────────────────────────────
// Cron-driven generator that produces a weekly batch of 3 ranked project
// ideas synthesised from everything the user has captured. Homepage GET is
// a fast DB read; POST generate-project-ideas runs the full pipeline (~30s)
// and is callable by the user manually or by cron with the bearer token
// IDEA_ENGINE_SECRET. Feedback writes status changes for each idea.

async function handleProjectIdeasGet(req: VercelRequest, res: VercelResponse) {
  try {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Sign in to read your ideas' })

    const supabase = getSupabaseClient()
    const [activeRes, anyRes, projectsRes] = await Promise.all([
      supabase
        .from('project_ideas')
        .select('id, batch_id, rank, title, pitch, why_now, next_step, evidence, status, user_feedback, generated_at, acted_on_at, mode, pattern, confidence, shape')
        .eq('user_id', userId)
        .in('status', ['pending', 'saved', 'built'])
        .order('generated_at', { ascending: false })
        .order('rank', { ascending: true })
        .limit(15),
      supabase
        .from('project_ideas')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId),
      // Active projects are Keep Going's job, not Ideas For You's.
      // Hide any cached idea whose evidence cites an active project so
      // older "Finish X" / "Polish X mix" ideas auto-disappear without
      // requiring the user to regenerate.
      supabase
        .from('projects')
        .select('id, title')
        .eq('user_id', userId)
        .in('status', ['active', 'upcoming']),
    ])

    if (activeRes.error) {
      console.error('[project-ideas] read failed:', activeRes.error)
      return res.status(500).json({ error: activeRes.error.message })
    }

    const rows = activeRes.data ?? []
    const latestBatchId = rows[0]?.batch_id ?? null
    const latest = latestBatchId ? rows.filter(r => r.batch_id === latestBatchId) : []

    // Suppress any idea whose evidence touches an active project. Keep
    // Going already surfaces those — re-advertising them as "ideas" is
    // duplication. Catches cached pre-fix ideas as well as anything new
    // that slipped past the generator's validator.
    //
    // Read mode is exempt from the cites-active-project check: Read uses
    // the WHOLE graveyard as evidence, including active projects, because
    // the pattern often shows up across all states. The generator already
    // drops "finish / ship X" titles in parseRead, and the title-mentions
    // guard below still applies.
    const activeProjectTitles = (projectsRes.data ?? [])
      .map((p: any) => (p.title as string | null) ?? '')
      .filter(t => t.trim().length > 0)
      .map(t => t.toLowerCase())
    const FINISH_RE = /^\s*(finish(ing)?|ship(ping)?|complete(\s+the)?|wrap\s*up|polish(\s+the)?|continue(\s+the)?)\b/i
    // EXTEND-on-active is now a first-class move for ALL modes (the user
    // asked for every project to be usable). So the old blanket "any
    // non-read idea citing / naming an active project is Keep Going
    // duplication" rule is gone. The ONE thing still forbidden, for every
    // mode, is "finish / ship / continue X" against an active project —
    // that's admin Keep Going already covers, not a new direction.
    const filtered = latest.filter((idea: any) => {
      const title = String(idea.title ?? '').toLowerCase()
      if (FINISH_RE.test(title) && activeProjectTitles.some(pt => title.includes(pt))) return false
      return true
    })

    return res.status(200).json({
      ideas: filtered,
      generated_at: filtered[0]?.generated_at ?? null,
      has_any: (anyRes.count ?? 0) > 0,
    })
  } catch (err) {
    console.error('[project-ideas] error:', err)
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' })
  }
}

async function handleProjectIdeasFeedback(req: VercelRequest, res: VercelResponse) {
  try {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Sign in to give feedback' })

    const { id, status, feedback } = (req.body ?? {}) as {
      id?: string
      status?: 'saved' | 'rejected' | 'built' | 'pending'
      feedback?: string | null
    }
    if (!id || typeof id !== 'string') return res.status(400).json({ error: 'id required' })
    if (!status || !['saved', 'rejected', 'built', 'pending'].includes(status)) {
      return res.status(400).json({ error: 'status must be one of saved|rejected|built|pending' })
    }

    const supabase = getSupabaseClient()
    const update: Record<string, unknown> = { status }
    // Stamp acted_on_at on first transition out of pending; never reset it
    // to null on revert (so analytics always know an idea was touched).
    if (status !== 'pending') update.acted_on_at = new Date().toISOString()
    if (typeof feedback === 'string') update.user_feedback = feedback.slice(0, 1000)
    else if (feedback === null) update.user_feedback = null

    const { error } = await supabase
      .from('project_ideas')
      .update(update)
      .eq('id', id)
      .eq('user_id', userId)

    if (error) {
      console.error('[project-ideas-feedback] update failed:', error)
      return res.status(500).json({ error: error.message })
    }

    return res.status(200).json({ ok: true })
  } catch (err) {
    console.error('[project-ideas-feedback] error:', err)
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' })
  }
}

// Anti-spam cooldown. The two-stage Lite→Flash fast path is cheap so the
// 60s wall that used to exist (for the old expensive Pro path) is gone.
// 5 seconds is just enough to ignore accidental double-taps without
// frustrating dismiss-then-regenerate. Cron is exempt.
const GENERATION_COOLDOWN_MS = 5_000

// How long a cron-baked (or otherwise queued) pending idea may be served
// before the user button regenerates instead of re-serving it. Cron refreshes
// the queue daily, so a pending row older than this means cron has been
// silently producing nothing — without this guard the same idea gets served
// on every press for weeks. Falling through past this age self-heals the
// queue via the fast path even when cron stays silent.
const PENDING_STALE_MS = 3 * 24 * 60 * 60 * 1000

// Hard cap so a runaway paste can't blow past Gemini's input window. The
// default brief is ~1.6KB; this lets the user write a couple of pages
// before we refuse the save.
const MAX_IDEA_PROMPT_LEN = 8000

/** GET/POST handler for the user-editable "suggest a project" brief.
 *  GET returns { prompt, default, is_custom } — prompt is the user's
 *  override or null, default is the built-in fallback so the UI can
 *  pre-fill the textarea on first edit. POST takes { prompt: string|null }
 *  and stores / clears the override. */
async function handleIdeaPrompt(req: VercelRequest, res: VercelResponse) {
  const userId = await getUserId(req)
  if (!userId) return res.status(401).json({ error: 'Sign in to edit the brief' })
  const supabase = getSupabaseClient()

  if (req.method === 'GET') {
    const { data, error } = await supabase
      .from('user_settings')
      .select('idea_prompt')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) return res.status(500).json({ error: error.message })
    const raw = data?.idea_prompt
    const prompt = typeof raw === 'string' && raw.trim().length > 0 ? raw : null
    return res.status(200).json({
      prompt,
      default: DEFAULT_IDEA_BRIEF,
      is_custom: prompt !== null,
    })
  }

  if (req.method === 'POST' || req.method === 'PUT') {
    const body = (typeof req.body === 'object' && req.body) ? req.body as { prompt?: unknown } : {}
    const incoming = body.prompt
    // null OR empty/whitespace-only string both reset to default.
    let next: string | null
    if (incoming === null || incoming === undefined) {
      next = null
    } else if (typeof incoming !== 'string') {
      return res.status(400).json({ error: 'prompt must be a string or null' })
    } else if (incoming.trim().length === 0) {
      next = null
    } else if (incoming.length > MAX_IDEA_PROMPT_LEN) {
      return res.status(400).json({ error: `prompt must be ${MAX_IDEA_PROMPT_LEN} characters or fewer` })
    } else {
      next = incoming
    }
    const { error } = await supabase
      .from('user_settings')
      .upsert({ user_id: userId, idea_prompt: next }, { onConflict: 'user_id' })
    if (error) return res.status(500).json({ error: error.message })
    return res.status(200).json({
      prompt: next,
      default: DEFAULT_IDEA_BRIEF,
      is_custom: next !== null,
    })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}

async function handleGenerateProjectIdeas(req: VercelRequest, res: VercelResponse) {
  const started = Date.now()
  try {
    // Detect the cron bearer FIRST so we don't run the Supabase auth path
    // on a token that obviously isn't a user JWT (which would log a
    // confusing "Failed to verify token" line every cron run).
    const auth = (req.headers['authorization'] || req.headers['Authorization' as 'authorization']) as string | undefined
    const cronSecret = process.env.IDEA_ENGINE_SECRET
    const isCronBearer = typeof auth === 'string' && !!cronSecret && auth === `Bearer ${cronSecret}`

    let userId: string | null = null
    let viaCron = false
    if (isCronBearer) {
      const cronUserId = process.env.IDEA_ENGINE_USER_ID
      if (!cronUserId) return res.status(500).json({ error: 'IDEA_ENGINE_USER_ID not configured' })
      userId = cronUserId
      viaCron = true
    } else {
      userId = await getUserId(req)
    }
    if (!userId) return res.status(401).json({ error: 'Sign in to generate ideas' })

    const supabase = getSupabaseClient()

    // Scope of the request. 'hour' is the low-commitment sibling of the
    // "suggest a project" button: ONE self-contained thing done start to
    // finish in a single hour. It's always generated fresh (no queue
    // short-circuit), stored 'superseded' so it displays once and never
    // gets re-served to a later "suggest a project" press, and it doesn't
    // touch the baked project queue. Cron never uses it.
    const rawScope = typeof req.body === 'object' && req.body && typeof (req.body as any).scope === 'string' ? (req.body as any).scope : null
    const scope: 'project' | 'hour' = rawScope === 'hour' ? 'hour' : 'project'

    // User-triggered short-circuit: if there's already a pending idea
    // sitting in the queue (cron-baked or otherwise), return it instantly
    // and skip the LLM call entirely. This is the new on-demand flow —
    // most user clicks should hit this path and feel instant. The hour
    // scope never short-circuits — the user asked for a fresh hour thing,
    // not whatever project happens to be queued.
    if (!viaCron && scope !== 'hour') {
      const { data: queued } = await supabase
        .from('project_ideas')
        .select('id, batch_id, rank, title, pitch, why_now, next_step, evidence, mode, pattern, confidence, shape, seed_pair, status, user_feedback, generated_at, acted_on_at')
        .eq('user_id', userId)
        .eq('status', 'pending')
        .order('generated_at', { ascending: false })
        .order('rank', { ascending: true })
        .limit(3)
      if (queued && queued.length > 0) {
        // Staleness guard. A pending row only short-circuits while it's
        // fresh. If cron has been silently producing nothing (Read +
        // crossover both empty, no fallback), the newest pending could be
        // weeks old — re-serving it is exactly the "same idea for a month"
        // complaint. Past PENDING_STALE_MS we fall through and regenerate
        // via the fast path, which supersedes the stale row and bakes a
        // fresh one. This self-heals the queue without waiting on cron.
        const queuedAgeMs = Date.now() - new Date(queued[0].generated_at).getTime()
        if (queuedAgeMs <= PENDING_STALE_MS) {
          // Served from the pending queue — NOT regenerated. If a user
          // reports "same idea every press", this line proves it: a pending
          // row is short-circuiting generation. (Fallback rows are stored
          // 'superseded' now, so they no longer get stuck here.)
          console.log(`[generate-project-ideas] served from queue (no regen): "${queued[0].title}" generated_at=${queued[0].generated_at}`)
          return res.status(200).json({
            ideas: queued,
            batch_id: queued[0].batch_id,
            generated_at: queued[0].generated_at,
            via: 'queue',
            took_ms: Date.now() - started,
          })
        }
        console.log(`[generate-project-ideas] pending idea is stale (${Math.round(queuedAgeMs / 86_400_000)}d old) — regenerating instead of re-serving "${queued[0].title}"`)
      }
    }

    // Anti-spam cooldown — only fires on accidental rapid double-clicks
    // (< 5s apart). Two-stage fast path costs ~$0.003 per call so the
    // dollar pressure that justified a 60s cooldown is gone. The check
    // looks at the newest row of any status: if you click, dismiss, and
    // immediately click again you should get a fresh idea, not a 429.
    if (!viaCron) {
      const { data: recent } = await supabase
        .from('project_ideas')
        .select('generated_at')
        .eq('user_id', userId)
        .order('generated_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (recent?.generated_at) {
        const ageMs = Date.now() - new Date(recent.generated_at).getTime()
        if (ageMs < GENERATION_COOLDOWN_MS) {
          return res.status(429).json({
            error: 'cooldown',
            retry_after_ms: GENERATION_COOLDOWN_MS - ageMs,
            message: 'One sec — give it a moment.',
          })
        }
      }
    }

    const tGatherStart = Date.now()
    const { gatherForIdeas } = await import('./_lib/project-ideas/gather.js')
    const gathered = await gatherForIdeas(supabase, userId)
    console.log(`[generate-project-ideas] gather: ${gathered.total_signal_count} signals (${gathered.memories.length}m + ${gathered.list_items.length}li + ${gathered.active_projects.length + gathered.dormant_projects.length}p + ${gathered.reading.length}r + ${gathered.highlights.length}h) in ${Date.now() - tGatherStart}ms; via=${viaCron ? 'cron' : 'user'}`)

    if (gathered.total_signal_count < 8) {
      console.log(`[generate-project-ideas] returning insufficient_data (${gathered.total_signal_count})`)
      return res.status(200).json({
        ideas: [],
        reason: 'insufficient_data',
        signal_count: gathered.total_signal_count,
        took_ms: Date.now() - started,
      })
    }

    const tLlmStart = Date.now()
    const { generateProjectIdeas } = await import('./_lib/project-ideas/generator.js')
    // Both a press and the nightly bake go through the FAST path (one
    // Flash call; craft × subject first, see project-ideas/craft-subject.ts).
    // Cron pre-bakes the idea a press then serves instantly from the queue.
    //
    // Session feeling — when the user has tapped focused/scattered/restless
    // before re-rolling, pass it to the generator so the prompt knows what
    // kind of idea is right for right now (a focused user can take on
    // something demanding; a scattered user wants a small concrete next
    // move; a restless user wants something with a different texture).
    const rawFeeling = typeof req.body === 'object' && req.body && typeof (req.body as any).feeling === 'string' ? (req.body as any).feeling : null
    const feeling = (rawFeeling === 'focused' || rawFeeling === 'scattered' || rawFeeling === 'restless') ? rawFeeling : null

    // Custom editorial brief for the fast path — settable per-user from
    // the Settings page. NULL / empty → generator falls back to its
    // built-in default. The nightly bake follows it too.
    let brief: string | null = null
    {
      const { data: prefs } = await supabase
        .from('user_settings')
        .select('idea_prompt')
        .eq('user_id', userId)
        .maybeSingle()
      const raw = prefs?.idea_prompt
      if (typeof raw === 'string' && raw.trim().length > 0) brief = raw.trim()
    }

    // force=true on BOTH paths now: the generator must never return empty.
    // Cron used to run with force=false ("silence is acceptable on cron"),
    // but a silent cron run inserts nothing, never supersedes the prior
    // pending idea, and that stale row then short-circuits every user press
    // — the "no new idea for a month" deadlock. force=true lets cron fall
    // back to permissive (then a template floor) so each run produces
    // something to refresh the queue. fast stays cron/user-specific.
    //
    // Cron runs the same path as a press since 17 Dec 2026: its Read +
    // locked-pair pass had baked "a vocal take over track two" about 25
    // times in 40 days, and a press serves the baked idea first. Read and
    // the locked pairs are still the generator's non-fast path, unused.
    const genOpts = { force: true, fast: true, feeling, brief, scope }
    let result = await generateProjectIdeas(gathered, genOpts)
    console.log(`[generate-project-ideas] generation finished in ${Date.now() - tLlmStart}ms: ${result.ideas.length} ideas, reason=${result.reason ?? 'ok'}`)

    // Never the same idea again in new words (project-ideas/idea-repeat.ts).
    // One retry told what was dropped; if that only repeats too, nothing is
    // saved and the button says nothing's ripe, rather than offering
    // "a vocal take over track two" for the sixteenth time.
    {
      const { dropRepeatedIdeas } = await import('./_lib/project-ideas/idea-repeat.js')
      let check = await dropRepeatedIdeas(supabase, userId, result.ideas)
      for (const d of check.dropped) console.log(`[generate-project-ideas] dropped repeat "${d.title}" ~ "${d.like}" (${d.sim.toFixed(3)})`)
      if (result.ideas.length && !check.kept.length) {
        const usedAt = new Date().toISOString()
        const told = check.dropped.flatMap(d => [d.title, d.like]).map(title => ({ title, used_at: usedAt }))
        result = await generateProjectIdeas({ ...gathered, recent_titles: [...told, ...gathered.recent_titles] }, genOpts)
        check = await dropRepeatedIdeas(supabase, userId, result.ideas)
        for (const d of check.dropped) console.log(`[generate-project-ideas] retry dropped repeat "${d.title}" ~ "${d.like}" (${d.sim.toFixed(3)})`)
      }
      if (check.dropped.length) {
        result = { ...result, ideas: check.kept.map((idea, i) => ({ ...idea, rank: i + 1 })), ...(check.kept.length ? {} : { reason: 'only_repeats' }) }
      }
    }

    if (!result.ideas.length) {
      return res.status(200).json({
        ideas: [],
        reason: result.reason ?? 'no_ideas',
        attempts: result.attempts,
        signal_count: gathered.total_signal_count,
        took_ms: Date.now() - started,
      })
    }

    // Mark every prior pending idea from earlier batches as 'superseded'
    // — distinct from 'rejected' so the next prompt doesn't see a never-
    // -seen idea as "the user hated this." Saved / built ideas are left
    // intact. The hour scope skips this: an hour thing is a one-off and
    // must not wipe the baked project queue the user hasn't seen yet.
    if (scope !== 'hour') {
      await supabase
        .from('project_ideas')
        .update({ status: 'superseded' })
        .eq('user_id', userId)
        .eq('status', 'pending')
    }

    const batchId = randomUuid()
    const generated_at = new Date().toISOString()
    const rows = result.ideas.map(idea => ({
      user_id: userId,
      batch_id: batchId,
      rank: idea.rank,
      title: idea.title,
      pitch: idea.pitch,
      why_now: idea.why_now,
      next_step: idea.next_step,
      evidence: idea.evidence,
      // seed_pair is omitted (and stored as NULL) when the permissive
      // fallback fired — that path doesn't pick from a structured pair,
      // so the cooldown filter has nothing useful to track on those rows.
      seed_pair: idea.seed_pair ?? null,
      // Read rows carry mode='read' + a non-null pattern. Crossover and
      // permissive both store mode='crossover' (the column default) and
      // pattern=null. The UI branches on `mode` to render Read with the
      // pattern as the leading hero block.
      mode: idea.mode ?? 'crossover',
      pattern: idea.pattern ?? null,
      // Confidence (0–100) is the model's honest self-score on Read — the
      // home auto-surface threshold is 70. Crossover rows are NULL; the UI
      // doesn't gate them behind a threshold (they show via the button).
      confidence: idea.confidence ?? null,
      // Shape — Read mode self-tags which of the four Moment sub-shapes
      // fired. NULL on crossover, permissive fallback, and template rows.
      shape: idea.shape ?? null,
      // No-LLM template output is shown once but NOT left 'pending' — if
      // it were, the queue short-circuit would re-serve the same filler
      // on every press and the button would look permanently broken. As
      // 'superseded' it still displays now (returned below) but the next
      // press regenerates a fresh idea instead of returning this one.
      // Hour ideas are ALWAYS 'superseded' — they're one-off, ephemeral,
      // and must never sit in the pending queue where a "suggest a project"
      // press would short-circuit onto them.
      status: (scope === 'hour' || result.fallback ? 'superseded' : 'pending') as 'pending' | 'superseded',
      generated_at,
    }))

    const { data: inserted, error: insertErr } = await supabase
      .from('project_ideas')
      .insert(rows)
      .select('id, batch_id, rank, title, pitch, why_now, next_step, evidence, seed_pair, mode, pattern, shape, status, user_feedback, generated_at, acted_on_at')

    if (insertErr) {
      console.error('[generate-project-ideas] insert failed:', insertErr)
      return res.status(500).json({ error: insertErr.message })
    }

    // Outcome line: regenerated, LLM vs template, how long. A run of
    // fallback=true here (vs fallback=false) is the at-a-glance signal
    // that the model path is failing for this user.
    console.log(`[generate-project-ideas] regenerated via=${viaCron ? 'cron' : 'user'} fallback=${!!result.fallback} status=${rows[0]?.status} took=${Date.now() - started}ms "${rows[0]?.title}"`)

    return res.status(200).json({
      ideas: inserted ?? [],
      batch_id: batchId,
      generated_at,
      attempts: result.attempts,
      via: viaCron ? 'cron' : 'user',
      took_ms: Date.now() - started,
    })
  } catch (err) {
    console.error('[generate-project-ideas] error:', err)
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' })
  }
}

function randomUuid(): string {
  // crypto.randomUUID is available on Node 19+; Vercel uses Node 20.
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
  if (c?.randomUUID) return c.randomUUID()
  // Extremely defensive fallback — should not be reached in production.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
    const r = (Math.random() * 16) | 0
    const v = ch === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

// ─── Execution rebuild (SPEC.md) — folded in from sessions.ts/sparks.ts/  ──
// proposals.ts to stay under Vercel's 12-serverless-function cap. Bodies
// are unchanged from the original standalone files.

/**
 * A yes/no next to a timer would be the question-beside-two-buttons pattern
 * SPEC.md bans, so "did this move" comes from the close-out text itself via
 * a cheap capped-thinking call, not a button.
 */
async function classifyMoved(closeoutText: string): Promise<boolean> {
  const prompt = `Someone just finished a work session and said what happened.

"${closeoutText}"

Did they describe something changing -- progress, a decision, a thing made or fixed --
or did they describe not getting anywhere (stuck, distracted, nothing landed)?

${PLAIN_ENGLISH_RULES}

Respond with JSON only: { "moved": true | false }`

  try {
    const response = await generateText(prompt, { responseFormat: 'json', thinkingLevel: 'minimal' })
    const parsed = JSON.parse(response)
    return Boolean(parsed?.moved)
  } catch (e) {
    console.warn('[utilities/sessions] classifyMoved failed, defaulting to true:', e instanceof Error ? e.message : e)
    // A session that produced closeout text at all is more likely to have
    // moved than not -- default optimistic rather than silently discarding
    // it from the MVS measurement on a transient Gemini failure.
    return true
  }
}

async function handleExecutionSessions(req: VercelRequest, res: VercelResponse) {
  const userId = await getUserId(req)
  if (!userId) return res.status(401).json({ error: 'Unauthorized' })

  const supabase = getSupabaseClient()
  const resource = req.query.resource as string

  // ─── SHAPE-PROJECT (one dump in, a whole project out) ───────────────
  // ONE call for every creation path: title, what it is, labels, the
  // finish line IF they said one, and the first steps in order. It used
  // to be two calls with a gate between them -- extract, and then plan
  // the steps only when a finish line had been found -- which left every
  // open-ended project with an empty list and asked "what does done look
  // like?" at people who were describing an ongoing craft.
  if (resource === 'shape-project') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const { dump, title: givenTitle } = req.body || {}
    if (typeof dump !== 'string' || !dump.trim()) {
      return res.status(400).json({ error: 'dump required' })
    }

    try {
      // Reuse the labels they already have so a new project joins an
      // existing group instead of minting a near-synonym nobody filters by.
      const { data: tagRows } = await supabase
        .from('projects')
        .select('metadata')
        .eq('user_id', userId)
        .limit(120)
      const existingTags = [...new Set(
        (tagRows || []).flatMap(r => (Array.isArray(r.metadata?.tags) ? r.metadata.tags : [])),
      )].filter((t): t is string => typeof t === 'string').slice(0, 30)

      const shaped = await shapeProjectFromDump(dump, existingTags)
      if (!shaped) return res.status(422).json({ error: "Couldn't make sense of that." })

      return res.status(200).json({
        title: (typeof givenTitle === 'string' && givenTitle.trim()) || shaped.title,
        end_goal: shaped.endGoal,
        summary: shaped.summary,
        tags: shaped.tags,
        tasks: toStoredTasks(shaped.steps),
        question: shaped.question,
        // Only when they actually said it works this way. Null for
        // almost every project -- see project-cycles.ts.
        cycle: shaped.repeatUnit ? { unit: shaped.repeatUnit, done: 0, history: [] } : null,
      })
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Could not shape that project.'
      console.error('[utilities/shape-project] failed:', message)
      return res.status(500).json({ error: message })
    }
  }

  // ─── RETROACTIVE LOGGING ────────────────────────────────────────────
  // Accepts either explicit {project_id, duration_minutes}, or free text
  // ("did two hours on the decks last night") which gets parsed into both
  // via retro-parser.ts. Free text is the real path from the mirror's
  // "anything missing?" prompt -- a hardcoded duration on whichever
  // project happens to be live would make the mirror lie in a different
  // way than the gap it's meant to fix.
  if (resource === 'log-retro') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    let { project_id, duration_minutes, closeout_text } = req.body || {}
    const freeText = typeof req.body?.text === 'string' ? req.body.text.trim() : ''

    if ((!project_id || !duration_minutes) && freeText) {
      const { parseRetroText } = await import('./_lib/retro-parser.js')
      const parsed = await parseRetroText(supabase, userId, freeText)
      if (!parsed) {
        return res.status(200).json({ ok: false, reason: 'could not tell which project or how long' })
      }
      project_id = parsed.projectId
      duration_minutes = parsed.durationMinutes
      closeout_text = closeout_text || freeText
    }

    if (!project_id || !duration_minutes) {
      return res.status(400).json({ error: 'project_id and duration_minutes, or text, required' })
    }

    const durationMinutes = Math.max(1, Math.round(Number(duration_minutes)))
    const startedAt = new Date(Date.now() - durationMinutes * 60000)
    const text = typeof closeout_text === 'string' ? closeout_text.trim() : ''
    const moved = text.length > 0 ? await classifyMoved(text) : null

    const { data: session, error: insertErr } = await supabase
      .from('sessions')
      .insert({
        user_id: userId,
        project_id,
        started_at: startedAt.toISOString(),
        ended_at: new Date().toISOString(),
        duration_minutes: durationMinutes,
        closeout_text: text || null,
        moved,
        source: 'retro',
      })
      .select()
      .single()

    if (insertErr) {
      console.error('[utilities/sessions] log-retro insert failed:', insertErr)
      return res.status(500).json({ error: insertErr.message })
    }

    return res.status(200).json({ session })
  }

  // ─── DECLARE LIVE ───────────────────────────────────────────────────
  // ─── NEXT CYCLE ─────────────────────────────────────────────────────
  // "That's mix 5. Line up the next one." Files what the finished one
  // actually took, then plans the next from that shape rather than from
  // scratch -- so a project that repeats gets better at itself instead of
  // being reinvented every time its list empties.
  // The one next move (next-move.ts). Normally already written at the end
  // of the last session, so `get` is a read; it's only written here when
  // there's none yet (a new project, or one from before moves existed).
  //   get      -- the move, writing one if there isn't one
  //   feedback -- "too big" / "wrong thing": remembered, and a new move
  //   say      -- their own words about what's off: a new move
  //   answer   -- the answer to a fork: saved as a note, then the move
  //   set      -- they wrote the move themselves
  if (resource === 'move') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const { project_id, action = 'get', reason, text, keep, aim } = req.body || {}
    if (!project_id) return res.status(400).json({ error: 'project_id required' })
    const said = typeof text === 'string' && text.trim() ? text.trim() : null

    if (action === 'set') {
      if (!said) return res.status(400).json({ error: 'text required' })
      const move: NextMove = { text: said, kind: 'move', from: 'user', written_at: new Date().toISOString() }
      await saveMove(supabase, userId, project_id, move)
      return res.status(200).json({ move })
    }

    const ctx = await loadMoveContext(supabase, userId, project_id)
    if (!ctx) return res.status(404).json({ error: 'project not found' })
    // Only once the project is known to be theirs: the fragment names project_id.
    if (action === 'answer' && said) {
      // The answer is theirs and it's about the project, so it's kept the
      // same way the planner's own questions always kept answers.
      const { error: fragErr } = await supabase.from('fragments').insert({
        user_id: userId, project_id, text: said, role: 'constraint',
      })
      if (fragErr) console.warn('[utilities/move] could not keep the answer as a note:', fragErr.message)
    }

    // aim 'finish' (Home's "Finish next" card): a move that ends it in a
    // sitting. Only replaces a move the app wrote with nothing from them
    // (a nightly 'start', a fallback, an unanswered fork); their own words win.
    const finishing = action === 'get' && aim === 'finish'
    if (finishing) ctx.input.aim = 'finish'
    const appWritten = ctx.current && (ctx.current.kind === 'fork' || ctx.current.from === 'start' || ctx.current.from === 'fallback')
    if (action === 'get' && ctx.current && !(finishing && appWritten)) return res.status(200).json({ move: ctx.current })

    let feedback = ctx.input.feedback
    let loggedDone: string | null = null
    let projectDone = false
    if (action === 'feedback') {
      if (reason !== 'too_big' && reason !== 'wrong_thing') return res.status(400).json({ error: 'reason must be too_big or wrong_thing' })
      if (ctx.current?.kind === 'move') feedback = addFeedback(feedback, reason, ctx.current.text)
      ctx.input.feedback = feedback
      ctx.input.said = reason === 'too_big'
        ? 'That one is too big to start on right now. Something smaller.'
        : "That one isn't what I want to do right now. Something else."
    } else if (action === 'say') {
      if (!said) return res.status(400).json({ error: 'text required' })
      const applied = await applySaidToMove(supabase, userId, project_id, ctx, said)
      loggedDone = applied.loggedDone
      projectDone = applied.projectDone
      // What they said is theirs and it's about the project: keep it as a
      // note, the same way an answer to a fork is kept.
      // "Done" and "did it" are an acknowledgement, not material: they would
      // pile up as dated captures on the project's timeline.
      // `keep: false` is a tap the app put into words ("Made mix 8."), not
      // something they said: it moves the move on but is never a note.
      const worthKeeping = keep !== false && !plainlyDone(said) && said.trim().split(/\s+/).length >= 4
      const { error: sayErr } = worthKeeping
        ? await supabase.from('fragments').insert({
            user_id: userId, project_id, text: said.slice(0, 2000), role: 'material',
          })
        : { error: null }
      if (sayErr) console.warn('[utilities/move] could not keep what they said as a note:', sayErr.message)
    } else if (action === 'answer') {
      if (!said) return res.status(400).json({ error: 'text required' })
      ctx.input.said = said
      ctx.input.answering = ctx.current?.kind === 'fork' ? ctx.current.text : null
    }

    // Only their own words make a move they'll see (owner, 8 Dec 2026).
    // "Wrong thing" with nothing said: the app would only invent another,
    // so the move goes and the card shows their words. Something said: a
    // move only if they named a next step (move-from-said.ts).
    if ((action === 'feedback' && reason === 'wrong_thing') || action === 'say') {
      const own = action === 'say' ? await writeMoveFromSaid(ctx.input).catch(() => null) : null
      if (own) await saveMove(supabase, userId, project_id, own)
      else await clearMove(supabase, userId, project_id, action === 'feedback' ? feedback : undefined)
      return res.status(200).json({ move: own, ...(loggedDone ? { logged: loggedDone } : {}), ...(projectDone ? { project_done: true } : {}) })
    }

    const from = finishing ? 'finish' : action === 'get' ? 'start' : action === 'answer' ? 'answer' : 'reshape'
    const { move } = await writeNextMove(ctx.input, from)
    // A finish move that didn't pass the gates falls back to "look at the
    // last thing you made", which is a first step, not a finish. Keep what
    // was there; the card shows the project's own finish line instead.
    if (finishing && move.from === 'fallback') return res.status(200).json({ move: ctx.current })
    await saveMove(supabase, userId, project_id, move, action === 'feedback' ? feedback : undefined)
    return res.status(200).json({ move, ...(loggedDone ? { logged: loggedDone } : {}), ...(projectDone ? { project_done: true } : {}) })
  }

  if (resource === 'next-cycle') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const { project_id, closeout } = req.body || {}
    if (!project_id) return res.status(400).json({ error: 'project_id required' })

    const { data: project, error: fetchErr } = await supabase
      .from('projects')
      .select('id, title, description, metadata, last_closeout_text')
      .eq('id', project_id)
      .eq('user_id', userId)
      .single()
    if (fetchErr || !project) return res.status(404).json({ error: 'project not found' })

    const metadata = project.metadata ?? {}
    const before = readCycleState(metadata)
    if (!before) return res.status(400).json({ error: 'this project does not repeat' })

    const rolled = rollToNextCycle(metadata, {
      closeout: typeof closeout === 'string' && closeout.trim()
        ? closeout.trim()
        : project.last_closeout_text ?? null,
    })
    const after = readCycleState(rolled)!

    // Plan the next one from the last one. The end goal is the UNIT ("a
    // recorded mix"), so this is the ordinary backwards-planning path --
    // it just starts from a shape that has already worked rather than
    // from nothing.
    const endGoal = typeof rolled.end_goal === 'string' ? rolled.end_goal.trim() : ''
    let planned = 0
    if (endGoal) {
      const steps = await generateTaskSpine({
        title: project.title,
        endGoal,
        said: [project.description, project.last_closeout_text].filter((t): t is string => !!t),
        existingSteps: [],
        previousCycle: lastCycleSteps(after),
      })
      if (steps.length > 0) {
        const openTasks: any[] = Array.isArray(rolled.tasks) ? rolled.tasks : []
        rolled.tasks = normalizeTaskOrder([...openTasks, ...toStoredTasks(steps, new Date(), openTasks.length)])
        planned = steps.length
      }
    }

    // A new cycle invalidates any baked session: it was built against the
    // finished one's list.
    delete rolled.session_prebake

    const { error: saveErr } = await supabase
      .from('projects')
      .update({ metadata: rolled })
      .eq('id', project_id)
      .eq('user_id', userId)
    if (saveErr) {
      console.error('[utilities/sessions] next-cycle save failed:', saveErr)
      return res.status(500).json({ error: saveErr.message })
    }

    return res.status(200).json({
      ok: true,
      done: after.done,
      label: cycleLabel(after.unit, after.done),
      next_label: cycleLabel(after.unit, after.done + 1),
      planned,
    })
  }

  if (resource === 'declare-live') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const { project_id } = req.body || {}
    if (!project_id) return res.status(400).json({ error: 'project_id required' })

    // The single-live-project trigger (019-execution-sessions.sql) demotes
    // any previous live project atomically -- this update doesn't need to.
    // Demote the previous star/live in the same gesture, then promote --
    // is_priority and state move together (see projects.ts set-priority for
    // why these are one concept, not two).
    await supabase
      .from('projects')
      .update({ is_priority: false, state: 'on-deck' })
      .eq('user_id', userId)
      .eq('is_priority', true)
      .neq('id', project_id)

    let { data, error } = await supabase
      .from('projects')
      .update({ state: 'live', is_priority: true, up_next_position: null })
      .eq('id', project_id)
      .eq('user_id', userId)
      .select()
      .single()

    if (error?.code === '42703') {
      ;({ data, error } = await supabase
        .from('projects')
        .update({ state: 'live', is_priority: true })
        .eq('id', project_id)
        .eq('user_id', userId)
        .select()
        .single())
    }

    if (error) {
      console.error('[utilities/sessions] declare-live failed:', error)
      return res.status(500).json({ error: error.message })
    }

    return res.status(200).json({ project: data })
  }

  // ─── HARVEST ────────────────────────────────────────────────────────
  // Manual kill, for a project the user explicitly lets go of. Never
  // deletes anything -- fragments and memories stay put, per SPEC.md's
  // "death is harvest." The automatic, silent version (drift + no recent
  // capture) is drift-runner.ts, run weekly via handleExecutionProposals.
  if (resource === 'harvest') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const { project_id } = req.body || {}
    if (!project_id) return res.status(400).json({ error: 'project_id required' })

    const { error } = await supabase
      .from('projects')
      .update({ state: 'harvested' })
      .eq('id', project_id)
      .eq('user_id', userId)

    if (error) return res.status(500).json({ error: error.message })
    return res.status(200).json({ ok: true })
  }

  // ─── MIRROR ─────────────────────────────────────────────────────────
  if (resource === 'mirror') {
    if (req.method !== 'GET') return res.status(405).json({ error: 'GET required' })

    const { aggregateMonthlyMirror, monthStart } = await import('./_lib/mirror.js')
    const { isAppAuthored } = await import('./_lib/corpus-provenance.js')
    const { explicitProjectId } = await import('./_lib/explicit-project.js')
    // `span=year` lays the same days out over twelve months (year-ledger.ts).
    const wantYear = req.query.span === 'year'
    const start = wantYear ? new Date(Date.now() - 366 * 86_400_000) : monthStart(new Date())
    // Days, not minutes: nobody remembers to press start and stop. A day
    // counts when something you did leaves a trace on the project: a session
    // or close-out, or a note filed under it (not one the app prompted).
    const tz = Number(req.query.tz)
    const tzOffsetMin = Number.isFinite(tz) ? tz : 0

    const [{ data: sessionsData }, { data: notesData }, { data: projectsData }, { data: linkData }, { data: sayData }] = await Promise.all([
      supabase
        .from('sessions')
        .select('project_id, started_at')
        .eq('user_id', userId)
        .gte('started_at', start.toISOString())
        .not('project_id', 'is', null),
      supabase
        .from('memories')
        .select('created_at, tags, triage, source_reference, title, body')
        .eq('user_id', userId)
        .gte('created_at', start.toISOString()),
      // The year keeps finished projects: the work on them still happened.
      wantYear
        ? supabase.from('projects').select('id, title, state').eq('user_id', userId)
        : supabase.from('projects').select('id, title, state').eq('user_id', userId).neq('state', 'harvested'),
      // Something made on it that day (a painting, a mix), dated by the day made.
      supabase
        .from('project_outputs')
        .select('id, project_id, made_on, kind, title, note, link_meta')
        .eq('user_id', userId)
        .gte('made_on', start.toISOString().slice(0, 10)),
      // A line typed into the box on its page (not a fragment cut from a note).
      supabase
        .from('fragments')
        .select('project_id, created_at')
        .eq('user_id', userId)
        .is('memory_id', null)
        .not('project_id', 'is', null)
        .gte('created_at', start.toISOString()),
    ])

    const traces = [
      ...((linkData ?? []) as { project_id: string; made_on: string | null }[]).filter(o => o.made_on).map(o => ({ project_id: o.project_id, at: `${o.made_on}T12:00:00Z` })),
      ...((sayData ?? []) as { project_id: string; created_at: string }[]).map(f => ({ project_id: f.project_id, at: f.created_at })),
      ...((sessionsData ?? []) as { project_id: string; started_at: string }[]).map(s => ({ project_id: s.project_id, at: s.started_at })),
      ...((notesData ?? []) as { created_at: string; tags: string[] | null; triage: { project_id?: string | null } | null; source_reference: unknown }[])
        .filter(m => !isAppAuthored(m))
        .map(m => ({ project_id: explicitProjectId(m.source_reference) ?? m.triage?.project_id ?? '', at: m.created_at }))
        .filter(t => t.project_id),
    ]
    if (wantYear) {
      const { buildYear } = await import('./_lib/year-ledger.js')
      const { isSensitive } = await import('./_lib/sensitive.js')
      const richOutputs = ((linkData ?? []) as {
        id?: string; project_id: string; made_on: string | null; kind?: string | null; title?: string | null; note?: string | null; link_meta?: { image?: string | null; title?: string | null } | null
      }[])
        .filter(o => o.made_on && o.id)
        .map(o => ({
          id: o.id!,
          project_id: o.project_id,
          made_on: o.made_on!,
          kind: o.kind ?? 'piece',
          title: o.title?.trim() || o.link_meta?.title?.trim() || null,
          note: o.note && !isSensitive(o.note) ? o.note : null,
          thumb: o.link_meta?.image ?? null,
        }))
      const richNotes = ((notesData ?? []) as {
        created_at: string; tags: string[] | null; triage: { project_id?: string | null } | null; source_reference: unknown; title?: string | null; body?: string | null
      }[])
        .filter(m => !isAppAuthored(m) && typeof m.body === 'string' && m.body.trim().length >= 12 && !isSensitive(m.body))
        .map(m => ({
          project_id: explicitProjectId(m.source_reference) ?? m.triage?.project_id ?? '',
          at: m.created_at,
          text: m.body!,
        }))
        .filter(n => n.project_id)
      return res.status(200).json({
        year: buildYear(traces, (projectsData ?? []) as any, new Date(), tzOffsetMin, {
          outputs: richOutputs,
          notes: richNotes,
        }),
      })
    }
    const rows = aggregateMonthlyMirror(traces, (projectsData ?? []) as any, tzOffsetMin)
    return res.status(200).json({ month: start.toISOString().slice(0, 7), rows })
  }

  // ─── BOOK ───────────────────────────────────────────────────────────
  // "The book needs about two hours. When?" No calendar integration in
  // v1 -- this just remembers the date so it can open pre-loaded that day.
  if (resource === 'book') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const { project_id, when } = req.body || {}
    if (!project_id || !when) return res.status(400).json({ error: 'project_id and when required' })

    const { error } = await supabase
      .from('projects')
      .update({ booked_session_at: when })
      .eq('id', project_id)
      .eq('user_id', userId)

    if (error) return res.status(500).json({ error: error.message })
    return res.status(200).json({ ok: true })
  }

  return res.status(404).json({ error: `Unknown resource: ${resource}` })
}

/**
 * Bake a question.
 *
 * One mechanism (mull-generator.ts): two drafters read the whole corpus,
 * mull.ts gates for honesty, a judge call ships only what lands. When that
 * finds nothing, "get more creative" (bakeMull's `creative` flag) is the
 * one thing left to try before the honest answer is no question today.
 */
/**
 * Retires whatever spark is currently standing and bakes a replacement,
 * shared between the user-facing "ask me something else" button
 * (reroll-spark) and the cron-authenticated equivalent (retire-and-rebake).
 *
 * `force` is the one real difference between the two callers, and it isn't
 * optional. Without it, this restored the old spark's expiry whenever
 * nothing better could be baked -- the right call for "ask me something
 * else" (don't take away a spark the user was fine with just because a
 * reroll came up empty), and exactly the wrong call for the cron path,
 * whose entire documented purpose is clearing a spark a code fix already
 * made obsolete. A spark baked from pre-fix logic (the football-note
 * subject the event-type filter now excludes) sat there for a full day
 * after the fix shipped, because retire-and-rebake dutifully put it right
 * back the moment the echo check -- correctly comparing against that same
 * poisoned recent history -- rejected every fresh draft. Restoring "the
 * one you had" only makes sense when it was a fine spark you're
 * gambling away; it's the wrong move for a spark that was the bug.
 */
async function retireAndRebake(
  supabase: ReturnType<typeof getSupabaseClient>, userId: string, force = false,
  /** "Get more creative" — see generateMull. Only ever set by an explicit
   *  second tap on the app's own reroll button, after the first (strict)
   *  reroll already came back with nothing. Never set by cron. */
  creative = false,
): Promise<
  | { rerolled: true; spark: unknown }
  /** `slow`: it ran out of time, which says nothing about the notes. */
  | { rerolled: false; reason: string; slow?: boolean }
> {
  const nowIso = new Date().toISOString()

  const runStandingQuery = async (withDismissed: boolean, onlyShown: boolean) => {
    let q = supabase
      .from('sparks')
      .select('id, expires_at')
      .eq('user_id', userId)
      .eq('type', 'mull')
      .is('answered_at', null)
      .gt('expires_at', nowIso)
    if (onlyShown) q = q.not('shown_at', 'is', null)
    if (withDismissed) q = q.is('dismissed_at', null)
    return q.order('expires_at', { ascending: true }).limit(1)
  }
  let { data: current, error: currentErr } = await runStandingQuery(true, true)
  if (currentErr?.code === '42703') {
    ;({ data: current } = await runStandingQuery(false, true))
  }
  if (!current?.length) {
    ;({ data: current, error: currentErr } = await runStandingQuery(true, false))
    if (currentErr?.code === '42703') {
      ;({ data: current } = await runStandingQuery(false, false))
    }
  }

  const retiring = current?.[0] ?? null
  if (retiring) {
    await supabase.from('sparks').update({ expires_at: nowIso }).eq('id', retiring.id).eq('user_id', userId)
  }

  // The bank first, always. A bake writes up to three questions in one run
  // and holds the others back, so "ask me something else" usually
  // costs nothing at all — no model call, and it comes back instantly
  // instead of after ten seconds of thinking. Its shelf life is stamped
  // from now, since until this moment it had never been seen.
  // Best first: the bank is filled across several runs, so the highest
  // backed take left goes next, not the oldest. (`score` arrives with
  // 20261016_spark_score.sql; without it, soonest-to-expire.)
  const bankQuery = (cols: string, withDismissed = true) => {
    let q = supabase
      .from('sparks')
      .select(cols)
      .eq('user_id', userId)
      .eq('type', 'mull')
      .is('answered_at', null)
      .is('shown_at', null)
      .gt('expires_at', nowIso)
    if (withDismissed) q = q.is('dismissed_at', null)
    return q
  }
  let bankedRows: any[] | null = null
  {
    let withScore = await bankQuery('id, text, score, expires_at, created_at, form', true)
    if (withScore.error?.code === '42703') {
      withScore = await bankQuery('id, text, score, expires_at, created_at, form', false)
    }
    if (!withScore.error) {
      bankedRows = ((withScore.data ?? []) as any[]).filter(r => servable(r)).sort((a, b) =>
        (b.score ?? -1) - (a.score ?? -1) || new Date(a.expires_at).getTime() - new Date(b.expires_at).getTime())
    } else {
      let plain = await bankQuery('id, text, expires_at, created_at', true)
      if (plain.error?.code === '42703') {
        plain = await bankQuery('id, text, expires_at, created_at', false)
      }
      bankedRows = ((plain.data ?? []) as any[]).filter(r => servable(r)).sort((a, b) =>
        new Date(a.expires_at).getTime() - new Date(b.expires_at).getTime())
    }
  }

  // A banked take telling a fact they've already been shown is skipped
  // (fact-repeat.ts): banked before the check, or shown since it was banked.
  if (bankedRows?.length) {
    const shown = await fetchShownSparkTexts(supabase, userId)
    bankedRows = bankedRows.filter(r => typeof r.text !== 'string' || !repeatsAFact(r.text, shown))
  }
  const fromBank = bankedRows?.[0] ?? null
  if (fromBank) {
    const bankUpdate = {
      shown_at: nowIso,
      expires_at: new Date(Date.now() + SHELF_LIFE_HOURS * 3600_000).toISOString(),
    }
    let servedRes = await supabase
      .from('sparks')
      .update(bankUpdate)
      .eq('id', fromBank.id)
      .eq('user_id', userId)
      .select('id, type, text, project_id, shown_at, answered_at, expires_at, sources, stake, form, score, projects(title)')
      .single()
    if (servedRes.error && (servedRes.error.code === '42703' || servedRes.error.code === 'PGRST204')) {
      servedRes = await supabase
        .from('sparks')
        .update(bankUpdate)
        .eq('id', fromBank.id)
        .eq('user_id', userId)
        .select('id, type, text, project_id, projects(title)')
        .single()
    }
    if (servedRes.data) return { rerolled: true, spark: servedRes.data }
  }

  // Cron has nobody waiting, so it gets the long budget. The button gets
  // a fast single-draft budget so it responds in ~6-9s when the bank is empty.
  const trace: string[] = []
  const budget = force ? NIGHTLY_BUDGET_MS : LIVE_BUDGET_MS
  let baked = await bakeMull(supabase, userId, undefined, trace, creative, budget)

  // Nothing shipped, so try again with looser ground until something does:
  // the strict pass, the looser one, a last draft aimed away from the live
  // project at the furthest-apart pair, then looser again (a draft is a roll
  // of the dice). There is always a set of takes to mull; the judge only
  // sets the percentage. Stops at ~45s so the function (90s) never dies
  // mid-write.
  const startedAt = Date.now()
  const passes: { creative: boolean; reach: boolean; ms: number }[] = [
    { creative: true, reach: false, ms: budget },
    { creative: true, reach: true, ms: 14_000 },
    { creative: true, reach: false, ms: 14_000 },
  ]
  for (const pass of passes) {
    if (baked.length > 0 || force) break
    if (creative && !pass.reach && pass === passes[0]) continue
    if (Date.now() - startedAt > 55_000 - pass.ms) break
    trace.push(`nothing shipped -- trying again${pass.reach ? ', reaching for the furthest-apart pair' : ', looser'}`)
    baked = await bakeMull(supabase, userId, undefined, trace, pass.creative, pass.ms, pass.reach)
  }

  // Silence often isn't a thin corpus — it's an empty fragments table.
  // A project's captures are most of what a blind spot is found in, so
  // with none attached the first step has almost nothing to read.
  // Attaching a few before giving up turns "ask me something else" into
  // the thing that repairs the layer it depends on, rather than a button
  // that reports the same emptiness however many times it's tapped.
  // Cron only. On the app's button this ran a second full bake after the
  // first came back empty -- twice the wait on the path already most likely
  // to be slow, which is how a reroll blew the client's timeout. The daily
  // job attaches fragments anyway; the button just says "nothing" now.
  if (baked.length === 0 && force) {
    const { backfillFragments } = await import('./_lib/fragments.js')
    const attached = await backfillFragments(supabase, userId, 8)
    if (attached > 0) baked = await bakeMull(supabase, userId, undefined, trace, creative, budget)
  }

  if (baked.length === 0) {
    // The corpus had nothing else worth asking. On a voluntary reroll,
    // put the original back rather than leaving the slot empty — silence
    // is the right answer for a NEW question, not a reason to take away
    // the one you had. `force` skips this: it means the caller already
    // decided the standing spark itself needs to go, and an empty slot
    // is strictly better than putting back the thing that was retired.
    if (retiring && !force) {
      await supabase
        .from('sparks')
        .update({ expires_at: retiring.expires_at })
        .eq('id', retiring.id)
        .eq('user_id', userId)
    }
    // "!!" lines are the run failing (a timeout, a rejected call), not the
    // notes having nothing in them. The app says which.
    const slow = trace.some(l => l.startsWith('!!'))
    // Never a verdict on the notes; the app just asks again quietly.
    return { rerolled: false, reason: slow ? 'took too long' : 'did not land', slow: true }
  }

  // Same as the bake: anything past the first is banked behind it, with
  // a longer expiry, so the next reroll is free.
  const { data: insertedRows, error: insertErr } = await insertSparks(
    supabase,
    baked.map((spark, i) => ({
      user_id: userId,
      type: spark.type,
      project_id: spark.project_id,
      text: spark.text,
      expires_at: spark.expires_at,
      stake: spark.stake ?? null,
      subject_id: spark.subject_id ?? null,
      subject_kind: spark.subject_kind ?? null,
      sources: spark.sources ?? null,
      score: spark.score ?? null,
      form: spark.form ?? null,
      shown_at: i === 0 ? nowIso : null,
    })),
    'id, type, text, project_id, shown_at, sources, stake, score, form, projects(title)',
  )

  if (insertErr) {
    console.error('[utilities/sparks] reroll insert failed:', insertErr)
    return { rerolled: false, reason: insertErr.message }
  }

  const inserted = (insertedRows ?? []).find((r: any) => r.shown_at) ?? insertedRows?.[0] ?? null

  return { rerolled: true, spark: inserted }
}


async function handleExecutionSparks(req: VercelRequest, res: VercelResponse) {
  const resource = req.query.resource as string
  const supabase = getSupabaseClient()

  // ─── BAKE (cron) ────────────────────────────────────────────────────
  if (resource === 'bake') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const userId = getCronUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })

    // ?explain=1 runs the whole pipeline and returns why it decided what it
    // decided, without writing a row. Silence is the designed outcome of
    // four separate steps and they are indistinguishable from outside, so
    // "the channel is quiet" was an unanswerable bug report until this.
    //
    // It runs BEFORE the standing-question check on purpose. That check is
    // the normal reason a bake does nothing, so putting explain after it
    // made the trace unreachable in exactly the situation you need it:
    // something is standing, you want to know why nothing better replaced
    // it. Explain writes nothing, so there is no reason for it to defer.
    const explain = req.query.explain === '1' || req.query.explain === 'true'

    // ?experiment=1: A/B of one Flash call against a swarm of Flash-Lite
    // calls, same spend and time, scored blind. Writes nothing.
    if (req.query.experiment === '1') {
      const { runExperiment } = await import('./_lib/mull-experiment.js')
      const lines: string[] = []
      await runExperiment(supabase, userId, lines)
      return res.status(200).json({ experiment: true, trace: lines })
    }

    // The picture of them is rebuilt every night, standing question or
    // not: everything that gives back reads it (portrait.ts).
    const portraitTrace: string[] = []
    let portrait: Awaited<ReturnType<typeof import('./_lib/portrait.js')['buildPortrait']>> = null
    {
      const { buildPortrait } = await import('./_lib/portrait.js')
      const { loadEchoContext, judgeHistory } = await import('./_lib/mull-generator.js')
      const echoForPortrait = await loadEchoContext(supabase, userId)
      portrait = await buildPortrait(supabase, userId, { corrections: judgeHistory(echoForPortrait), trace: portraitTrace, force: explain })
    }

    // A question that's still standing is not replaced by a fresh one. It
    // now lives for days precisely so it can sit unanswered, and baking over
    // it every morning would take it away on exactly the day the answer was
    // due to arrive.
    const runStandingCheck = async (withDismissed: boolean) => {
      let q = supabase
        .from('sparks')
        .select('id, type, text, created_at, expires_at, shown_at, form')
        .eq('user_id', userId)
        .eq('type', 'mull')
        .is('answered_at', null)
        .gt('expires_at', new Date().toISOString())
      if (withDismissed) q = q.is('dismissed_at', null)
      return q.limit(50)
    }
    let { data: standing, error: standingErr } = await runStandingCheck(true)
    if (standingErr?.code === '42703') {
      ;({ data: standing } = await runStandingCheck(false))
    }

    // Only a take they've seen that could still be shown holds the bake
    // (spark-servable.ts): stepped-over and unseen banked ones don't.
    const isStanding = holdsTheBake((standing ?? []) as { form?: string | null; created_at?: string | null; shown_at?: string | null }[])
    if (isStanding && !explain) {
      return res.status(200).json({ baked: false, reason: 'question still standing' })
    }

    const trace: string[] = [...portraitTrace]
    if (explain) {
      // Only on explain. Five table reads is nothing next to two model
      // calls, but the nightly bake has no use for it — and "the corpus is
      // empty" vs "the corpus is unembedded" is exactly the distinction
      // this trace exists to make readable.
      const { coverageReport } = await import('./_lib/embeddings-maintenance.js')
      trace.push(...(await coverageReport(userId)).lines)
    }
    if (isStanding) {
      const s: any = standing![0]
      trace.push(
        `note: a ${s.type} question is standing (baked ${s.created_at}, expires ${s.expires_at}) — ` +
        'a real bake would stop here and write nothing; this run continues so you can see why',
      )
    }
    const baked = await bakeMull(supabase, userId, undefined, trace, false, NIGHTLY_BUDGET_MS, false, portrait)

    if (explain) {
      await probeLatency(supabase, userId, trace)
      return res.status(200).json({
        explain: true,
        wouldBake: baked.length,
        trace,
        questions: baked.map(s => ({ type: s.type, text: s.text })),
      })
    }

    if (baked.length === 0) {
      // Not a failure. Either nothing in the corpus is genuinely
      // unexamined, or the corpus had no answer to the question that was —
      // and a manufactured question is worse than an empty slot.
      console.log('[utilities/sparks] bake: nothing worth asking today', trace)
      // The reason travels with the response, not only to a log that
      // expires in an hour.
      return res.status(200).json({ baked: false, trace })
    }

    // A run writes up to three questions for the price of one. Queue order
    // is carried by expires_at, which the generator already staggers (the
    // banked one gets a longer life so it can't expire unseen while it
    // waits) -- so `today` serves the soonest-to-expire and the banked one
    // takes over with no cron run and no model call. That's the cheapest
    // question the channel can produce: one already paid for.
    const rows = baked.map(spark => ({
      user_id: userId,
      type: spark.type,
      project_id: spark.project_id,
      text: spark.text,
      expires_at: spark.expires_at,
      stake: spark.stake ?? null,
      subject_id: spark.subject_id ?? null,
      subject_kind: spark.subject_kind ?? null,
      sources: spark.sources ?? null,
      score: spark.score ?? null,
      form: spark.form ?? null,
    }))

    const { error: insertErr } = await insertSparks(supabase, rows)
    if (insertErr) {
      console.error('[utilities/sparks] bake insert failed:', insertErr)
      return res.status(500).json({ error: insertErr.message })
    }

    return res.status(200).json({ baked: true, count: rows.length, type: baked[0].type })
  }

  // ─── SPOTLIGHT (this week's idea, spotlight.ts) ─────────────────────
  if (resource === 'spotlight') {
    if (req.method !== 'GET') return res.status(405).json({ error: 'GET required' })
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const { loadSpotlight } = await import('./_lib/spotlight-load.js')
    return res.status(200).json({ spotlight: await loadSpotlight(supabase, userId) })
  }

  // ─── TODAY ──────────────────────────────────────────────────────────
  if (resource === 'today') {
    if (req.method !== 'GET') return res.status(405).json({ error: 'GET required' })
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })

    // Opening the app heals notes that never finished processing, so they
    // don't wait on GitHub's erratic schedule (stuck-memories.ts).
    {
      const { healStuckOnOpen } = await import('./_lib/stuck-memories.js')
      const { waitUntil } = await import('@vercel/functions')
      waitUntil(healStuckOnOpen(supabase, userId))
    }

    // `sources` arrives with 20261003_spark_sources.sql; until it's run the
    // select fails whole on 42703, so retry without it rather than lose the
    // question itself.
    const standing = (cols: string, withDismissed = true) => {
      let q = supabase
        .from('sparks')
        .select(cols)
        .eq('user_id', userId)
        .is('answered_at', null)
        .gt('expires_at', new Date().toISOString())
        // Legacy `forgotten` rows are no longer generated (see bakeMull) and
        // are not served either: one squats in the slot for four days at a
        // time and there is no reason to wait it out.
        .eq('type', 'mull')
      if (withDismissed) q = q.is('dismissed_at', null)
      // Soonest to expire first. A banked question is written with a
      // longer life precisely so it sorts behind the standing one, which
      // means the queue needs no created_at juggling to stay in order.
      // A few, so an old one still waiting is stepped over rather than
      // shown (spark-servable.ts).
      return q.order('expires_at', { ascending: true }).limit(30)
    }
    const BASE_COLS = 'id, type, text, project_id, shown_at, answered_at, expires_at, created_at, subject_id, subject_kind, projects(title)'
    // `stake` (20260916_spark_stake.sql) rides along so a "yes" can offer to
    // keep it in mind. Each optional column is dropped, in turn, if it
    // isn't there yet.
    let data: any[] | null = null
    let error: { code?: string; message: string } | null = null
    let withDismissed = true
    for (const cols of [`${BASE_COLS}, sources, stake, score, form`, `${BASE_COLS}, sources, stake, score`, `${BASE_COLS}, sources, stake`, `${BASE_COLS}, sources`, BASE_COLS]) {
      ;({ data, error } = (await standing(cols, withDismissed)) as { data: any[] | null; error: { code?: string; message: string } | null })
      if (error?.code === '42703' && withDismissed) {
        withDismissed = false
        ;({ data, error } = (await standing(cols, false)) as { data: any[] | null; error: { code?: string; message: string } | null })
      }
      if (error?.code !== '42703') break
    }

    if (error) {
      console.error('[utilities/sparks] today query failed:', error)
      return res.status(500).json({ error: error.message })
    }

    // One they've seen stays; otherwise the best unseen one (spark-servable.ts).
    let spark = pickToday(data ?? [])
    // An unseen take whose fact they've already been shown is stepped over
    // (fact-repeat.ts). Only checked when the pick is unseen: one query.
    if (spark && !spark.shown_at) {
      const shown = await fetchShownSparkTexts(supabase, userId)
      if (shown.length) spark = pickToday((data ?? []).filter((r: any) => r.shown_at || !repeatsAFact(String(r.text ?? ''), shown)))
    }

    // Opening the app restocks the bank when it's running dry, so takes
    // don't wait on GitHub firing the 08:00 bake (spark-servable.ts).
    {
      const rows = (data ?? []) as { form?: string | null; created_at?: string | null; shown_at?: string | null }[]
      const newest = Math.max(0, ...rows.map(r => (r.created_at ? Date.parse(r.created_at) : 0)))
      const last = Math.max(newest, lastBakeOnOpen.get(userId) ?? 0) || null
      if (bankNeedsTakes(rows, last, Date.now())) {
        lastBakeOnOpen.set(userId, Date.now())
        const { waitUntil } = await import('@vercel/functions')
        waitUntil(topUpBank(supabase, userId).catch(e => {
          console.warn('[utilities/sparks] bake on open failed:', e)
          return null
        }))
      }
    }
    if (spark && !spark.shown_at) {
      // Mark shown on first read, not on bake -- shown_at is "the user
      // actually saw this," which the mirror/attention-budget logic and
      // future analytics need distinct from when it was generated.
      //
      // The shelf life starts here too, not at generation. A banked
      // question can sit behind another one for days before anyone sees
      // it, and four days to think about something has to mean four days
      // from first sight or the banked one arrives half spent.
      const seenAt = new Date()
      spark.expires_at = new Date(seenAt.getTime() + SHELF_LIFE_HOURS * 3600_000).toISOString()
      await supabase
        .from('sparks')
        .update({ shown_at: seenAt.toISOString(), expires_at: spark.expires_at })
        .eq('id', spark.id)
    }

    // A step of a thread arrives with the lines before it (mull-thread.ts).
    if (spark?.subject_kind === 'thread') {
      const { earlierLines } = await import('./_lib/mull-thread.js')
      spark.earlier = await earlierLines(supabase, userId, spark).catch(() => [])
    }
    return res.status(200).json({ spark })
  }

  // ─── CATCH-UP (one-off) ─────────────────────────────────────────────
  // Embeddings and fragments both heal on a small daily allowance, which is
  // right as a steady state and useless for a corpus that has years of
  // thoughts with no vector at all — at 20 a day it would take months. This
  // does the same two passes with no per-run cap, in slices that fit inside
  // the function's 90s budget, and reports what's left so the caller can
  // press on until it says done. Deliberately not on a schedule: the daily
  // caps stay where they are.
  if (resource === 'catch-up') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })

    // Well under the platform's function ceiling (60s on Hobby). At 70s the
    // function was being killed mid-request, which the browser reports as a
    // bare "Failed to fetch" — no status, no body, nothing to diagnose. Short
    // slices always return, and the caller just asks again; progress is
    // visible as it goes instead of arriving all at once or not at all.
    const BUDGET_MS = 20_000
    const startedAt = Date.now()
    const timeLeft = () => Date.now() - startedAt < BUDGET_MS

    const { maintainEmbeddings } = await import('./_lib/embeddings-maintenance.js')
    const { backfillFragments } = await import('./_lib/fragments.js')

    let embeddings = 0
    let embeddingsExhausted = false
    let errors = 0
    let lastError: string | null = null
    while (timeLeft()) {
      const stats = await maintainEmbeddings(userId, 25, false)
      embeddings += stats.embeddings_created
      errors += stats.errors
      if (stats.last_error) lastError = stats.last_error
      // Creating nothing can mean there was nothing left OR that every call
      // was rejected. Those are opposite outcomes and reporting both as
      // "done, 0" is how a total failure looks like success.
      if (stats.embeddings_created === 0) { embeddingsExhausted = true; break }
    }

    // Fragments can only attach to a thought that already has a vector, so
    // this runs second and, on a first pass, may have little to work with
    // until the embeddings above have landed.
    let fragments = 0
    let fragmentsExhausted = false
    while (timeLeft()) {
      const attached = await backfillFragments(supabase, userId, 10)
      fragments += attached
      if (attached === 0) { fragmentsExhausted = true; break }
    }

    return res.status(200).json({
      embeddings_created: embeddings,
      fragments_attached: fragments,
      errors,
      last_error: lastError,
      done: embeddingsExhausted && fragmentsExhausted,
      seconds: Math.round((Date.now() - startedAt) / 1000),
    })
  }

  // ─── REROLL ─────────────────────────────────────────────────────────
  // "Ask me something else." Retires the standing question and generates
  // another through the same pipeline, so the replacement is grounded in the
  // corpus exactly as the first one was — this is not a shuffle of canned
  // text. Retiring by expiry rather than by answering keeps the history
  // honest: an unanswered question stays unanswered, which is what the type
  // rotation reads to decide what to ask next (and so what comes back is a
  // different kind of question, not the same one reworded).
  // ─── SPARK-FURTHER (pull the thread) ────────────────────────────────
  // The next step of the take on the card, from the steps before it and
  // what they said back (mull-thread.ts). Fact-checked like a nightly take.
  if (resource === 'spark-further') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    if (req.method === 'GET' && req.query.finds === '1') {
      const { unopenedNoteFinds } = await import('./_lib/note-thread.js')
      return res.status(200).json({ landed: await unopenedNoteFinds(supabase, userId) })
    }
    if (req.method === 'GET' && typeof req.query.memory_id === 'string' && req.query.memory_id) {
      const { latestNoteThread } = await import('./_lib/note-thread.js')
      return res.status(200).json(await latestNoteThread(supabase, userId, req.query.memory_id) ?? { steps: [] })
    }
    if (req.method === 'GET') {
      const projectId = req.query.project_id
      if (typeof projectId !== 'string' || !projectId) return res.status(400).json({ error: 'project_id required' })
      const { getLatestProjectThread } = await import('./_lib/mull-thread.js')
      const out = await getLatestProjectThread(supabase, userId, projectId)
      return out.ok ? res.status(200).json({ spark: out.spark }) : res.status(out.status).json({ error: out.error })
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST required' })
    const { spark_id, project_id, answer, mode } = req.body || {}
    if (answer !== undefined && typeof answer !== 'string') return res.status(400).json({ error: 'answer must be text' })
    // Pull the thread on a note, right after saying it (note-thread.ts).
    if (typeof req.body?.memory_id === 'string' && req.body.memory_id && !spark_id) {
      const { startNoteThread } = await import('./_lib/note-thread.js')
      const out = await startNoteThread(supabase, userId, req.body.memory_id)
      if (out.ok) return res.status(200).json({ spark: out.spark })
      return out.slow ? res.status(200).json({ spark: null, slow: true }) : res.status(out.status).json({ error: out.error })
    }
    if (typeof project_id === 'string' && project_id && !spark_id) {
      if (mode === 'borrow') {
        const { startProjectCollision } = await import('./_lib/mull-thread.js')
        const out = await startProjectCollision(supabase, userId, project_id)
        if (out.ok) return res.status(200).json({ spark: out.spark })
        return out.slow ? res.status(200).json({ spark: null, slow: true }) : res.status(out.status).json({ error: out.error })
      }
      const { startProjectThread } = await import('./_lib/mull-thread.js')
      const out = await startProjectThread(supabase, userId, project_id, answer)
      if (out.ok) return res.status(200).json({ spark: out.spark })
      return out.slow ? res.status(200).json({ spark: null, slow: true }) : res.status(out.status).json({ error: out.error })
    }
    if (typeof spark_id !== 'string' || !spark_id) return res.status(400).json({ error: 'spark_id or project_id required' })
    const { goFurther } = await import('./_lib/mull-thread.js')
    const out = await goFurther(supabase, userId, spark_id, answer)
    if (out.ok) return res.status(200).json({ spark: out.spark })
    return out.slow ? res.status(200).json({ spark: null, slow: true }) : res.status(out.status).json({ error: out.error })
  }

  if (resource === 'reroll-spark') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    // "Get more creative" -- the app only ever sends this after a first,
    // strict reroll already came back with nothing. See retireAndRebake.
    const creative = req.body?.creative === true
    return res.status(200).json(await retireAndRebake(supabase, userId, false, creative))
  }

  // ─── PROJECT-UPDATES (what's been said about it, newest first) ───────
  if (resource === 'project-updates') {
    if (req.method !== 'GET') return res.status(405).json({ error: 'GET required' })
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const projectId = req.query.project_id
    if (typeof projectId !== 'string' || !projectId) return res.status(400).json({ error: 'project_id required' })
    const { loadProjectMaterial } = await import('./_lib/project-material.js')
    const material = await loadProjectMaterial(supabase, userId, projectId)
    if (!material) return res.status(404).json({ error: 'project not found' })
    return res.status(200).json({
      updates: material.rows.filter(r => r.kind !== 'done').slice(0, 8).map(r => ({ kind: r.kind, text: r.text, at: r.at })),
    })
  }

  // ─── PROJECT-UPDATE (the main button: say where you got to) ─────────
  if (resource === 'project-update') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const { project_id, text, action, was } = req.body || {}
    if (typeof project_id !== 'string' || !project_id || typeof text !== 'string') return res.status(400).json({ error: 'project_id and text required' })
    if (action === 'edit') {
      const { editLastUpdate } = await import('./_lib/project-update.js')
      const edited = await editLastUpdate(supabase, userId, project_id, text, typeof was === 'string' ? was : undefined)
      return edited.ok ? res.status(200).json(edited) : res.status(edited.status).json({ error: edited.error })
    }
    const { saveProjectUpdate } = await import('./_lib/project-update.js')
    const out = await saveProjectUpdate(supabase, userId, project_id, text)
    return out.ok ? res.status(200).json(out) : res.status(out.status).json({ error: out.error })
  }

  // ─── PROMPT-PREVIEW (Settings: read the real prompts) ───────────────
  if (resource === 'prompt-preview') {
    if (req.method !== 'GET') return res.status(405).json({ error: 'GET required' })
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const { previewFastIdeaPrompt } = await import('./_lib/project-ideas/generator.js')
    const { previewTakePrompts } = await import('./_lib/mull-prompts.js')
    const { data: prefs } = await supabase.from('user_settings').select('idea_prompt').eq('user_id', userId).limit(1)
    const ideaBrief = (prefs as { idea_prompt?: unknown }[] | null)?.[0]?.idea_prompt
    const takes = previewTakePrompts(await loadTakeBrief(supabase, userId))
    return res.status(200).json({
      ideas: previewFastIdeaPrompt(typeof ideaBrief === 'string' && ideaBrief.trim() ? ideaBrief : null),
      take_draft: takes.draft,
      take_judge: takes.judge,
    })
  }

  // ─── TAKE-BRIEF (Settings: what they want from takes) ───────────────
  if (resource === 'take-brief') {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    if (req.method === 'GET') return res.status(200).json({ brief: await loadTakeBrief(supabase, userId) })
    if (req.method !== 'POST') return res.status(405).json({ error: 'GET or POST required' })
    const incoming = req.body?.brief
    if (incoming !== null && incoming !== undefined && typeof incoming !== 'string') return res.status(400).json({ error: 'brief must be text' })
    const next = typeof incoming === 'string' && incoming.trim() ? incoming.trim() : null
    if (next && next.length > 1200) return res.status(400).json({ error: 'brief must be 1200 characters or fewer' })
    const { error } = await supabase.from('user_settings').upsert({ user_id: userId, take_brief: next }, { onConflict: 'user_id' })
    if (error) return res.status(500).json({ error: error.code === '42703' ? 'Run the take_brief migration first.' : error.message })
    return res.status(200).json({ brief: next ?? '' })
  }

  // ─── TOP-UP-BANK (the app, in the background) ───────────────────────
  if (resource === 'topup-bank') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    return res.status(200).json(await topUpBank(supabase, userId))
  }

  // ─── RETIRE-AND-REBAKE (cron) ───────────────────────────────────────
  // Same operation as reroll-spark, cron-authenticated instead of
  // user-authenticated. Without this, a standing spark could only ever be
  // replaced by the person tapping "ask me something else" in the app or
  // waiting out its four-day shelf life -- there was no way to retire a
  // spark that a code fix had already made obsolete. A prompt or gate fix
  // landing mid-week left the OLD, now-known-bad question standing for
  // days regardless of how correct the fix was, because nothing about
  // deploying a fix touches a row already written to `sparks`.
  //
  // force: true -- this path exists specifically to remove a spark that's
  // already known to be wrong, so if the corpus can't produce a fresh one
  // the right outcome is an empty slot, not putting the bad one back.
  if (resource === 'retire-and-rebake') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const userId = getCronUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    return res.status(200).json(await retireAndRebake(supabase, userId, true))
  }

  // ─── DISMISS ────────────────────────────────────────────────────────
  // "not now" is an answer too. Without this it changed nothing on the
  // server, and since a spark is served until it's answered or expires,
  // the same forgotten project came back every single app open — the
  // definition of nagging. Stamping answered_at retires this spark; the
  // 21-day per-project cooldown then decides when that project may be
  // offered again.
  // ─── SPARK FOLLOW-UP ────────────────────────────────────────────────
  // One question back, so a wrong premise can be corrected while they are
  // still standing there. Writes nothing: the turns are saved together by
  // `respond` when they finish (spark-followup.ts).
  if (resource === 'spark-followup') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })

    const { spark_id, answer } = req.body || {}
    if (!spark_id || typeof answer !== 'string') {
      return res.status(400).json({ error: 'spark_id and answer required' })
    }

    const { data: spark } = await supabase
      .from('sparks')
      .select('text')
      .eq('id', spark_id)
      .eq('user_id', userId)
      .maybeSingle()
    if (!spark?.text) return res.status(200).json({ question: null })

    const { askFollowUp } = await import('./_lib/spark-followup.js')
    const followUp = await askFollowUp({ question: spark.text, answer })
    // `reason` rides along so `respond` can tag a correction when they
    // finish — see the SPARK_CORRECTION_TAG comment in corpus-provenance.ts.
    return res.status(200).json({ question: followUp?.question ?? null, reason: followUp?.reason ?? null })
  }

  if (resource === 'dismiss-spark') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })

    const { spark_id } = req.body || {}
    if (!spark_id) return res.status(400).json({ error: 'spark_id required' })

    // NOT answered_at. Dismissing wrote the same field as answering, so
    // "not interested" and "here is my answer" were the same row state --
    // which is why 4 of 36 sparks read as answered when only one of them
    // ever produced a word. Worse, the draft prompt few-shots on "questions
    // that got a real voice answer", so every dismissal was being learned
    // from as a success.
    const dismiss = (col: 'dismissed_at' | 'answered_at') => supabase
      .from('sparks')
      .update({ [col]: new Date().toISOString() })
      .eq('id', spark_id)
      .eq('user_id', userId)

    let { error } = await dismiss('dismissed_at')
    if (error?.code === '42703') {
      // Migration not applied yet. Fall back so the card still goes away,
      // and say so rather than silently poisoning the answer signal again.
      console.warn('[utilities/sparks] sparks.dismissed_at missing — run 20260915_spark_dismissal.sql')
      ;({ error } = await dismiss('answered_at'))
    }

    if (error) {
      console.error('[utilities/sparks] dismiss failed:', error)
      return res.status(500).json({ error: error.message })
    }
    return res.status(200).json({ success: true })
  }

  // ─── RESPOND ────────────────────────────────────────────────────────
  // "That landed" and "it showed up while I was out" on the daily item:
  // counted for its form so the next ones lean the way that works (carry-signal.ts).
  if (resource === 'carry-signal') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })
    const { spark_id, signal } = req.body || {}
    if (typeof spark_id !== 'string' || (signal !== 'landed' && signal !== 'showed_up')) {
      return res.status(400).json({ error: 'spark_id and signal (landed or showed_up) required' })
    }
    const out = await recordCarrySignal(supabase, userId, spark_id, signal)
    return res.status(out.ok ? 200 : 500).json(out)
  }

  if (resource === 'respond') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })

    const { spark_id, response_text, turns, is_correction, stance: rawStance } = req.body || {}
    // How they reacted to a take: a tap, before or without any words.
    const stance: 'yes' | 'no' | 'sort_of' | null =
      rawStance === 'yes' || rawStance === 'no' || rawStance === 'sort_of' ? rawStance : null
    // `turns` is the answer plus whatever they said to the follow-up. Only
    // THEIR words -- the app's follow-up question is scaffolding and is
    // never stored, or model prose would enter the corpus as "their own
    // words" and the grounding gates would later check the model against
    // itself (spark-followup.ts).
    const { joinTurns } = await import('./_lib/spark-followup.js')
    const body = Array.isArray(turns) && turns.length > 0
      ? joinTurns(turns.filter((t: unknown): t is string => typeof t === 'string'))
      : response_text
    if (!spark_id || (!body && !stance)) return res.status(400).json({ error: 'spark_id and response_text required' })

    // Just a tap: yes, no or sort of, with nothing said. That is an answer
    // (it must not read as a miss next time) but not a thought, so no note.
    if (!body) {
      const mark = (withStance: boolean) => supabase
        .from('sparks')
        .update({ answered_at: new Date().toISOString(), ...(withStance ? { stance } : {}) })
        .eq('id', spark_id)
        .eq('user_id', userId)
      let { error: tapErr } = await mark(true)
      if (tapErr?.code === '42703') {
        console.warn('[utilities/sparks] sparks.stance missing — run 20261004_spark_stance.sql')
        ;({ error: tapErr } = await mark(false))
      }
      if (tapErr) return res.status(500).json({ error: tapErr.message })
      if (stance) await recordCarrySignal(supabase, userId, spark_id, stance)
      return res.status(200).json({ success: true, processed: false })
    }

    // Fetched once, up front -- used both to record which question this
    // note answers (source_reference, below) and, further down, to report
    // which project it landed on. Processing (extractMetadata) overwrites
    // title and body with its own summary, so source_reference is the one
    // place left, after the fact, that still says what prompted this note.
    const { data: sparkRow } = await supabase
      .from('sparks')
      .select('text, project_id')
      .eq('id', spark_id)
      .eq('user_id', userId)
      .maybeSingle()

    const uniqueId = `spark_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
    const { data: memory, error: memErr } = await supabase
      .from('memories')
      .insert({
        audiopen_id: uniqueId,
        title: 'Spark response',
        body,
        orig_transcript: body,
        // Marked at insert, and the marker survives processing because
        // process-memory.ts merges tags rather than replacing them (the same
        // trick projects.ts uses for morning follow-ups). Everything that
        // treats the corpus as a record of what the user said UNPROMPTED
        // filters on this: an answer is a real thought, but it is not
        // evidence that they returned to a project on their own.
        //
        // `is_correction` comes from the one follow-up (spark-followup.ts):
        // the model named "correction" as ITS reason for asking, meaning
        // their answer already told us a question's premise was wrong.
        // SPARK_CORRECTION_TAG singles that note out so loadCorrections
        // (mull-generator.ts) can hand it back to future draft calls as
        // plain, undated context -- not a capture, just a reason not to
        // ask the same wrong thing again.
        tags: is_correction === true || stance === 'no'
          ? [SPARK_RESPONSE_TAG, SPARK_CORRECTION_TAG]
          : [SPARK_RESPONSE_TAG],
        // Provenance only -- never fed to the model as "something they
        // said" (corpus-provenance.ts). Lets the note reference what it's
        // answering even after processing rewrites title and body.
        source_reference: sparkRow?.text
          ? { type: 'spark', id: spark_id, title: sparkRow.text.slice(0, 300) }
          : null,
        audiopen_created_at: new Date().toISOString(),
        processed: false,
        user_id: userId,
      })
      .select()
      .single()

    if (memErr) {
      console.error('[utilities/sparks] respond memory insert failed:', memErr)
      return res.status(500).json({ error: memErr.message })
    }

    const markAnswered = (withStance: boolean) => supabase
      .from('sparks')
      .update({
        answered_at: new Date().toISOString(),
        response_memory_id: memory.id,
        ...(withStance && stance ? { stance } : {}),
      })
      .eq('id', spark_id)
      .eq('user_id', userId)
    let { error: updateErr } = await markAnswered(true)
    if (updateErr?.code === '42703') {
      // Migration not applied yet: the answer still saves, just without the tap.
      console.warn('[utilities/sparks] sparks.stance missing — run 20261004_spark_stance.sql')
      ;({ error: updateErr } = await markAnswered(false))
    }

    if (updateErr) {
      console.error('[utilities/sparks] respond spark update failed:', updateErr)
      return res.status(500).json({ error: updateErr.message })
    }
    if (stance) await recordCarrySignal(supabase, userId, spark_id, stance)

    // Process it BEFORE returning. This was fire-and-forget, and a Vercel
    // function has no obligation to finish work started after the response is
    // sent -- so the answer stayed unprocessed: no title, no embedding, no
    // place in any search. The one answer this app has ever received sat like
    // that for two days. An answer that changes nothing about future
    // questions is the entire feature failing silently.
    //
    // coreOnly keeps it inside the request budget (one extract + one embed,
    // ~5s) and deliberately skips fragment attachment -- see ProcessOptions.
    // Process in the background via waitUntil so answering Today's Take returns
    // immediately while Vercel still guarantees extraction + embedding completes.
    let processed = true
    try {
      const { waitUntil } = await import('@vercel/functions')
      const { processMemory } = await import('./_lib/process-memory.js')
      waitUntil(
        processMemory(memory.id, { coreOnly: true }).catch((e) => {
          console.error('[utilities/sparks] respond background processing failed:', e)
        }),
      )
    } catch (e) {
      processed = false
      console.error('[utilities/sparks] respond processing setup failed:', e)
    }

    // Which project this lands on, so the app can say what answering just
    // did rather than swallowing it. The claim is real: the answer goes
    // through the same pipeline as any capture, and the session briefing
    // reads both attached fragments and corpus-wide recall, so it genuinely
    // shows up the next time this project is planned. Reuses the spark row
    // fetched above rather than asking again.
    let projectTitle: string | null = null
    if (sparkRow?.project_id) {
      const { data: proj } = await supabase
        .from('projects')
        .select('title')
        .eq('id', sparkRow.project_id)
        .eq('user_id', userId)
        .maybeSingle()
      projectTitle = proj?.title ?? null
    }

    return res.status(200).json({ ok: true, processed, project_title: projectTitle })
  }

  return res.status(404).json({ error: `Unknown resource: ${resource}` })
}

async function handleExecutionProposals(req: VercelRequest, res: VercelResponse) {
  const resource = req.query.resource as string
  const supabase = getSupabaseClient()

  // ─── DRIFT DECAY (cron) ─────────────────────────────────────────────
  // High drift + silence -> let it go, quietly, no confirmation (SPEC.md).
  // Never touches the live project, and never deletes fragments/memories.
  if (resource === 'drift-decay') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const userId = getCronUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })

    const result = await runDriftDecay(supabase, userId)
    return res.status(200).json({ harvested: result.harvested.length, project_ids: result.harvested })
  }

  // ─── RE-EMBED ARTICLES (cron) ───────────────────────────────────────
  // One-off-ish repair, safe to re-run: article vectors written before
  // article-text.ts described the 100-character card teaser rather than the
  // article. The ordinary backfill only fills nulls, and these rows are
  // wrong rather than missing, so nothing else would ever revisit them.
  if (resource === 'reembed-articles') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const userId = getCronUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })

    const { reembedArticles } = await import('./_lib/embeddings-maintenance.js')
    const stats = await reembedArticles(userId)
    return res.status(200).json(stats)
  }

  // ─── BACKFILL EMBEDDINGS (cron) ─────────────────────────────────────
  // Everything in the corpus should have a vector, and the only way to know
  // whether it does is to count. Returns the coverage report either way, so
  // `job=backfill-embeddings` answers "is the corpus actually embedded?"
  // from a phone — the question five of the mull channel's six gatherers
  // silently depend on.
  if (resource === 'backfill-embeddings') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const userId = getCronUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })

    const { maintainEmbeddings, coverageReport } = await import('./_lib/embeddings-maintenance.js')

    // Same short-slice rule as catch-up: well under the platform's 60s
    // ceiling, and the caller just asks again. A function killed mid-request
    // reports as a bare "Failed to fetch" with nothing to diagnose.
    const BUDGET_MS = 25_000
    const startedAt = Date.now()
    let created = 0
    let errors = 0
    let lastError: string | null = null
    while (Date.now() - startedAt < BUDGET_MS) {
      const stats = await maintainEmbeddings(userId, 25, false)
      created += stats.embeddings_created
      errors += stats.errors
      if (stats.last_error) lastError = stats.last_error
      // Creating nothing means there was nothing left OR that every call was
      // rejected. Opposite outcomes; the coverage report below tells them
      // apart, which is the whole point of returning it.
      if (stats.embeddings_created === 0) break
    }

    const coverage = await coverageReport(userId)
    return res.status(200).json({
      embeddings_created: created,
      errors,
      last_error: lastError,
      coverage: coverage.tables,
      trace: coverage.lines,
    })
  }

  // ─── REPROCESS BACKLOG (cron) ───────────────────────────────────────
  // Notes that never finished processing, in time-bounded slices.
  //
  // The daily job takes six a night, which is right for a trickle and wrong
  // for a backlog: 53 notes had been stuck for up to eight months behind a
  // schema bug (schemas.ts), and nine days of drip-feed means nine days
  // before anyone can judge whether the corpus is fixed. Call this until
  // `remaining` is 0.
  if (resource === 'reprocess-backlog') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
    const userId = getCronUserId(req)
    if (!userId) return res.status(401).json({ error: 'Unauthorized' })

    const { processMemory } = await import('./_lib/process-memory.js')

    const BUDGET_MS = 40_000
    const startedAt = Date.now()
    const processed: string[] = []
    const failed: Array<{ id: string; error: string }> = []

    // Oldest first, so the backlog drains in the order it built up.
    const { data: stuck, error: fetchErr } = await supabase
      .from('memories')
      .select('id, title, process_attempts')
      .eq('user_id', userId)
      .eq('processed', false)
      .or('process_attempts.is.null,process_attempts.lt.5')
      .order('created_at', { ascending: true })
      .limit(40)
    if (fetchErr) return res.status(500).json({ error: fetchErr.message })

    for (const m of stuck ?? []) {
      // Each note is a Gemini extract plus an embed. Stop before the
      // platform kills the function mid-write, which would cost an attempt
      // for no work -- the way the whole backlog was buried in the first
      // place.
      if (Date.now() - startedAt > BUDGET_MS) break
      try {
        await processMemory(m.id)
        processed.push(m.id)
      } catch (e) {
        failed.push({ id: m.id, error: e instanceof Error ? e.message : String(e) })
      }
    }

    // Counted after the run, so "call again" is answerable without guessing.
    const { count: remaining } = await supabase
      .from('memories')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('processed', false)
      .or('process_attempts.is.null,process_attempts.lt.5')

    return res.status(200).json({
      processed: processed.length,
      failed: failed.length,
      // Named, not just counted: a run that fails every note and a run with
      // nothing left to do both report 0 processed.
      errors: failed.slice(0, 5),
      remaining: remaining ?? 0,
      done: (remaining ?? 0) === 0,
    })
  }

  return res.status(404).json({ error: `Unknown resource: ${resource}` })
}

export default withErrorLog('utilities', route)
