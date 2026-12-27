/**
 * Automatic AI-generated Risograph cover illustrations for projects.
 *
 * Generates a cohesive Risograph Studio Print / Editorial Zine cover image
 * tailored to the project's title and description, stores it in Supabase
 * Storage (VOICE_BUCKET at `${userId}/covers/${projectId}.png`), persists
 * `metadata.cover_path` on the `projects` row, and returns a 3600s signed URL.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { SupabaseClient } from '@supabase/supabase-js'
import { GoogleGenAI } from '@google/genai'
import { VOICE_BUCKET } from './voice-audio.js'

// Seven days: covers stay cached in localStorage and the Service Worker all week.
const SIGNED_URL_TTL_SECONDS = 604_800

interface ProjectRow {
  id: string
  title: string
  description: string | null
  metadata: Record<string, unknown> | null
}

function buildCoverPrompt(title: string, description: string | null): string {
  const desc = description?.trim()
    ? ` Project context: ${description.trim().slice(0, 300)}.`
    : ''
  return [
    `Editorial zine cover illustration in authentic Risograph studio print style for a creative project titled "${title}".${desc}`,
    'Visual palette and texture: Warm Archival Paper (#f7f3ea) background, Deep Ink (#11152a) bold linework and stipple shading, and layered flat Risograph Pastels in peach (#f7c9a3), mint (#bde8cf), butter (#f5e59c), and lilac (#d4c6f0) with subtle halftone grain and slight print overprint.',
    'Composition: minimalist symbolic object or studio scene representing the project, centered with generous margins, 16:9 horizontal framing.',
    'Strict constraint: NO text, NO words, NO letters, NO numbers, NO typography anywhere in the image.',
  ].join(' ')
}

async function createCoverSignedUrl(
  supabase: SupabaseClient,
  path: string,
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(VOICE_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS)
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Failed to create signed cover URL')
  }
  return data.signedUrl
}

async function generateRisographCover(
  title: string,
  description: string | null,
): Promise<{ buffer: Buffer; mimeType: string }> {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured')
  }

  const ai = new GoogleGenAI({ apiKey })
  const prompt = buildCoverPrompt(title, description)

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: prompt,
      config: {
        responseModalities: ['IMAGE'],
        // Without this the model draws a square, and every frame is wide.
        imageConfig: { aspectRatio: '16:9' },
      },
    })

    const parts = response.candidates?.[0]?.content?.parts ?? []
    for (const part of parts) {
      const inline = part.inlineData
      if (inline?.data) {
        return {
          buffer: Buffer.from(inline.data, 'base64'),
          mimeType: inline.mimeType || 'image/png',
        }
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    if (/\b(402|429)\b|prepayment|depleted|quota|billing/i.test(msg)) {
      throw err
    }
    console.warn('[project-cover] gemini-2.5-flash-image failed, falling back to imagen-3.0-generate-002:', err)
  }

  const fallback = await ai.models.generateImages({
    model: 'imagen-3.0-generate-002',
    prompt,
    config: {
      numberOfImages: 1,
      aspectRatio: '16:9',
      outputMimeType: 'image/png',
    },
  })

  const imageBytes = fallback.generatedImages?.[0]?.image?.imageBytes
  if (!imageBytes) {
    throw new Error('Image generation returned no image data')
  }

  return {
    buffer: Buffer.from(imageBytes, 'base64'),
    mimeType: 'image/png',
  }
}

const MADE_BUCKET = 'made'
const LEGACY_OUTPUT_BUCKET = 'thought-images'

async function resolveOutputCoverUrl(
  supabase: SupabaseClient,
  userId: string,
  projectId: string,
  outputId: string,
): Promise<string | null> {
  const { data: row } = await supabase
    .from('project_outputs')
    .select('id, path, bucket, kind, link_meta')
    .eq('id', outputId)
    .eq('project_id', projectId)
    .eq('user_id', userId)
    .maybeSingle<{
      id: string
      path: string | null
      bucket: string | null
      kind: string
      link_meta: { image?: string } | null
    }>()
  if (!row) return null
  if (row.kind === 'image' && row.path) {
    const bucket = row.bucket ?? LEGACY_OUTPUT_BUCKET
    if (bucket === MADE_BUCKET) {
      const { data, error } = await supabase.storage.from(MADE_BUCKET).createSignedUrl(row.path, SIGNED_URL_TTL_SECONDS)
      if (error || !data?.signedUrl) return null
      return data.signedUrl
    }
    return supabase.storage.from(bucket).getPublicUrl(row.path).data.publicUrl
  }
  if (row.kind === 'link' && row.link_meta?.image) {
    return row.link_meta.image
  }
  return null
}

export async function handleProjectCover(
  req: VercelRequest,
  res: VercelResponse,
  supabase: SupabaseClient,
  userId: string,
) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'GET or POST required' })
  }

  const projectId = req.method === 'GET' ? req.query.project_id : req.body?.project_id
  if (typeof projectId !== 'string' || !projectId) {
    return res.status(400).json({ error: 'project_id required' })
  }

  const { data: project, error: fetchError } = await supabase
    .from('projects')
    .select('id, title, description, metadata')
    .eq('id', projectId)
    .eq('user_id', userId)
    .single<ProjectRow>()

  if (fetchError || !project) {
    return res.status(404).json({ error: 'Project not found' })
  }

  const meta = (project.metadata && typeof project.metadata === 'object' ? project.metadata : {}) as Record<string, unknown>
  const existingPath = typeof meta.cover_path === 'string' && meta.cover_path ? meta.cover_path : null
  const coverSource = typeof meta.cover_source === 'string' ? meta.cover_source : null
  const coverOutputId = typeof meta.cover_output_id === 'string' && meta.cover_output_id ? meta.cover_output_id : null

  // Explicit user action: pick an uploaded output as the project cover.
  if (req.method === 'POST' && req.body?.action === 'use-output') {
    const outputId = typeof req.body?.output_id === 'string' ? req.body.output_id : ''
    if (!outputId) return res.status(400).json({ error: 'output_id required' })
    const url = await resolveOutputCoverUrl(supabase, userId, projectId, outputId)
    if (!url) return res.status(404).json({ error: 'Output image not found' })
    const nextMetadata = { ...meta, cover_source: 'output', cover_output_id: outputId }
    const { error: updateError } = await supabase
      .from('projects')
      .update({ metadata: nextMetadata })
      .eq('id', projectId)
      .eq('user_id', userId)
    if (updateError) return res.status(500).json({ error: updateError.message })
    return res.status(200).json({ url, cover_source: 'output', cover_output_id: outputId })
  }

  // Explicit user action: switch back to the AI cartoon Risograph cover.
  if (req.method === 'POST' && req.body?.action === 'use-ai') {
    const nextMetadata = { ...meta, cover_source: 'ai', cover_output_id: null }
    await supabase
      .from('projects')
      .update({ metadata: nextMetadata })
      .eq('id', projectId)
      .eq('user_id', userId)
    if (existingPath) {
      try {
        const url = await createCoverSignedUrl(supabase, existingPath)
        return res.status(200).json({ url, cover_source: 'ai' })
      } catch (err) {
        console.warn('[project-cover] Failed to sign existing AI cover, regenerating:', err)
      }
    }
    // Fall through to generate a fresh AI Risograph cover if none exists yet.
  }

  const force = Boolean(req.body?.force)

  // If the user explicitly chose an uploaded photo as cover (and isn't forcing AI regeneration),
  // serve that photo first.
  if (!force && req.body?.action !== 'use-ai' && coverSource === 'output' && coverOutputId) {
    const outputUrl = await resolveOutputCoverUrl(supabase, userId, projectId, coverOutputId)
    if (outputUrl) {
      return res.status(200).json({ url: outputUrl, cover_source: 'output', cover_output_id: coverOutputId })
    }
  }

  if (req.method === 'GET') {
    if (!existingPath) {
      return res.status(200).json({ url: null })
    }
    try {
      const url = await createCoverSignedUrl(supabase, existingPath)
      return res.status(200).json({ url })
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
    }
  }

  if (existingPath && !force && req.body?.action !== 'use-ai') {
    try {
      const url = await createCoverSignedUrl(supabase, existingPath)
      return res.status(200).json({ url })
    } catch (err) {
      console.warn('[project-cover] Failed to sign existing cover, regenerating:', err)
    }
  }

  try {
    const { buffer, mimeType } = await generateRisographCover(project.title, project.description)
    const storagePath = `${userId}/covers/${projectId}.png`

    const { error: uploadError } = await supabase.storage
      .from(VOICE_BUCKET)
      .upload(storagePath, buffer, {
        contentType: mimeType,
        upsert: true,
        // Rewritten in place, but every rewrite is read through a new signed URL.
        cacheControl: '604800',
      })

    if (uploadError) {
      throw new Error(uploadError.message)
    }

    const nextMetadata = {
      ...meta,
      cover_path: storagePath,
      cover_source: 'ai',
      cover_output_id: null,
    }

    const { error: updateError } = await supabase
      .from('projects')
      .update({ metadata: nextMetadata })
      .eq('id', projectId)
      .eq('user_id', userId)

    if (updateError) {
      throw new Error(updateError.message)
    }

    const url = await createCoverSignedUrl(supabase, storagePath)
    return res.status(200).json({ url, cover_source: 'ai' })
  } catch (err) {
    console.error('[project-cover] Generation failed:', err)
    return res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
  }
}

interface ListRow {
  id: string
  title: string
  description: string | null
  type: string | null
  settings: Record<string, unknown> | null
}

export async function handleListCover(
  req: VercelRequest,
  res: VercelResponse,
  supabase: SupabaseClient,
  userId: string,
) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'GET or POST required' })
  }

  const listId = req.method === 'GET' ? req.query.list_id : req.body?.list_id
  if (typeof listId !== 'string' || !listId) {
    return res.status(400).json({ error: 'list_id required' })
  }

  const { data: list, error: fetchError } = await supabase
    .from('lists')
    .select('id, title, description, type, settings')
    .eq('id', listId)
    .eq('user_id', userId)
    .single<ListRow>()

  if (fetchError || !list) {
    return res.status(404).json({ error: 'List not found' })
  }

  const existingPath = typeof list.settings?.cover_path === 'string' && list.settings.cover_path
    ? list.settings.cover_path
    : null

  if (req.method === 'GET') {
    if (!existingPath) {
      return res.status(200).json({ url: null })
    }
    try {
      const url = await createCoverSignedUrl(supabase, existingPath)
      return res.status(200).json({ url })
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
    }
  }

  const force = Boolean(req.body?.force)

  if (existingPath && !force) {
    try {
      const url = await createCoverSignedUrl(supabase, existingPath)
      return res.status(200).json({ url })
    } catch (err) {
      console.warn('[list-cover] Failed to sign existing cover, regenerating:', err)
    }
  }

  try {
    const context = [list.type ? `${list.type} collection` : null, list.description?.trim() || null]
      .filter(Boolean)
      .join(' — ')
    const { buffer, mimeType } = await generateRisographCover(list.title, context || null)
    const storagePath = `${userId}/list-covers/${listId}.png`

    const { error: uploadError } = await supabase.storage
      .from(VOICE_BUCKET)
      .upload(storagePath, buffer, {
        contentType: mimeType,
        upsert: true,
        // Rewritten in place, but every rewrite is read through a new signed URL.
        cacheControl: '604800',
      })

    if (uploadError) {
      throw new Error(uploadError.message)
    }

    const nextSettings = {
      ...(list.settings && typeof list.settings === 'object' ? list.settings : {}),
      cover_path: storagePath,
    }

    const { error: updateError } = await supabase
      .from('lists')
      .update({ settings: nextSettings })
      .eq('id', listId)
      .eq('user_id', userId)

    if (updateError) {
      throw new Error(updateError.message)
    }

    const url = await createCoverSignedUrl(supabase, storagePath)
    return res.status(200).json({ url })
  } catch (err) {
    console.error('[list-cover] Generation failed:', err)
    return res.status(500).json({ error: err instanceof Error ? err.message : String(err) })
  }
}
