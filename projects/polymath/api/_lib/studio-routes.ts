/**
 * Living Studio endpoints:
 *   - GET  ?resource=studio-bench&project_id=...  (0 LLM calls: walk notes since last session + creative fuel)
 *   - POST ?resource=studio-mode                  ({ project_id, mode: 'studio' | 'composting' })
 *   - POST ?resource=studio-spark                 ({ project_id } — 1 cheap Flash-Lite 5-min zero-setup warm-up)
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadProjectNotes } from './corpus.js'
import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { parseModelJson } from './schemas.js'
import { PLAIN_ENGLISH_RULES } from './plain-english.js'

export type StudioMode = 'studio' | 'composting'

export interface BenchNote {
  id: string
  title: string
  said: string
  created_at: string
}

export interface BenchFuel {
  id: string
  kind: 'reading' | 'list'
  title: string
  subtitle?: string | null
  url?: string | null
}

export interface StudioSpark {
  prompt: string
  minutes: number
  material: string
}

export interface ProjectDossier {
  /** 1-2 plain sentences capturing what this project really is in their head. */
  vision: string
  /** The real creative choice, snag, or tension they're wrestling with right now. */
  tension: string
  /** Named artists, films, books, places, or sensibilities that share its DNA. */
  taste_anchors: string[]
  /** What they refuse to let it become (clichés, anti-goals). */
  anti_goals: string[]
  /** Latest pointed question left by the podcast hosts for their next update. */
  host_question?: string | null
  host_question_at?: string | null
  updated_at: string
}

/** Pure: read a validated ProjectDossier from project.metadata. */
export function readDossier(metadata: unknown): ProjectDossier | null {
  if (!metadata || typeof metadata !== 'object') return null
  const raw = (metadata as { dossier?: unknown }).dossier
  if (!raw || typeof raw !== 'object') return null
  const d = raw as Record<string, unknown>
  const vision = typeof d.vision === 'string' ? d.vision.trim() : ''
  const tension = typeof d.tension === 'string' ? d.tension.trim() : ''
  const host_question = typeof d.host_question === 'string' && d.host_question.trim() ? d.host_question.trim() : null
  const host_question_at = typeof d.host_question_at === 'string' ? d.host_question_at : null
  const taste_anchors = Array.isArray(d.taste_anchors)
    ? d.taste_anchors.filter((x): x is string => typeof x === 'string' && !!x.trim()).map(x => x.trim()).slice(0, 6)
    : []
  const anti_goals = Array.isArray(d.anti_goals)
    ? d.anti_goals.filter((x): x is string => typeof x === 'string' && !!x.trim()).map(x => x.trim()).slice(0, 5)
    : []
  if (!vision && !tension && !host_question && !taste_anchors.length) return null
  return {
    vision,
    tension,
    taste_anchors,
    anti_goals,
    host_question,
    host_question_at,
    updated_at: typeof d.updated_at === 'string' ? d.updated_at : new Date().toISOString(),
  }
}

/** Pure: render a ProjectDossier into concise prompt lines for the podcast & spark engines. */
export function formatDossierForPrompt(dossier: ProjectDossier | null | undefined): string {
  if (!dossier) return ''
  const lines: string[] = []
  if (dossier.vision) lines.push(`What it really is in their head: ${dossier.vision}`)
  if (dossier.tension) lines.push(`Live creative tension: ${dossier.tension}`)
  if (dossier.taste_anchors.length) lines.push(`Taste DNA / touchstones: ${dossier.taste_anchors.join(', ')}`)
  if (dossier.anti_goals.length) lines.push(`Refuses to become: ${dossier.anti_goals.join('; ')}`)
  return lines.join('\n')
}

const STOP = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'about', 'some',
  'your', 'have', 'been', 'will', 'more', 'just', 'like', 'make', 'making', 'project',
])

function keywordsOf(text: string): string[] {
  return [...new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 4 && !STOP.has(w)),
  )]
}

/** Pure: match recent likes/reading against a project's keywords. */
export function matchCreativeFuel(
  projectText: string,
  reading: { id: string; title?: string | null; url?: string | null; excerpt?: string | null }[],
  listItems: { id: string; content?: string | null; metadata?: Record<string, unknown> | null }[],
  limit = 4,
): BenchFuel[] {
  const keys = keywordsOf(projectText)
  if (!keys.length) return []
  const scored: { fuel: BenchFuel; score: number }[] = []

  for (const r of reading) {
    const title = (r.title ?? '').trim()
    if (!title) continue
    const hay = `${title} ${r.excerpt ?? ''}`.toLowerCase()
    const hits = keys.filter(k => hay.includes(k)).length
    if (hits > 0) {
      scored.push({
        fuel: { id: r.id, kind: 'reading', title, url: r.url ?? null },
        score: hits,
      })
    }
  }

  for (const item of listItems) {
    const content = (item.content ?? '').trim()
    if (!content) continue
    const meta = (item.metadata ?? {}) as Record<string, unknown>
    const subtitle = typeof meta.creator === 'string' ? meta.creator : typeof meta.subtitle === 'string' ? meta.subtitle : null
    const hay = `${content} ${subtitle ?? ''}`.toLowerCase()
    const hits = keys.filter(k => hay.includes(k)).length
    if (hits > 0) {
      scored.push({
        fuel: { id: item.id, kind: 'list', title: content, subtitle },
        score: hits,
      })
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(s => s.fuel)
}

export async function handleStudioBench(
  req: VercelRequest,
  res: VercelResponse,
  supabase: SupabaseClient,
  userId: string,
) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET required' })
  const projectId = typeof req.query.project_id === 'string' ? req.query.project_id : ''
  if (!projectId) return res.status(400).json({ error: 'project_id required' })

  const [projRes, notes, readRes, listRes] = await Promise.all([
    supabase
      .from('projects')
      .select('id, title, description, status, last_active, last_closeout_text, metadata')
      .eq('id', projectId)
      .eq('user_id', userId)
      .single(),
    loadProjectNotes(supabase, userId, projectId, { limit: 12 }),
    supabase
      .from('reading_queue')
      .select('id, title, url, excerpt')
      .eq('user_id', userId)
      .eq('resonance', 'good')
      .order('updated_at', { ascending: false })
      .limit(30),
    supabase
      .from('list_items')
      .select('id, content, metadata')
      .eq('user_id', userId)
      .neq('reaction', 'off')
      .order('created_at', { ascending: false })
      .limit(40),
  ])

  if (projRes.error || !projRes.data) {
    return res.status(404).json({ error: 'Project not found' })
  }

  const project = projRes.data as {
    id: string
    title: string
    description: string | null
    status: string | null
    last_active: string | null
    last_closeout_text: string | null
    metadata: Record<string, unknown> | null
  }

  const meta = (project.metadata && typeof project.metadata === 'object' ? project.metadata : {}) as Record<string, unknown>
  const explicitMode = meta.studio_mode === 'composting' || meta.studio_mode === 'studio' ? meta.studio_mode : null
  const quietDays = project.last_active
    ? Math.floor((Date.now() - Date.parse(project.last_active)) / 86_400_000)
    : 0
  const mode: StudioMode = explicitMode ?? (meta.stage === 'idea' || quietDays >= 28 ? 'composting' : 'studio')

  // Only surface genuinely fresh walk notes captured AFTER the latest project update
  // (never replay old 12 Dec updates that already live in More → Notes).
  const [updStrRes, updObjRes] = await Promise.all([
    supabase
      .from('memories')
      .select('created_at')
      .eq('user_id', userId)
      .filter('source_reference', 'eq', JSON.stringify(`project:${projectId}`))
      .like('audiopen_id', 'update_%')
      .order('created_at', { ascending: false })
      .limit(1),
    supabase
      .from('memories')
      .select('created_at')
      .eq('user_id', userId)
      .filter('source_reference->>type', 'eq', 'project')
      .filter('source_reference->>id', 'eq', projectId)
      .like('audiopen_id', 'update_%')
      .order('created_at', { ascending: false })
      .limit(1),
  ])
  const updateTimes = [
    ...((updStrRes.data ?? []) as { created_at?: string }[]),
    ...((updObjRes.data ?? []) as { created_at?: string }[]),
  ]
    .map(r => (r.created_at ? Date.parse(r.created_at) : NaN))
    .filter(Number.isFinite)
  const lastUpdateMs = updateTimes.length ? Math.max(...updateTimes) : 0

  const closeoutNorm = (project.last_closeout_text ?? '').trim().toLowerCase()
  const sinceLast: BenchNote[] = notes
    .filter(n => {
      const saidNorm = n.said.trim().toLowerCase()
      if (closeoutNorm && saidNorm === closeoutNorm) return false
      if (n.title.startsWith('Brief on ') || n.title.startsWith('Reply on ')) return false
      const createdMs = Date.parse(n.created_at)
      if (lastUpdateMs > 0 && Number.isFinite(createdMs) && createdMs <= lastUpdateMs) return false
      return true
    })
    .slice(0, 4)
    .map(n => ({ id: n.id, title: n.title, said: n.said, created_at: n.created_at }))

  const tags = Array.isArray(meta.tags) ? (meta.tags as string[]).join(' ') : ''
  const dossier = readDossier(project.metadata)
  const fuel = matchCreativeFuel(
    `${project.title} ${project.description ?? ''} ${dossier?.vision ?? ''} ${dossier?.taste_anchors.join(' ') ?? ''} ${tags}`,
    (readRes.data ?? []) as any[],
    (listRes.data ?? []) as any[],
    4,
  )

  return res.status(200).json({ mode, sinceLast, fuel, dossier })
}

export async function handleStudioMode(
  req: VercelRequest,
  res: VercelResponse,
  supabase: SupabaseClient,
  userId: string,
) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
  const projectId = typeof req.body?.project_id === 'string' ? req.body.project_id : ''
  const mode = req.body?.mode === 'composting' ? 'composting' : req.body?.mode === 'studio' ? 'studio' : null
  if (!projectId || !mode) return res.status(400).json({ error: 'project_id and mode (studio|composting) required' })

  const { data: project, error: fetchErr } = await supabase
    .from('projects')
    .select('metadata')
    .eq('id', projectId)
    .eq('user_id', userId)
    .single()

  if (fetchErr || !project) return res.status(404).json({ error: 'Project not found' })

  const nextMetadata = {
    ...((project.metadata && typeof project.metadata === 'object' ? project.metadata : {}) as Record<string, unknown>),
    studio_mode: mode,
  }
  const { error } = await supabase
    .from('projects')
    .update({ metadata: nextMetadata })
    .eq('id', projectId)
    .eq('user_id', userId)

  if (error) return res.status(500).json({ error: error.message })
  return res.status(200).json({ mode })
}

export async function handleStudioSpark(
  req: VercelRequest,
  res: VercelResponse,
  supabase: SupabaseClient,
  userId: string,
) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
  const projectId = typeof req.body?.project_id === 'string' ? req.body.project_id : ''
  if (!projectId) return res.status(400).json({ error: 'project_id required' })

  const [projRes, notes] = await Promise.all([
    supabase
      .from('projects')
      .select('id, title, description, last_closeout_text, metadata')
      .eq('id', projectId)
      .eq('user_id', userId)
      .single(),
    loadProjectNotes(supabase, userId, projectId, { limit: 4 }),
  ])

  if (projRes.error || !projRes.data) return res.status(404).json({ error: 'Project not found' })
  const p = projRes.data as {
    title: string
    description: string | null
    last_closeout_text: string | null
    metadata: Record<string, unknown> | null
  }
  const dossierText = formatDossierForPrompt(readDossier(p.metadata))
  const contextLines = [
    dossierText || null,
    p.description ? `About: ${p.description}` : null,
    p.last_closeout_text ? `Last note: ${p.last_closeout_text.slice(0, 260)}` : null,
    ...notes.slice(0, 3).map(n => `Note: ${n.said.slice(0, 200)}`),
  ].filter(Boolean)

  const prompt = `Someone wants a tiny, zero-setup 5-minute creative warm-up to break friction on their project "${p.title}".
${contextLines.length ? `\nWHAT THEY'VE SAID ABOUT IT:\n${contextLines.join('\n')}\n` : ''}
Give ONE concrete, playful, physical or creative 5-minute micro-study they can do RIGHT NOW with whatever is in front of them (a pen and scrap of paper, their phone voice recorder, two tracks, 100 words, one photo).
- NEVER give a chore or quota ("write 3 pages", "organise files", "make a plan", "research").
- Give a tight creative constraint that makes starting feel fun and small.
- Keep "prompt" under 28 words.
- "material": 2-4 words naming what's needed (e.g. "Pen + scrap paper", "Phone + 2 tracks", "Blank note").
${PLAIN_ENGLISH_RULES}

Respond with JSON only:
{"prompt": "", "minutes": 5, "material": ""}`

  try {
    const raw = await generateText(prompt, {
      model: MODELS.DEFAULT_CHAT,
      responseFormat: 'json',
      thinkingLevel: 'low',
      maxTokens: 250,
      temperature: 0.85,
      timeoutMs: 12_000,
    })
    const parsed = parseModelJson(raw) as Record<string, unknown> | null
    const text = typeof parsed?.prompt === 'string' ? parsed.prompt.trim() : ''
    const material = typeof parsed?.material === 'string' ? parsed.material.trim().slice(0, 40) : 'Whatever is nearby'
    const minutes = typeof parsed?.minutes === 'number' && parsed.minutes >= 2 && parsed.minutes <= 10 ? Math.round(parsed.minutes) : 5
    if (!text) return res.status(500).json({ error: 'Could not generate a warm-up right now' })
    return res.status(200).json({ spark: { prompt: text, minutes, material } satisfies StudioSpark })
  } catch (e) {
    return res.status(500).json({ error: e instanceof Error ? e.message : 'Could not generate a warm-up right now' })
  }
}

/**
 * POST ?resource=studio-dossier
 * Distils a 30–60s voice brief, steer/correction, or reply to a podcast host question
 * into a Living Project Dossier stored on `project.metadata.dossier` (Flash-Lite, ~0.02p).
 */
export async function handleStudioDossier(
  req: VercelRequest,
  res: VercelResponse,
  supabase: SupabaseClient,
  userId: string,
) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' })
  const projectId = typeof req.body?.project_id === 'string' ? req.body.project_id : ''
  const said = typeof req.body?.said === 'string' ? req.body.said.replace(/\s+/g, ' ').trim().slice(0, 3000) : ''
  const mode = req.body?.mode === 'steer' ? 'steer' : req.body?.mode === 'reply' ? 'reply' : 'brief'
  const question = typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 300) : null
  if (!projectId || !said) return res.status(400).json({ error: 'project_id and said required' })

  const { data: project, error: fetchErr } = await supabase
    .from('projects')
    .select('id, title, description, last_closeout_text, metadata')
    .eq('id', projectId)
    .eq('user_id', userId)
    .single()

  if (fetchErr || !project) return res.status(404).json({ error: 'Project not found' })

  const p = project as {
    id: string
    title: string
    description: string | null
    last_closeout_text: string | null
    metadata: Record<string, unknown> | null
  }
  const existing = readDossier(p.metadata)
  const existingBlock = formatDossierForPrompt(existing)

  const modeHint = mode === 'steer'
    ? 'They are CORRECTING how Theseus understands this project. Trust their new words over anything in the old dossier that conflicts.'
    : mode === 'reply'
      ? `They are REPLYING to a question the podcast hosts asked${question ? ` ("${question}")` : ''}. Fold their answer cleanly into the dossier so the next episode knows their stance.`
      : 'They just gave a 60-second creative brief explaining what this project really is in their head.'

  const prompt = `Update the Living Creative Dossier for the project "${p.title}".
${modeHint}

${p.description ? `PROJECT DESCRIPTION: ${p.description}\n` : ''}${existingBlock ? `CURRENT DOSSIER:\n${existingBlock}\n` : ''}NEW WORDS FROM THE MAKER:
"${said}"

Distil this into a crisp **Creative Compass** that the maker wants pinned above their desk every time they sit down to work — using ONLY what they actually said (plus anything uncontradicted from CURRENT DOSSIER). Never invent influences, characters, or goals they did not mention.
- "vision": 1–2 punchy, direct sentences capturing the *spirit, texture, and creative aim* of the work (max 200 chars). NEVER write in awkward third-person about the user ("the author tries to...", "the maker wants to...", "a user is writing..."). Write directly about the work itself. Bad: "A man drops off the internet while the author tries to write a clever book." Good: "A dry, human novel about going offline to become a postman — genuinely clever and understated, never preachy."
- "tension": 1 sharp sentence naming the single live creative question or choice that matters most right now (max 180 chars, or "" if none mentioned).
- "taste_anchors": array of 0–5 short named touchstones they mentioned (artists, films, books, places, eras, aesthetics).
- "anti_goals": array of 0–4 clichés or things they explicitly refuse to let it become (short phrases, e.g. "smug tech satire", "sterile chill-beats").
${PLAIN_ENGLISH_RULES}

Reply with JSON only:
{"vision": "", "tension": "", "taste_anchors": [], "anti_goals": []}`

  try {
    const raw = await generateText(prompt, {
      model: MODELS.DEFAULT_CHAT,
      responseFormat: 'json',
      thinkingLevel: 'low',
      maxTokens: 450,
      temperature: 0.3,
      timeoutMs: 15_000,
    })
    const parsed = parseModelJson(raw) as Record<string, unknown> | null
    const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
    const arr = (v: unknown, maxItems: number, maxLen: number) =>
      Array.isArray(v)
        ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map(x => x.trim().slice(0, maxLen)).slice(0, maxItems)
        : []

    const now = new Date().toISOString()
    const nextDossier: ProjectDossier = {
      vision: str(parsed?.vision, 240) || existing?.vision || said.slice(0, 220),
      tension: str(parsed?.tension, 200) || existing?.tension || '',
      taste_anchors: arr(parsed?.taste_anchors, 6, 60),
      anti_goals: arr(parsed?.anti_goals, 5, 80),
      host_question: mode === 'reply' ? null : (existing?.host_question ?? null),
      host_question_at: mode === 'reply' ? null : (existing?.host_question_at ?? null),
      updated_at: now,
    }

    const nextMetadata = {
      ...(p.metadata && typeof p.metadata === 'object' ? p.metadata : {}),
      dossier: nextDossier,
    }

    const { error: upErr } = await supabase
      .from('projects')
      .update({ metadata: nextMetadata, last_active: now })
      .eq('id', projectId)
      .eq('user_id', userId)
    if (upErr) return res.status(500).json({ error: upErr.message })

    // Also save their words as a project-linked note so search, bench, and embeddings stay in sync.
    void supabase.from('memories').insert({
      user_id: userId,
      title: mode === 'reply' ? `Reply on ${p.title}` : `Brief on ${p.title}`,
      body: said,
      orig_transcript: said,
      tags: ['studio-brief', mode === 'reply' ? 'host-reply' : 'project-dossier'],
      source_reference: { type: 'project', id: projectId },
      processed: true,
    })

    return res.status(200).json({ dossier: nextDossier })
  } catch (e) {
    return res.status(500).json({ error: e instanceof Error ? e.message : 'Could not update dossier right now' })
  }
}
