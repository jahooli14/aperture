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

  // Exclude the note that is literally the last closeout text already shown above.
  const closeoutNorm = (project.last_closeout_text ?? '').trim().toLowerCase()
  const sinceLast: BenchNote[] = notes
    .filter(n => !closeoutNorm || n.said.trim().toLowerCase() !== closeoutNorm)
    .slice(0, 5)
    .map(n => ({ id: n.id, title: n.title, said: n.said, created_at: n.created_at }))

  const tags = Array.isArray(meta.tags) ? (meta.tags as string[]).join(' ') : ''
  const fuel = matchCreativeFuel(
    `${project.title} ${project.description ?? ''} ${tags}`,
    (readRes.data ?? []) as any[],
    (listRes.data ?? []) as any[],
    4,
  )

  return res.status(200).json({ mode, sinceLast, fuel })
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
      .select('id, title, description, last_closeout_text')
      .eq('id', projectId)
      .eq('user_id', userId)
      .single(),
    loadProjectNotes(supabase, userId, projectId, { limit: 4 }),
  ])

  if (projRes.error || !projRes.data) return res.status(404).json({ error: 'Project not found' })
  const p = projRes.data as { title: string; description: string | null; last_closeout_text: string | null }
  const contextLines = [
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
