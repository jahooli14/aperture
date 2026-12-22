import { readVocab, transcribePrompt } from './_lib/transcribe-prompt.js'
import { narrowResults, FLOOR as SEARCH_FLOOR } from './_lib/search-narrow.js'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { waitUntil } from '@vercel/functions'
import { userSaid } from './_lib/corpus-provenance.js'
import { getSupabaseClient } from './_lib/supabase.js'
import { getUserId } from './_lib/auth.js'
import { GoogleGenerativeAI, SchemaType } from '@google/generative-ai'
import formidable, { type File as FormidableFile } from 'formidable'
import fs from 'fs'
import { generateEmbedding, cosineSimilarity } from './_lib/gemini-embeddings.js'
import { processMemory } from './_lib/process-memory.js'
import { generateText } from './_lib/gemini-chat.js'
import { tidyThought } from './_lib/tidy-thought.js'
import { getCachedInsights } from './_lib/project-genesis.js'
import { MODELS } from './_lib/models.js'
import { thinkingFragment } from './_lib/gemini-thinking.js'
import { CaptureMemoryBody, CaptureTitleResponse, validate, tryValidate } from './_lib/schemas.js'
import { PLAIN_ENGLISH_RULES } from './_lib/plain-english.js'
import { withErrorLog } from './_lib/error-log.js'
import { handleVoiceAudio, VOICE_AUDIO_ACTIONS } from './_lib/voice-audio.js'

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!)

// ─── Types merged from insight.ts ────────────────────────────
export interface InsightResult {
  insight: string
  suggested_action?: {
    type: 'create_todo' | 'open_project'
    text: string
    id?: string
  }
}

// Disable default body parser for multipart/form-data (transcription endpoint)
export const config = {
  api: {
    bodyParser: false,
  },
}

interface SearchResult {
  type: 'memory' | 'project' | 'article'
  id: string
  title: string
  body?: string
  description?: string
  url?: string
  score: number
  created_at: string
  entities?: any
  tags?: string[]
}

interface Memory {
  id: string
  audiopen_id: string
  title: string
  body: string
  orig_transcript: string | null
  tags: string[]
  audiopen_created_at: string
  processed: boolean
  processed_at: string | null
  created_at: string
  embedding?: number[]
  emotional_tone?: string
  themes?: string[]
  review_count?: number
  last_reviewed_at?: string
  entities?: any
  shouldReview?: boolean
  priority?: number
}

interface MemoryPrompt {
  id: string
  prompt_text: string
  prompt_description?: string
  text?: string // Legacy fallback
  is_required: boolean
  priority_order: number
  status?: string
  response?: any
}

interface UserPromptStatus {
  id: string
  user_id: string
  prompt_id: string
  status: string
  response_id: string | null
  completed_at: string | null
  created_at: string
}

/**
 * Unified Memories API
 * GET /api/memories - List all memories
 * GET /api/memories?q=xxx - Universal search across memories, projects, and articles
 * GET /api/memories?resurfacing=true - Get memories to resurface (spaced repetition)
 * GET /api/memories?prompts=true - Get memory prompts with status
 * GET /api/memories?bridges=true&id=xxx - Get bridges for memory
 * POST /api/memories - Mark memory as reviewed (requires id in body)
 * POST /api/memories?capture=true - Voice capture with transcript parsing (requires transcript in body)
 * POST /api/memories?action=transcribe - Transcribe audio file (merged from transcribe.ts)
 * POST /api/memories?action=process - Background memory processing (merged from process.ts)
 */
async function parseJsonBody(req: VercelRequest): Promise<boolean> {
  if (req.body || !req.headers['content-type']?.includes('application/json')) return true
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const raw = Buffer.concat(chunks).toString().trim()
  if (!raw) { req.body = {}; return true }
  try {
    req.body = JSON.parse(raw)
    return true
  } catch {
    return false
  }
}

async function route(req: VercelRequest, res: VercelResponse) {
  const supabase = getSupabaseClient()

  try {
    const { resurfacing, bridges, prompts, id, capture, submit_response, auto_credit, q, action, seeds } = req.query

    // POST: Media analysis (audio transcription or image description)
    // Allow without auth — transcription is stateless
    if (req.method === 'POST' && (action === 'transcribe' || action === 'analyze-media')) {
      return await handleMediaAnalysis(req, res)
    }

    // POST: Background processing (merged from process.ts)
    // Allow without auth — triggered by server-side processing
    if (req.method === 'POST' && action === 'process') {
      if (!(await parseJsonBody(req))) return res.status(400).json({ error: 'Invalid JSON body' })
      return await handleProcess(req, res)
    }

    // POST: Backfill tidy-thought across all of the user's voice-captured
    // memories. One-shot — runs the same filler-strip the capture path does.
    if (req.method === 'POST' && action === 'backfill-tidy') {
      return await handleBackfillTidy(req, res)
    }

    // POST: Rescan tags across all of the user's memories. One Gemini
    // call that takes the user's full corpus + their existing tag
    // vocabulary, then assigns up to 5 tags per memory. Custom tags the
    // user added stay; the AI's draw becomes part of the vocabulary for
    // the next rescan.
    if (req.method === 'POST' && action === 'rescan-tags') {
      return await handleRescanTags(req, res)
    }

    // GET: Tag vocabulary — distinct tags across the user's memories
    // with counts. Powers the autocomplete in the per-memory tag editor.
    if (req.method === 'GET' && action === 'tag-vocab') {
      return await handleTagVocab(req, res)
    }

    // POST: Update tags on a single memory.
    if (req.method === 'POST' && action === 'update-tags') {
      if (!(await parseJsonBody(req))) return res.status(400).json({ error: 'Invalid JSON body' })
      return await handleUpdateTags(req, res)
    }

    // POST: Update themes on a single memory. AI fills these in
    // automatically during processing; this is the manual override
    // surface used from the thought detail modal.
    if (req.method === 'POST' && action === 'update-themes') {
      if (!(await parseJsonBody(req))) return res.status(400).json({ error: 'Invalid JSON body' })
      return await handleUpdateThemes(req, res)
    }

    // GET: Theme vocabulary across the user's corpus (for the
    // ThemeEditor autocomplete).
    if (req.method === 'GET' && action === 'theme-vocab') {
      return await handleThemeVocab(req, res)
    }

    // ── Auth required for all remaining endpoints ──
    const userId = await getUserId(req)
    if (!userId) {
      return res.status(401).json({ error: 'Sign in to access your data' })
    }

    // Kept voice audio and "a year ago today" (voice-audio.ts).
    if (typeof action === 'string' && VOICE_AUDIO_ACTIONS.has(action)) {
      return await handleVoiceAudio(req, res, supabase, userId, action)
    }

    // POST: Submit foundational thought response
    if (req.method === 'POST' && submit_response === 'true') {
      if (!(await parseJsonBody(req))) return res.status(400).json({ error: 'Invalid JSON body' })
      return await handleSubmitResponse(req, res, supabase, userId)
    }

    // POST: Auto-credit foundational prompts from onboarding analysis
    if (req.method === 'POST' && auto_credit === 'true') {
      if (!(await parseJsonBody(req))) return res.status(400).json({ error: 'Invalid JSON body' })
      return await handleAutoCredit(req, res, supabase, userId)
    }

    // POST: Voice capture (supports both capture=true and action=capture)
    if (req.method === 'POST' && (capture === 'true' || action === 'capture')) {
      if (!(await parseJsonBody(req))) return res.status(400).json({ error: 'Invalid JSON body' })
      return await handleCapture(req, res, supabase, userId)
    }

    // POST: Mark memory as reviewed
    if (req.method === 'POST') {
      if (!(await parseJsonBody(req))) return res.status(400).json({ error: 'Invalid JSON body' })
      const memoryId = req.body?.id || id
      return await handleReview(memoryId as string, res, supabase, userId)
    }

    // PATCH: Update memory (content/metadata)
    if (req.method === 'PATCH') {
      if (!(await parseJsonBody(req))) return res.status(400).json({ error: 'Invalid JSON body' })

      const memoryId = req.body?.id || id
      return await handleUpdate(memoryId as string, req, res, supabase, userId)
    }

    // GET: Similar memory search (by memory ID)
    if (req.method === 'GET' && req.query.similar) {
      return await handleSimilarSearch(req.query.similar as string, supabase, userId, res)
    }

    // GET: Search (merged from search.ts)
    if (req.method === 'GET' && q) {
      const context = req.query.context as string | undefined
      const semantic = req.query.semantic === 'true'
      // The search page asks for results and the answer to a question
      // separately, so results never wait on the answer's model call.
      const withAnswer = req.query.no_answer !== 'true'
      return await handleSearch(q as string, supabase, userId, res, context, semantic, withAnswer)
    }

    // GET: Memory prompts
    if (req.method === 'GET' && prompts === 'true') {
      return await handlePrompts(req, res, supabase, userId)
    }

    // GET: Voice seeds — contextual thinking prompts before capture
    if (req.method === 'GET' && seeds === 'true') {
      return await handleSeeds(req, res, supabase, userId)
    }

    // GET: Bridges for memory
    if (req.method === 'GET' && bridges === 'true') {
      return await handleBridges(id as string | undefined, res, supabase, userId)
    }

    // GET: Resurfacing queue
    if (req.method === 'GET' && resurfacing === 'true') {
      const parsedLimit = Number(req.query.limit)
      const limitNum = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 100) : 5
      return await handleResurfacing(res, supabase, userId, limitNum)
    }

    // GET: Insight (merged from insight.ts)
    if (req.method === 'GET' && action === 'insight') {
      if (!userId) return res.status(401).json({ error: 'Unauthorized' })
      return await handleInsight(req, res, supabase, userId)
    }

    // GET /api/memories?action=evolution → return cached insights (genesis-detected
    // opportunities written by process-memory). No on-demand generation.
    if (action === 'evolution') {
      if (!userId) return res.status(401).json({ error: 'Unauthorized' })
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
      try {
        const cached = await getCachedInsights(userId)
        return res.status(200).json({
          insights: cached.insights,
          generated_at: cached.generated_at,
        })
      } catch (error) {
        console.error('[memories:evolution] Error:', error)
        return res.status(500).json({ error: 'Read failed', insights: [] })
      }
    }

    // GET: Single memory by ID
    if (req.method === 'GET' && id && !bridges) {
      const { data, error } = await supabase
        .from('memories')
        .select('*')
        .eq('id', id)
        .eq('user_id', userId)
        .single()

      if (error) {
        return res.status(404).json({ error: 'Memory not found' })
      }

      return res.status(200).json({ memory: data })
    }

    // GET: List all memories.
    // PostgREST max_rows (set in Supabase Project Settings → API) is a hard cap
    // that newer PostgREST versions do NOT let the Range header override. We work
    // around it by: (1) getting the true total via a COUNT HEAD request (unaffected
    // by max_rows), then (2) looping with incrementing offsets until we have all rows.
    if (req.method === 'GET') {
      // Step 1: Get the real total — COUNT is not subject to max_rows
      const { count: totalCount, error: countError } = await supabase
        .from('memories')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId)

      if (countError) {
        console.error('[memories] GET count error:', countError)
        return res.status(500).json({ error: 'Failed to count memories', details: countError.message })
      }

      console.log(`[memories] GET total in DB: ${totalCount}`)

      // Step 2: Batch-fetch until we have everything
      const allMemories: any[] = []
      const BATCH = 1000 // request 1000 per call; max_rows may cap lower — that's fine

      while (allMemories.length < (totalCount ?? 0)) {
        const from = allMemories.length
        const { data: batch, error: batchError } = await supabase
          .from('memories')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .range(from, from + BATCH - 1)

        if (batchError) {
          console.error(`[memories] GET batch error at offset ${from}:`, batchError)
          return res.status(500).json({ error: 'Failed to fetch memories', details: batchError.message })
        }

        if (!batch || batch.length === 0) break // safety: stop if DB returns nothing

        allMemories.push(...batch.map(({ embedding: _embedding, ...rest }) => rest))
        console.log(`[memories] GET fetched ${allMemories.length}/${totalCount}`)

        if (allMemories.length >= 5000) {
          console.warn('[memories] GET: hit 5000-row safety cap')
          break
        }
      }

      console.log(`[memories] GET returning ${allMemories.length} memories`)
      return res.status(200).json({ memories: allMemories })
    }

    // DELETE: Delete memory
    if (req.method === 'DELETE') {
      if (!(await parseJsonBody(req))) return res.status(400).json({ error: 'Invalid JSON body' })
      const memoryId = req.body?.id || id
      return await handleDelete(memoryId as string, res, supabase, userId)
    }

    return res.status(405).json({ error: 'Method not allowed' })

  } catch (error) {
    return res.status(500).json({ error: 'Internal server error' })
  }
}

// ─── Insight handler (merged from insight.ts) ─────────────────────────────
async function handleInsight(req: VercelRequest, res: VercelResponse, supabase: ReturnType<typeof getSupabaseClient>, userId: string) {
  const { id, type } = req.query
  if (!id || !type) return res.status(400).json({ error: 'id and type required' })

  try {
    const insights: string[] = []
    let suggestedAction: InsightResult['suggested_action'] = undefined

    const { count: connectionCount } = await supabase
      .from('connections')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .or(`source_id.eq.${id},target_id.eq.${id}`)

    if (connectionCount && connectionCount > 0) {
      insights.push(`Connected to ${connectionCount} other item${connectionCount !== 1 ? 's' : ''}`)
    }

    if (type === 'thought') {
      const { data: linkedTodos } = await supabase
        .from('todos')
        .select('text, done')
        .eq('source_memory_id', id as string)
        .eq('user_id', userId)
        .is('deleted_at', null)
        .limit(3)

      if (linkedTodos && linkedTodos.length > 0) {
        const active = linkedTodos.filter(t => !t.done)
        if (active.length > 0) {
          insights.push(`Has ${active.length} linked todo${active.length !== 1 ? 's' : ''}: "${active[0].text}"`)
        } else {
          insights.push(`All ${linkedTodos.length} linked todo${linkedTodos.length !== 1 ? 's' : ''} completed`)
        }
      } else {
        suggestedAction = { type: 'create_todo', text: 'Create a todo from this thought' }
      }

      const { data: memory } = await supabase
        .from('memories')
        .select('themes, created_at')
        .eq('id', id as string)
        .eq('user_id', userId)
        .single()

      if (memory?.themes && memory.themes.length > 0) {
        const primaryTheme = memory.themes[0]
        const { count: themeCount } = await supabase
          .from('memories')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', userId)
          .contains('themes', [primaryTheme])

        if (themeCount && themeCount > 2) {
          insights.push(`"${primaryTheme}" appears in ${themeCount} of your thoughts`)
        }
      }

      const { data: relatedProjects } = await supabase
        .from('connections')
        .select('target_id, target_type, source_id, source_type')
        .eq('user_id', userId)
        .or(`source_id.eq.${id},target_id.eq.${id}`)
        .in('source_type', ['project'])
        .limit(1)

      const { data: reverseProjects } = await supabase
        .from('connections')
        .select('target_id, source_id, target_type, source_type')
        .eq('user_id', userId)
        .or(`source_id.eq.${id},target_id.eq.${id}`)
        .in('target_type', ['project'])
        .limit(1)

      const projectConn = relatedProjects?.[0] || reverseProjects?.[0]
      if (projectConn) {
        const projectId = projectConn.source_type === 'project' ? projectConn.source_id : projectConn.target_id
        const { data: project } = await supabase
          .from('projects')
          .select('title')
          .eq('id', projectId)
          .eq('user_id', userId)
          .single()

        if (project) {
          insights.push(`Related to project "${project.title}"`)
          if (!suggestedAction) {
            suggestedAction = { type: 'open_project', text: `Open ${project.title}`, id: projectId }
          }
        }
      }
    }

    const insight = insights.length > 0
      ? insights.join(' · ')
      : 'No connections yet — this thought is still finding its place'

    if (insights.length === 0 && !suggestedAction) {
      suggestedAction = { type: 'create_todo', text: 'Turn this into an action' }
    }

    return res.status(200).json({ insight, suggested_action: suggestedAction })
  } catch (error) {
    console.error('[insight] Error:', error)
    return res.status(500).json({ error: 'Failed to generate insight' })
  }
}

async function handleCapture(req: VercelRequest, res: VercelResponse, supabase: any, userId: string) {
  const startTime = Date.now()

  let validatedBody
  try {
    validatedBody = validate(CaptureMemoryBody, req.body, 'capture')
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'invalid body' })
  }
  const { transcript, body, title: providedTitle, source_reference, tags, memory_type, image_urls, checklist_items } = validatedBody

  // Accept both 'transcript' (voice) and 'body' (manual text) field names
  const text = transcript || body

  if (!text && !checklist_items) {
    return res.status(400).json({ error: 'transcript, body, or checklist_items field required' })
  }

  // Checklist-only note: no body/transcript needed, skip AI processing
  if (!text && checklist_items) {
    try {
      const now = new Date().toISOString()
      const uniqueId = `checklist_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
      const noteTitle = providedTitle || 'Checklist'
      const newMemory: any = {
        audiopen_id: uniqueId,
        title: noteTitle,
        body: '',
        orig_transcript: null,
        tags: tags && Array.isArray(tags) ? tags : [],
        audiopen_created_at: now,
        memory_type: memory_type || 'quick-note',
        image_urls: null,
        checklist_items,
        entities: null,
        themes: null,
        emotional_tone: null,
        source_reference: source_reference || null,
        embedding: null,
        processed: true,
        processed_at: now,
        error: null,
      }
      if (userId) newMemory.user_id = userId

      const { data: memory, error: insertError } = await supabase
        .from('memories')
        .insert(newMemory)
        .select()
        .single()

      if (insertError) throw insertError
      return res.status(200).json({ success: true, memory })
    } catch (error) {
      console.error('[handleCapture] Checklist insert error:', error)
      return res.status(500).json({ error: 'Failed to create checklist note' })
    }
  }

  // The two branches above covered checklist-only + missing-input cases, so
  // `text` is a non-empty string from here on. Narrow for TS.
  if (!text) {
    return res.status(400).json({ error: 'transcript or body required' })
  }

  console.log('[handleCapture] Starting capture processing', { hasProvidedTitle: !!providedTitle })

  // Detect input type: voice sends transcript field, manual text sends body field
  const isVoice = !!transcript
  const isManualEntry = !isVoice

  let parsedTitle = ''
  let parsedBullets: string[] = [text]

  // Helper function to check if title is too similar to original text (verbatim)
  // Only rejects titles that are a literal substring of the transcript's opening words
  const isVerbatimTitle = (title: string, originalText: string): boolean => {
    const normalizeText = (str: string) => str.toLowerCase().replace(/[^\w\s]/g, '').trim()
    const normalizedTitle = normalizeText(title)
    const normalizedOriginal = normalizeText(originalText)

    // Check if title literally appears in sequence at the start of the transcript
    // e.g. title "I was just thinking about" inside "i was just thinking about snakes..."
    const firstWords = normalizedOriginal.split(/\s+/).slice(0, 20).join(' ')
    const titleAsString = normalizedTitle.split(/\s+/).join(' ')

    if (firstWords.includes(titleAsString) && titleAsString.split(/\s+/).length >= 2) {
      return true
    }

    return false
  }

  // Fallback title when Gemini fails entirely - avoids first words
  const createFallbackTitle = (text: string): string => {
    const words = text.split(/\s+/).filter(w => w.length > 0)
    if (words.length <= 6) return text.trim()

    // Try the last sentence - voice notes often end with the key point
    const sentences = text.split(/[.!?]/).map(s => s.trim()).filter(s => s.length > 10)
    if (sentences.length > 1) {
      const lastSentence = sentences[sentences.length - 1]
      const lastWords = lastSentence.split(/\s+/)
      if (lastWords.length >= 3 && lastWords.length <= 10) {
        return lastSentence
      }
    }

    // Take words from the middle third of the text (avoids first-word problem)
    const midStart = Math.floor(words.length * 0.3)
    const midEnd = Math.min(midStart + 7, words.length)
    return words.slice(midStart, midEnd).join(' ')
  }

  // Run AI title + bullet generation for both voice and manual text entries
  try {
      console.log('[handleCapture] Starting Gemini title generation...')

      // Validate API key
      if (!process.env.GEMINI_API_KEY) {
        throw new Error('GEMINI_API_KEY not configured')
      }

      // Configure Gemini with Structured Outputs (JSON Schema)
      const model = genAI.getGenerativeModel({
        model: MODELS.DEFAULT_CHAT, // Auto-updates to latest Flash version
        generationConfig: {
          temperature: 0.7, // Reduced for more consistent results
          maxOutputTokens: 500,
          responseMimeType: 'application/json',
          ...thinkingFragment('minimal'),
          responseSchema: {
            type: SchemaType.OBJECT,
            properties: {
              title: { type: SchemaType.STRING, description: "A concise, descriptive summary title (4-8 words max)" },
              bullets: {
                type: SchemaType.ARRAY,
                items: { type: SchemaType.STRING },
                description: "2-4 bullet points capturing key ideas in first person"
              }
            },
            required: ["title", "bullets"]
          }
        }
      })

      const prompt = `You are an expert at creating concise, descriptive titles from voice transcriptions. Your task is to SUMMARIZE the content, NOT copy it verbatim.

🚨 CRITICAL RULE: The title MUST be a creative SUMMARY that captures the ESSENCE. NEVER use the exact words from the beginning of the transcript.

Voice transcription to summarize:
"${text}"

📋 INSTRUCTIONS:
1. Read the ENTIRE transcription to understand the main point
2. Identify the core concept, question, or insight
3. Create a NEW descriptive title using DIFFERENT words
4. Keep it brief (4-8 words maximum)
5. Make it informative and specific

✅ GOOD EXAMPLES (creative summaries):
- Input: "I was just thinking about how when you look at a snake it's really hard to tell where the body ends and the tail begins, like is there even a clear boundary"
  Output: "Snake body-tail boundary question"

- Input: "So I've been trying to understand React hooks and I think the key thing is that they let you use state in functional components which is really cool"
  Output: "React hooks enable functional component state"

- Input: "Need to remember to call mom tomorrow about the family reunion next month"
  Output: "Call mom about family reunion"

- Input: "That presentation on the new marketing strategy was really insightful, especially the part about customer segmentation"
  Output: "Marketing strategy customer segmentation insights"

- Input: "Been wondering if we should refactor the authentication system to use JWT tokens instead of sessions"
  Output: "Authentication refactor JWT vs sessions"

❌ WRONG (verbatim copying - DO NOT DO THIS):
- "I was just thinking about how when you look at a snake"
- "So I've been trying to understand React hooks"
- "Need to remember to call mom tomorrow"
- "That presentation on the new marketing strategy"

🎯 YOUR TASK:
Create a JSON response with:
1. "title": A creative 4-8 word summary (NOT the first words of the input!)
2. "bullets": 2-4 key points in first-person voice

Remember: BE CREATIVE. SUMMARIZE. DO NOT COPY THE BEGINNING OF THE TEXT.`

      console.log('[handleCapture] Calling Gemini for title summarization...')

      const result = await model.generateContent(prompt)
      const response = result.response
      const jsonText = response.text()

      console.log('[handleCapture] Gemini raw response:', jsonText)

      try {
        const jsonMatch = jsonText.match(/\{[\s\S]*\}/)
        const raw = jsonMatch ? JSON.parse(jsonMatch[0]) : JSON.parse(jsonText)
        const parsed = tryValidate(CaptureTitleResponse, raw, 'handleCapture:gemini-title')

        if (parsed) {
          if (isVerbatimTitle(parsed.title, text)) {
            console.warn('[handleCapture] ⚠️ Gemini returned verbatim title, rejecting:', parsed.title)
            parsedTitle = (isManualEntry && providedTitle) ? providedTitle : createFallbackTitle(text)
          } else {
            parsedTitle = (isManualEntry && providedTitle) ? providedTitle : parsed.title
            parsedBullets = parsed.bullets
            console.log('[handleCapture] ✅ Successfully generated summary title:', parsedTitle)
          }
        } else {
          parsedTitle = (isManualEntry && providedTitle) ? providedTitle : createFallbackTitle(text)
        }
      } catch (parseError) {
        console.error('[handleCapture] Failed to parse Gemini JSON response:', parseError)
        console.error('[handleCapture] Raw response was:', jsonText)
        parsedTitle = (isManualEntry && providedTitle) ? providedTitle : createFallbackTitle(text)
      }

    } catch (geminiError) {
      console.error('[handleCapture] Gemini API error:', geminiError)
      console.error('[handleCapture] Error details:', geminiError instanceof Error ? geminiError.message : String(geminiError))
      parsedTitle = (isManualEntry && providedTitle) ? providedTitle : createFallbackTitle(text)
    }

  // Final safety check: ensure we have a title
  if (!parsedTitle || parsedTitle.trim() === '') {
    console.warn('[handleCapture] No title generated, using fallback')
    parsedTitle = (isManualEntry && providedTitle) ? providedTitle : createFallbackTitle(text)
  }

  console.log('[handleCapture] Final title:', parsedTitle)

  // Always create memory with raw transcript
  try {
    const now = new Date().toISOString()
    // Voice → strip filler words ("um", "uh") at capture time so the saved
    //   thought reads cleanly. orig_transcript still gets the raw text.
    // Text → original body preserved exactly as typed (no filler stripping).
    const memoryBody = isManualEntry ? text : tidyThought(text)

    // Generate unique ID with timestamp + random component to prevent collisions on retry
    const uniqueId = isManualEntry
      ? `manual_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
      : `voice_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`

    // Use provided tags, otherwise empty array (AI will generate contextual tags during processing)
    const memoryTags = tags && Array.isArray(tags) && tags.length > 0
      ? tags
      : []

    const newMemory = {
      audiopen_id: uniqueId,
      title: parsedTitle,
      body: memoryBody,
      orig_transcript: isManualEntry ? null : text,
      tags: memoryTags,
      audiopen_created_at: now,
      memory_type: memory_type || null,
      image_urls: image_urls || null,
      checklist_items: checklist_items || null,
      entities: null,
      themes: null,
      emotional_tone: null,
      source_reference: source_reference || null,
      embedding: null,
      processed: false, // Will be fully processed in background
      processed_at: null,
      error: null,
      user_id: undefined as string | undefined
    }

    // Add user_id if available to ensure RLS visibility
    if (userId) {
      newMemory.user_id = userId
    }

    const { data: memory, error: insertError } = await supabase
      .from('memories')
      .insert(newMemory)
      .select()
      .single()

    if (insertError) {
      console.error('[handleCapture] Database insert error:', insertError)
      throw insertError
    }

    console.log(`[handleCapture] Memory created in ${Date.now() - startTime}ms, returning immediately`)

    // Return the memory immediately so the client can display it without waiting
    // AI processing (tags, summary, linking, embeddings) runs in the background
    // and is picked up by the cron job if it doesn't complete here
    const { embedding: _embedding, ...safeMemory } = memory
    res.status(201).json({
      success: true,
      memory: safeMemory,
      message: 'Voice note saved!'
    })

    // Keep the Vercel function alive after sending the response until
    // background processing finishes (with cron as a fallback).
    waitUntil(
      processMemory(memory.id)
        .then(() => console.log(`[handleCapture] ✅ Background processing complete for ${memory.id}`))
        .catch(err => console.error(`[handleCapture] Background processing failed for ${memory.id}:`, err))
    )
    // Something comes back without a tap: the note's true thing is found
    // now and waits on it (note-thread.ts). Answers to the app never pull.
    const refType = (memory.source_reference as { type?: string } | null)?.type
    if (userId && refType !== 'spark' && refType !== 'episode') {
      waitUntil(import('./_lib/note-thread.js').then(m => m.autoPullNote(supabase, userId, memory.id)))
    }
    return

  } catch (error) {
    console.error('[handleCapture] Error:', error)
    return res.status(500).json({
      error: 'Failed to capture thought',
      details: error instanceof Error ? error.message : 'Unknown error'
    })
  }
}

/**
 * Mark memory as reviewed
 */
async function handleReview(memoryId: string, res: VercelResponse, supabase: any, userId: string) {
  if (!memoryId) {
    return res.status(400).json({ error: 'Memory ID required' })
  }

  try {
    // First, get current review count
    const { data: existing } = await supabase
      .from('memories')
      .select('review_count')
      .eq('id', memoryId)
      .eq('user_id', userId)
      .single()

    // Update review metadata
    const { data: memory, error } = await supabase
      .from('memories')
      .update({
        last_reviewed_at: new Date().toISOString(),
        review_count: (existing?.review_count || 0) + 1
      })
      .eq('id', memoryId)
      .eq('user_id', userId)
      .select()
      .single()

    if (error) {
      return res.status(500).json({ error: 'Failed to mark as reviewed' })
    }

    return res.status(200).json({
      success: true,
      memory
    })
  } catch (error) {
    return res.status(500).json({ error: 'Internal server error' })
  }
}

/**
 * Delete memory and its related data
 */
async function handleDelete(memoryId: string, res: VercelResponse, supabase: any, userId: string) {
  if (!memoryId) {
    return res.status(400).json({ error: 'Memory ID required' })
  }

  try {
    console.log('[memories] Deleting memory:', memoryId)

    // Ownership check first — the memory row itself is the only one of these
    // tables with a user_id column, so confirm it belongs to this user before
    // touching anything.
    const { data: owned, error: ownedError } = await supabase
      .from('memories')
      .select('id')
      .eq('id', memoryId)
      .eq('user_id', userId)
      .single()

    if (ownedError || !owned) {
      return res.status(404).json({ error: 'Memory not found' })
    }

    // 1. Delete bridges
    const { error: bridgeError } = await supabase
      .from('bridges')
      .delete()
      .or(`memory_a.eq.${memoryId},memory_b.eq.${memoryId}`)

    if (bridgeError) console.warn('[memories] Bridge delete warning:', bridgeError)

    // 2. Clear references in user_prompt_status
    const { error: promptError } = await supabase
      .from('user_prompt_status')
      .update({ response_id: null, status: 'pending' })
      .eq('response_id', memoryId)

    if (promptError) console.warn('[memories] Prompt status update warning:', promptError)

    // 3. Delete memory
    const { error, count } = await supabase
      .from('memories')
      .delete({ count: 'exact' })
      .eq('id', memoryId)
      .eq('user_id', userId)

    if (error) throw error

    return res.status(200).json({
      success: true,
      message: 'Memory deleted successfully',
      deleted_count: count
    })
  } catch (error) {
    console.error('[memories] Delete failed:', error)
    return res.status(500).json({
      error: 'Failed to delete memory',
      details: error instanceof Error ? error.message : 'Unknown error'
    })
  }
}

/**
 * Get bridges for memory
 */
async function handleBridges(memoryId: string | undefined, res: VercelResponse, supabase: any, userId: string) {
  try {
    if (memoryId) {
      // Confirm the requested memory belongs to this user before revealing its bridges
      const { data: owned } = await supabase
        .from('memories')
        .select('id')
        .eq('id', memoryId)
        .eq('user_id', userId)
        .single()

      if (!owned) {
        return res.status(404).json({ error: 'Memory not found' })
      }

      // Get bridges for specific memory
      const { data: bridges, error } = await supabase
        .from('bridges')
        .select(`
          *,
          memory_a:memories!bridges_memory_a_fkey(id, title, body, created_at, user_id),
          memory_b:memories!bridges_memory_b_fkey(id, title, body, created_at, user_id)
        `)
        .or(`memory_a.eq.${memoryId},memory_b.eq.${memoryId}`)
        .order('strength', { ascending: false })

      if (error) {
        return res.status(500).json({ error: 'Failed to fetch bridges' })
      }

      const ownedBridges = (bridges || []).filter(
        (b: any) => b.memory_a?.user_id === userId && b.memory_b?.user_id === userId
      )

      return res.status(200).json({ bridges: ownedBridges })
    }

    // Get all bridges, then keep only ones connecting two of this user's own memories
    const { data: bridges, error } = await supabase
      .from('bridges')
      .select(`
        *,
        memory_a:memories!bridges_memory_a_fkey(id, title, created_at, user_id),
        memory_b:memories!bridges_memory_b_fkey(id, title, created_at, user_id)
      `)
      .order('strength', { ascending: false })
      .limit(100)

    if (error) {
      return res.status(500).json({ error: 'Failed to fetch bridges' })
    }

    const ownedBridges = (bridges || []).filter(
      (b: any) => b.memory_a?.user_id === userId && b.memory_b?.user_id === userId
    )

    return res.status(200).json({ bridges: ownedBridges })
  } catch (error) {
    return res.status(500).json({ error: 'Internal server error' })
  }
}

/**
 * Resurfacing algorithm: Spaced repetition
 */
async function handleResurfacing(res: VercelResponse, supabase: any, userId: string, limit = 5) {
  try {
    // Get all memories with metadata
    const { data: memories, error } = await supabase
      .from('memories')
      .select(`
        *,
        entities:entities(count)
      `)
      .eq('user_id', userId)
      .eq('processed', true)
      .order('created_at', { ascending: false })

    if (error) throw error

    // Calculate which memories should be resurfaced
    const now = new Date()
    // "Thought of the day" shows something the user said and asks nothing of
    // them. An answer they gave the app yesterday is not that -- it would be
    // the app quoting its own conversation back, and these rows are the
    // newest in the table so they rank first.
    const resurfacingCandidates = userSaid(memories as Memory[])
      .map((memory: Memory) => {
        const createdAt = new Date(memory.created_at)
        const lastReviewed = memory.last_reviewed_at
          ? new Date(memory.last_reviewed_at)
          : createdAt

        const msSinceReview = now.getTime() - lastReviewed.getTime()
        const daysSinceReview = Math.floor(msSinceReview / (1000 * 60 * 60 * 24))

        // Spaced repetition intervals (days; first resurfacing is overnight, >= 8h)
        const intervals = [1, 3, 7, 14, 30, 60, 90]
        const reviewCount = memory.review_count || 0
        const targetInterval = intervals[Math.min(reviewCount, intervals.length - 1)]

        // Should resurface after 8h overnight for never-reviewed thoughts, else targetInterval days
        const shouldReview = reviewCount === 0
          ? msSinceReview >= 8 * 60 * 60 * 1000
          : daysSinceReview >= targetInterval

        // Priority score: entity count + recency factor
        const entityCount = memory.entities?.[0]?.count || 0
        const recencyFactor = Math.max(0, 1 - (daysSinceReview / 365))
        const priority = entityCount * 0.5 + recencyFactor * 0.5

        return {
          ...memory,
          shouldReview,
          daysSinceReview,
          targetInterval,
          priority
        }
      })
      .filter((m: Memory) => m.shouldReview)
      .sort((a: Memory, b: Memory) => (b.priority || 0) - (a.priority || 0))
      .slice(0, limit)

    return res.status(200).json({
      memories: resurfacingCandidates,
      count: resurfacingCandidates.length
    })

  } catch (error) {
    return res.status(500).json({ error: 'Failed to fetch resurfacing memories' })
  }
}

/**
 * Auto-credit foundational prompts from onboarding analysis.
 * Maps AI-extracted themes, capabilities, and entities to required prompts,
 * marks them all as completed, and generates 2-3 follow-up suggestions.
 */
async function handleAutoCredit(req: VercelRequest, res: VercelResponse, supabase: any, userId: string) {
  try {
    const { analysis, transcripts } = req.body as {
      analysis: {
        themes?: string[]
        capabilities?: string[]
        patterns?: string[]
        entities?: { people?: string[]; places?: string[]; topics?: string[]; skills?: string[] }
        first_insight?: string
      }
      transcripts: string[]
    }

    if (!analysis || !transcripts || transcripts.length === 0) {
      return res.status(400).json({ error: 'analysis and transcripts required' })
    }

    // Fetch all required prompts
    const { data: requiredPrompts, error: promptsError } = await supabase
      .from('memory_prompts')
      .select('*')
      .eq('is_required', true)
      .order('priority_order', { ascending: true })

    if (promptsError || !requiredPrompts?.length) {
      return res.status(500).json({ error: 'Failed to fetch required prompts' })
    }

    // Check which are already completed
    const { data: existingStatuses } = await supabase
      .from('user_prompt_status')
      .select('prompt_id, status')
      .eq('user_id', userId)

    const completedIds = new Set(
      (existingStatuses || [])
        .filter((s: any) => s.status === 'completed')
        .map((s: any) => s.prompt_id)
    )

    // Map analysis data to prompt responses
    const { themes = [], capabilities = [], patterns = [], entities = {} } = analysis
    const { people = [], places = [], topics = [], skills = [] } = entities
    const allTranscript = transcripts.join(' ')

    // Build bullets for each required prompt from the analysis
    const promptBullets: Record<string, string[]> = {}

    for (const prompt of requiredPrompts) {
      const key = prompt.prompt_text.toLowerCase()

      if (key.includes('life overview')) {
        promptBullets[prompt.id] = [
          ...(patterns.length > 0 ? [patterns[0]] : []),
          ...(themes.length > 0 ? [`Key themes: ${themes.slice(0, 3).join(', ')}`] : []),
          analysis.first_insight || `Drawn to ${topics.slice(0, 2).join(' and ') || 'varied interests'}`,
        ].filter(Boolean).slice(0, 5)
      } else if (key.includes('current situation')) {
        promptBullets[prompt.id] = [
          `Currently exploring: ${topics.slice(0, 3).join(', ') || themes[0] || 'new ideas'}`,
          ...(capabilities.length > 0 ? [`Active skills: ${capabilities.slice(0, 2).join(', ')}`] : []),
          `Interests span ${themes.slice(0, 3).join(', ') || 'multiple areas'}`,
        ].filter(Boolean).slice(0, 5)
      } else if (key.includes('values') || key.includes('strengths')) {
        promptBullets[prompt.id] = [
          ...capabilities.slice(0, 3).map(c => `Strength: ${c}`),
          ...(patterns.length > 1 ? [patterns[1]] : []),
        ].filter(Boolean).slice(0, 5)
      } else if (key.includes('partner') || key.includes('close relationship')) {
        promptBullets[prompt.id] = people.length > 0
          ? people.slice(0, 3).map(p => `Mentioned: ${p}`)
          : ['Captured from voice onboarding — details to be enriched']
      } else if (key.includes('family')) {
        promptBullets[prompt.id] = people.length > 1
          ? people.slice(0, 3).map(p => `Family member: ${p}`)
          : ['Captured from voice onboarding — details to be enriched']
      } else if (key.includes('friends')) {
        promptBullets[prompt.id] = people.length > 2
          ? people.slice(1, 4).map(p => `Close friend: ${p}`)
          : ['Captured from voice onboarding — details to be enriched']
      } else if (key.includes('career')) {
        promptBullets[prompt.id] = [
          ...skills.slice(0, 2).map(s => `Skill: ${s}`),
          ...(capabilities.length > 0 ? [`Capability: ${capabilities[0]}`] : []),
        ].filter(Boolean).slice(0, 5)
      } else if (key.includes('current work')) {
        promptBullets[prompt.id] = [
          ...(topics.length > 0 ? [`Working on: ${topics.slice(0, 2).join(', ')}`] : []),
          ...(skills.length > 0 ? [`Using: ${skills.slice(0, 2).join(', ')}`] : []),
          ...(capabilities.length > 1 ? [`Strength: ${capabilities[1]}`] : []),
        ].filter(Boolean).slice(0, 5)
      } else if (key.includes('hobbies') || key.includes('passions')) {
        promptBullets[prompt.id] = [
          ...topics.slice(0, 3).map(t => `Interest: ${t}`),
          ...(themes.length > 2 ? [`Theme: ${themes[2]}`] : []),
        ].filter(Boolean).slice(0, 5)
      } else if (key.includes('goals') || key.includes('aspirations')) {
        promptBullets[prompt.id] = [
          ...(themes.length > 0 ? [`Driven by: ${themes[0]}`] : []),
          ...(patterns.length > 0 ? [patterns[0]] : []),
          ...(capabilities.length > 0 ? [`Leveraging: ${capabilities.slice(0, 2).join(', ')}`] : []),
        ].filter(Boolean).slice(0, 5)
      }
    }

    // Insert responses and mark as completed for prompts not already done
    let credited = 0
    for (const prompt of requiredPrompts) {
      if (completedIds.has(prompt.id)) continue

      const bullets = promptBullets[prompt.id]
      if (!bullets || bullets.length === 0) continue

      // Ensure minimum 3 bullets
      while (bullets.length < 3) {
        bullets.push('Captured from voice onboarding')
      }

      // Create memory response
      const { data: response, error: responseError } = await supabase
        .from('memory_responses')
        .insert([{
          user_id: userId,
          prompt_id: prompt.id,
          bullets,
          is_template: false,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }])
        .select()
        .single()

      if (responseError) {
        console.error(`[autoCredit] Failed to insert response for ${prompt.prompt_text}:`, responseError)
        continue
      }

      // Mark as completed
      await supabase
        .from('user_prompt_status')
        .upsert({
          user_id: userId,
          prompt_id: prompt.id,
          status: 'completed',
          response_id: response.id,
          completed_at: new Date().toISOString(),
          created_at: new Date().toISOString()
        }, { onConflict: 'user_id,prompt_id' })

      credited++
    }

    // Generate 2-3 follow-up suggestions based on onboarding content
    try {
      const prompt = `Based on this person's onboarding, suggest 2-3 follow-up questions that would deepen the app's understanding of them. These should feel natural and curious, not like a form.

Their themes: ${themes.join(', ')}
Their capabilities: ${capabilities.join(', ')}
Their patterns: ${patterns.join(', ')}
Topics mentioned: ${topics.join(', ')}
People mentioned: ${people.join(', ')}

Generate questions that:
1. Dig into something specific they mentioned
2. Explore an emotional or personal angle
3. Connect two different things they talked about

Return JSON: {"suggestions":[{"promptText":"...","description":"..."}]}
Return 2-3 suggestions. Keep them conversational and specific.`

      const text = await generateText(prompt, {
        maxTokens: 800,
        temperature: 0.7,
        responseFormat: 'json'
      })

      if (text) {
        const parsed = JSON.parse(text)
        for (const suggestion of (parsed.suggestions || []).slice(0, 3)) {
          const { data: newPrompt } = await supabase
            .from('memory_prompts')
            .insert({
              prompt_text: suggestion.promptText,
              prompt_description: suggestion.description || '',
              category: 'ai_suggested',
              is_required: false
            })
            .select()
            .single()

          if (newPrompt) {
            await supabase
              .from('user_prompt_status')
              .insert({
                user_id: userId,
                prompt_id: newPrompt.id,
                status: 'suggested',
                suggested_at: new Date().toISOString()
              })
          }
        }
      }
    } catch (e) {
      console.warn('[autoCredit] Follow-up suggestion generation failed, continuing:', e)
    }

    return res.status(200).json({ success: true, credited })
  } catch (error) {
    console.error('[autoCredit] Error:', error)
    return res.status(500).json({ error: 'Failed to auto-credit prompts' })
  }
}

/**
 * Handle memory prompts request (consolidated from memory-prompts.ts)
 */
async function handlePrompts(req: VercelRequest, res: VercelResponse, supabase: any, userId: string) {
  try {
    // Fetch all prompts
    const { data: prompts, error: promptsError } = await supabase
      .from('memory_prompts')
      .select('*')
      .order('priority_order', { ascending: true })

    if (promptsError) {
      return res.status(500).json({ error: 'Failed to fetch prompts' })
    }

    // If no user, return prompts with pending status
    if (!userId) {
      const required = prompts.filter((p: MemoryPrompt) => p.is_required)
      const optional = prompts.filter((p: MemoryPrompt) => !p.is_required)

      return res.status(200).json({
        required: required.map((p: MemoryPrompt) => ({ ...p, status: 'pending' })),
        suggested: [],
        optional: optional.map((p: MemoryPrompt) => ({ ...p, status: 'pending' })),
        progress: {
          completed_required: 0,
          total_required: required.length,
          completed_total: 0,
          total_prompts: prompts.length,
          completion_percentage: 0,
          has_unlocked_projects: false
        }
      })
    }

    // Fetch user's prompt statuses
    const { data: userStatuses, error: statusError } = await supabase
      .from('user_prompt_status')
      .select(`
        *,
        response:memory_responses(*)
      `)
      .eq('user_id', userId)

    if (statusError) {
      console.error('[handlePrompts] Failed to fetch user prompt status:', statusError)
    }

    // Create status map
    const statusMap = new Map(
      (userStatuses || []).map((s: UserPromptStatus) => [s.prompt_id, s])
    )

    // Enrich prompts with status
    const enrichedPrompts = prompts.map((prompt: MemoryPrompt) => {
      const userStatus = statusMap.get(prompt.id) as any
      return {
        ...prompt,
        status: userStatus?.status || 'pending',
        response: userStatus?.response || undefined
      }
    })

    // Categorize prompts
    const required = enrichedPrompts.filter((p: MemoryPrompt) => p.is_required)
    const optional = enrichedPrompts.filter((p: MemoryPrompt) => !p.is_required && p.status !== 'suggested')
    const suggested = enrichedPrompts.filter((p: MemoryPrompt) => p.status === 'suggested')

    // Calculate progress
    const completedRequired = required.filter((p: MemoryPrompt) => p.status === 'completed').length
    const completedTotal = enrichedPrompts.filter((p: MemoryPrompt) => p.status === 'completed').length
    const totalRequired = required.length
    const completionPercentage = totalRequired > 0
      ? Math.round((completedRequired / totalRequired) * 100)
      : 0

    return res.status(200).json({
      required,
      suggested,
      optional,
      progress: {
        completed_required: completedRequired,
        total_required: totalRequired,
        completed_total: completedTotal,
        total_prompts: prompts.length,
        completion_percentage: completionPercentage,
        has_unlocked_projects: completedRequired >= totalRequired
      }
    })

  } catch (error) {
    return res.status(500).json({ error: 'Internal server error' })
  }
}

async function handleSubmitResponse(req: VercelRequest, res: VercelResponse, supabase: any, userId: string) {
  try {
    const { prompt_id, custom_title, bullets } = req.body

    if (!bullets || !Array.isArray(bullets) || bullets.length === 0) {
      return res.status(400).json({ error: 'Bullets array required' })
    }

    // Create memory response
    const { data: response, error: responseError } = await supabase
      .from('memory_responses')
      .insert([{
        user_id: userId,
        prompt_id: prompt_id || null,
        custom_title: custom_title || null,
        bullets,
        is_template: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }])
      .select()
      .single()

    if (responseError) throw responseError

    // Update user prompt status to completed
    if (prompt_id) {
      const { error: statusError } = await supabase
        .from('user_prompt_status')
        .upsert({
          user_id: userId,
          prompt_id,
          status: 'completed',
          response_id: response.id,
          completed_at: new Date().toISOString(),
          created_at: new Date().toISOString()
        }, {
          onConflict: 'user_id,prompt_id'
        })

      if (statusError) {
        console.error('[handleSubmitResponse] Failed to update user prompt status:', statusError)
      }
    }

    // Calculate updated progress
    const { data: prompts } = await supabase
      .from('memory_prompts')
      .select('id, is_required')

    const { data: statuses } = await supabase
      .from('user_prompt_status')
      .select('*')
      .eq('user_id', userId)

    const required = prompts?.filter((p: MemoryPrompt) => p.is_required) || []
    const completedRequired = statuses?.filter((s: UserPromptStatus) =>
      s.status === 'completed' &&
      required.some((p: MemoryPrompt) => p.id === s.prompt_id)
    ).length || 0

    return res.status(200).json({
      success: true,
      response,
      progress: {
        completed_required: completedRequired,
        total_required: required.length,
        completed_total: statuses?.filter((s: UserPromptStatus) => s.status === 'completed').length || 0,
        total_prompts: prompts?.length || 0,
        completion_percentage: required.length > 0
          ? Math.round((completedRequired / required.length) * 100)
          : 0,
        has_unlocked_projects: completedRequired >= required.length
      }
    })

  } catch (error) {
    return res.status(500).json({ error: 'Failed to submit response' })
  }
}

/**
 * Handle "find similar" search - given a memory ID, find semantically similar items
 */
async function handleSimilarSearch(memoryId: string, supabase: any, userId: string, res: VercelResponse) {
  try {
    // Fetch the source memory's embedding
    const { data: source, error: sourceError } = await supabase
      .from('memories')
      .select('id, title, embedding')
      .eq('id', memoryId)
      .eq('user_id', userId)
      .single()

    if (sourceError || !source) {
      return res.status(404).json({ error: 'Memory not found' })
    }

    if (!source.embedding) {
      return res.status(200).json({
        source_title: source.title,
        results: [],
        message: 'This memory has no embedding yet. It may still be processing.'
      })
    }

    const embeddingStr = `[${(Array.isArray(source.embedding) ? source.embedding : JSON.parse(source.embedding)).join(',')}]`

    // Vector search using RPC functions
    const [memoriesRpc, projectsRpc, articlesRpc] = await Promise.all([
      supabase.rpc('match_memories', {
        query_embedding: embeddingStr,
        filter_user_id: userId || null,
        match_threshold: 0.4,
        match_count: 20
      }),
      supabase.rpc('match_projects', {
        query_embedding: embeddingStr,
        filter_user_id: userId || null,
        match_threshold: 0.4,
        match_count: 10
      }),
      supabase.rpc('match_reading', {
        query_embedding: embeddingStr,
        filter_user_id: userId || null,
        match_threshold: 0.4,
        match_count: 10
      })
    ])

    const results: SearchResult[] = [
      ...(memoriesRpc.data || [])
        .filter((m: any) => m.id !== source.id)
        .map((m: any) => ({
          type: 'memory' as const,
          id: m.id,
          title: m.title,
          body: m.body,
          score: m.similarity * 100,
          created_at: m.created_at || '',
        })),
      ...(projectsRpc.data || []).map((p: any) => ({
        type: 'project' as const,
        id: p.id,
        title: p.title,
        description: p.description,
        score: p.similarity * 100,
        created_at: p.created_at || '',
      })),
      ...(articlesRpc.data || []).map((a: any) => ({
        type: 'article' as const,
        id: a.id,
        title: a.title || 'Untitled',
        body: a.excerpt,
        url: a.url,
        score: a.similarity * 100,
        created_at: a.created_at || '',
      }))
    ].sort((a, b) => b.score - a.score)

    return res.status(200).json({
      source_title: source.title,
      results,
      total: results.length,
      breakdown: {
        memories: (memoriesRpc.data || []).filter((m: any) => m.id !== source.id).length,
        projects: (projectsRpc.data || []).length,
        articles: (articlesRpc.data || []).length
      }
    })

  } catch (error) {
    console.error('[handleSimilarSearch] Error:', error)
    return res.status(500).json({ error: 'Internal server error' })
  }
}

/**
 * Universal search handler (merged from search.ts)
 * Searches across memories, projects, and articles
 */
// Query embeddings, kept per warm instance: typing "petrol", then "petrol
// st", then back again asks for the same vector more than once.
const queryEmbeddings = new Map<string, number[]>()
async function queryEmbedding(text: string): Promise<number[]> {
  const key = text.toLowerCase().trim()
  const hit = queryEmbeddings.get(key)
  if (hit) return hit
  // One attempt: a slow retry costs more than falling back to text search.
  const v = await generateEmbedding(text, 1)
  if (queryEmbeddings.size >= 200) queryEmbeddings.delete(queryEmbeddings.keys().next().value as string)
  queryEmbeddings.set(key, v)
  return v
}

async function handleSearch(query: string, supabase: any, userId: string, res: VercelResponse, context?: string, semantic?: boolean, withAnswer = true) {
  try {
    if (!query || typeof query !== 'string') {
      return res.status(400).json({ error: 'Query parameter "q" is required' })
    }

    const searchTerm = query.toLowerCase().trim()

    if (searchTerm.length < 2) {
      return res.status(400).json({ error: 'Query must be at least 2 characters' })
    }

    // Generate embedding if context is provided OR semantic mode is enabled
    let embedding: number[] | undefined
    if (context) {
      try {
        embedding = await generateEmbedding(context)
      } catch (e) {
        console.error('[handleSearch] Failed to generate embedding from context:', e)
      }
    } else if (semantic) {
      try {
        // A search box is a query, not a document (gemini-embeddings.ts).
        embedding = await queryEmbedding(query)
      } catch (e) {
        console.error('[handleSearch] Failed to generate embedding for semantic search:', e)
      }
    }

    // If semantic mode with embedding, use vector search via RPC functions
    if (semantic && embedding) {
      const embeddingStr = `[${embedding.join(',')}]`

      // The words they typed, looked up alongside the meaning search
      // (search-narrow.ts decides what shows).
      const wordSearch = Promise.all([
        searchMemories(searchTerm, supabase, userId),
        searchProjects(searchTerm, supabase, userId),
        searchArticles(searchTerm, supabase, userId),
      ])
      const [memoriesRpc, projectsRpc, articlesRpc] = await Promise.all([
        supabase.rpc('match_memories', {
          query_embedding: embeddingStr,
          filter_user_id: userId || null,
          match_threshold: SEARCH_FLOOR,
          match_count: 20
        }),
        supabase.rpc('match_projects', {
          query_embedding: embeddingStr,
          filter_user_id: userId || null,
          match_threshold: SEARCH_FLOOR,
          match_count: 20
        }),
        supabase.rpc('match_reading', {
          query_embedding: embeddingStr,
          filter_user_id: userId || null,
          match_threshold: SEARCH_FLOOR,
          match_count: 20
        })
      ])

      // The RPC calls can fail (e.g. a query-embedding dimension mismatch
      // against the vector(768) columns) without throwing — Supabase just
      // returns { data: null, error }. Log it so a broken vector search is
      // visible instead of quietly looking like "no matches".
      if (memoriesRpc.error) console.error('[handleSearch] match_memories RPC error:', memoriesRpc.error)
      if (projectsRpc.error) console.error('[handleSearch] match_projects RPC error:', projectsRpc.error)
      if (articlesRpc.error) console.error('[handleSearch] match_reading RPC error:', articlesRpc.error)

      const memoriesResults: SearchResult[] = (memoriesRpc.data || []).map((m: any) => ({
        type: 'memory',
        id: m.id,
        title: m.title,
        body: m.body,
        score: m.similarity * 100,
        created_at: m.created_at || '',
      }))

      const projectsResults: SearchResult[] = (projectsRpc.data || []).map((p: any) => ({
        type: 'project',
        id: p.id,
        title: p.title,
        description: p.description,
        score: p.similarity * 100,
        created_at: p.created_at || '',
      }))

      const articlesResults: SearchResult[] = (articlesRpc.data || []).map((a: any) => ({
        type: 'article',
        id: a.id,
        title: a.title || 'Untitled',
        body: a.excerpt,
        url: a.url,
        score: a.similarity * 100,
        created_at: a.created_at || '',
      }))

      const [wordMemories, wordProjects, wordArticles] = await wordSearch
      const allResults = narrowResults(
        [...wordMemories, ...wordProjects, ...wordArticles],
        [...memoriesResults, ...projectsResults, ...articlesResults],
      )
      const count = (t: string) => allResults.filter(r => r.type === t).length

      // Only trust the vector-only result set when it actually found
      // something. An RPC error, or a corpus where nothing has an
      // embedding yet, would otherwise report "0 results" for a query that
      // plainly matches a title/body — fall through to the text search
      // below instead of returning that dead end.
      const rpcFailed = Boolean(memoriesRpc.error || projectsRpc.error || articlesRpc.error)
      if (allResults.length > 0 || !rpcFailed) {
        const answer = withAnswer ? await maybeAnswerQuestion(searchTerm, allResults, supabase, userId) : null
        return res.status(200).json({
          query: searchTerm,
          semantic: true,
          answer,
          total: allResults.length,
          results: allResults,
          breakdown: {
            memories: count('memory'),
            projects: count('project'),
            articles: count('article'),
            suggestions: 0
          }
        })
      }
    }

    // Fallback: text-based search (with optional embedding boost)
    const [memoriesResults, projectsResults, articlesResults] = await Promise.all([
      searchMemories(searchTerm, supabase, userId, embedding),
      searchProjects(searchTerm, supabase, userId, embedding),
      searchArticles(searchTerm, supabase, userId, embedding)
    ])

    // Combine and sort results by score
    const allResults: SearchResult[] = [
      ...memoriesResults,
      ...projectsResults,
      ...articlesResults
    ].sort((a, b) => b.score - a.score)

    const answer = withAnswer ? await maybeAnswerQuestion(searchTerm, allResults, supabase, userId) : null
    return res.status(200).json({
      query: searchTerm,
      semantic: false,
      answer,
      total: allResults.length,
      results: allResults,
      breakdown: {
        memories: memoriesResults.length,
        projects: projectsResults.length,
        articles: articlesResults.length,
        suggestions: 0
      }
    })

  } catch (error) {
    console.error('[handleSearch] Error:', error)
    return res.status(500).json({ error: 'Internal server error' })
  }
}

function isQuestionQuery(q: string): boolean {
  const trimmed = q.trim()
  return trimmed.endsWith('?') || /^(why|what|how|when|where|who|which|do i|did i|have i|am i|should i)\b/i.test(trimmed)
}

async function maybeAnswerQuestion(
  query: string,
  results: SearchResult[],
  supabase: any,
  userId: string
): Promise<string | null> {
  if (!isQuestionQuery(query)) return null
  try {
    const snippets = results.slice(0, 8).map((r, i) => {
      const text = (r.body || r.description || '').replace(/\s+/g, ' ').trim().slice(0, 220)
      return `${i + 1}. [${r.type}] ${r.title}${text ? `: ${text}` : ''}`
    })

    // Also include put-down / paused Taste items if the question is about reading/books/stopping
    if (/\b(stop|stopped|quit|abandoned|put down|pause|paused|read|reading|book|books|film|films|watch|watching)\b/i.test(query)) {
      const { data: items } = await supabase
        .from('list_items')
        .select('content, status, metadata')
        .eq('user_id', userId)
        .in('status', ['abandoned', 'pending', 'active', 'completed'])
        .order('created_at', { ascending: false })
        .limit(20)
      for (const li of (items ?? []) as any[]) {
        const reason = li.metadata?.stopped_reason || li.metadata?.stopped_note
        const likelihood = li.metadata?.return_likelihood
        if (reason || likelihood || li.status === 'abandoned') {
          snippets.push(`- [taste:${li.status}] ${li.content}${likelihood ? ` (return: ${likelihood})` : ''}${reason ? ` — ${reason}` : ''}`)
        }
      }
    }

    if (snippets.length === 0) return null

    const prompt = `Answer this person's question using ONLY the snippets from their own notes, projects, and taste list below.

Question: "${query}"

Snippets:
${snippets.join('\n')}

Rules:
- Reply in 2 to 3 short, plain-English sentences.
- Be specific (cite real titles/notes from the snippets).
- If the snippets don't actually answer the question, reply with exactly: NONE
${PLAIN_ENGLISH_RULES}`

    const reply = (await generateText(prompt, {
      model: MODELS.DEFAULT_CHAT,
      maxTokens: 256,
      timeoutMs: 8_000,
    })).trim()
    if (!reply || reply === 'NONE' || reply.startsWith('NONE')) return null
    return reply
  } catch {
    return null
  }
}

/**
 * Search memories using text search on title and body
 */
async function searchMemories(query: string, supabase: any, userId: string, embedding?: number[]): Promise<SearchResult[]> {
  try {
    const { data, error } = await supabase
      .from('memories')
      .select(embedding ? '*' : 'id, title, body, created_at, entities, tags')
      .eq('user_id', userId)
      .or(`title.ilike.%${query}%,body.ilike.%${query}%`)
      .limit(20)

    if (error) {
      console.error('[searchMemories] Database error:', error)
      return []
    }

    return (data || []).map((memory: Memory) => {
      let score = calculateTextScore(query, memory.title, memory.body)

      // Boost score if vector similarity matches
      if (embedding && memory.embedding) {
        const similarity = cosineSimilarity(embedding, memory.embedding)
        score += similarity * 100 // Add up to 100 points for perfect vector match
      }

      return {
        type: 'memory',
        id: memory.id,
        title: memory.title,
        body: memory.body,
        score,
        created_at: memory.created_at,
        entities: memory.entities,
        tags: memory.tags
      }
    })
  } catch (error) {
    console.error('[searchMemories] Unexpected error:', error)
    return []
  }
}

interface ProjectItem {
  id: string
  title: string
  description: string
  created_at: string
  tags: string[]
  embedding?: number[]
}

/**
 * Search projects using text search on title and description
 */
async function searchProjects(query: string, supabase: any, userId: string, embedding?: number[]): Promise<SearchResult[]> {
  try {
    const { data, error } = await supabase
      .from('projects')
      .select(embedding ? '*' : 'id, title, description, created_at, tags')
      .eq('user_id', userId)
      .or(`title.ilike.%${query}%,description.ilike.%${query}%`)
      .limit(20)

    if (error) {
      console.error('[searchProjects] Database error:', error)
      return []
    }

    return (data || []).map((project: ProjectItem) => {
      let score = calculateTextScore(query, project.title, project.description)

      if (embedding && project.embedding) {
        const similarity = cosineSimilarity(embedding, project.embedding)
        score += similarity * 100
      }

      return {
        type: 'project',
        id: project.id,
        title: project.title,
        description: project.description,
        score,
        created_at: project.created_at,
        tags: project.tags
      }
    })
  } catch (error) {
    console.error('[searchProjects] Unexpected error:', error)
    return []
  }
}

interface ArticleItem {
  id: string
  title: string
  excerpt: string
  url: string
  created_at: string
  tags: string[]
  embedding?: number[]
}

/**
 * Search articles using text search on title, excerpt, and content
 */
async function searchArticles(query: string, supabase: any, userId: string, embedding?: number[]): Promise<SearchResult[]> {
  try {
    const { data, error } = await supabase
      .from('reading_queue')
      .select(embedding ? '*' : 'id, title, excerpt, url, created_at, tags')
      .eq('user_id', userId)
      // Also the body: an article you remember a phrase from is unfindable
      // if only the title and the excerpt are searched.
      .or(`title.ilike.%${query}%,excerpt.ilike.%${query}%,content.ilike.%${query}%`)
      .limit(20)

    if (error) {
      console.error('[searchArticles] Database error:', error)
      return []
    }

    return (data || []).map((article: ArticleItem) => {
      let score = calculateTextScore(query, article.title, article.excerpt)

      if (embedding && article.embedding) {
        const similarity = cosineSimilarity(embedding, article.embedding)
        score += similarity * 100
      }

      return {
        type: 'article',
        id: article.id,
        title: article.title || 'Untitled',
        body: article.excerpt,
        url: article.url,
        score,
        created_at: article.created_at,
        tags: article.tags
      }
    })
  } catch (error) {
    console.error('[searchArticles] Unexpected error:', error)
    return []
  }
}

/**
 * Calculate relevance score based on text matching
 * Higher score = better match
 */
function calculateTextScore(query: string, ...fields: (string | null | undefined)[]): number {
  let score = 0
  const queryLower = query.toLowerCase()

  for (const field of fields) {
    if (!field) continue

    const fieldLower = field.toLowerCase()

    // Exact match in title = highest score
    if (fields[0] && fieldLower === queryLower) {
      score += 100
    }

    // Query appears at start = high score
    if (fieldLower.startsWith(queryLower)) {
      score += 50
    }

    // Query appears as whole word = medium score
    const words = fieldLower.split(/\s+/)
    if (words.includes(queryLower)) {
      score += 30
    }

    // Query appears anywhere = base score
    if (fieldLower.includes(queryLower)) {
      score += 10
    }

    // Count occurrences (escape regex metacharacters in queryLower)
    const escaped = queryLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const occurrences = (fieldLower.match(new RegExp(escaped, 'g')) || []).length
    score += occurrences * 5
  }

  return score
}

/**
 * Handle background processing (merged from process.ts)
 * Processes a memory with AI extraction (entities, themes, embeddings)
 */
async function handleProcess(req: VercelRequest, res: VercelResponse) {
  const userId = await getUserId(req)
  if (!userId) return res.status(401).json({ error: 'Sign in' })

  const { memory_id } = req.body

  if (!memory_id) {
    return res.status(400).json({ error: 'memory_id required' })
  }

  // Processing rewrites the note's title and body, so it must be theirs.
  const { data: owned } = await getSupabaseClient()
    .from('memories')
    .select('id')
    .eq('id', memory_id)
    .eq('user_id', userId)
    .maybeSingle()
  if (!owned) return res.status(404).json({ error: 'Memory not found' })

  try {
    await processMemory(memory_id)

    return res.status(200).json({
      success: true,
      message: 'Memory processed successfully'
    })
  } catch (error) {
    console.error('[handleProcess] Processing failed:', { memory_id, error })
    return res.status(500).json({
      error: 'Processing failed',
      details: error instanceof Error ? error.message : 'Unknown error'
    })
  }
}

/**
 * Update memory content and metadata
 */
async function handleUpdate(memoryId: string, req: VercelRequest, res: VercelResponse, supabase: any, userId: string) {
  if (!memoryId) {
    return res.status(400).json({ error: 'Memory ID required' })
  }

  const { title, body, tags, memory_type, image_urls, is_pinned, checklist_items, source_reference } = req.body || {}

  try {
    // Linking an existing memory to a project is a lightweight metadata update
    if (source_reference !== undefined && title === undefined && body === undefined && checklist_items === undefined && is_pinned === undefined) {
      const { data: memory, error } = await supabase
        .from('memories')
        .update({ source_reference })
        .eq('id', memoryId)
        .eq('user_id', userId)
        .select()
        .maybeSingle()

      if (error) {
        console.error('[handleUpdate] source_reference update error:', error)
        return res.status(500).json({ error: 'Failed to link memory to project', details: error.message })
      }
      if (!memory) return res.status(404).json({ error: 'Memory not found' })

      return res.status(200).json({ success: true, memory })
    }
    // Pin/unpin is a lightweight metadata update — no reprocessing needed
    if (is_pinned !== undefined && title === undefined && body === undefined && checklist_items === undefined) {
      const { data: memory, error } = await supabase
        .from('memories')
        .update({ is_pinned })
        .eq('id', memoryId)
        .eq('user_id', userId)
        .select()
        .maybeSingle()

      if (error) {
        console.error('[handleUpdate] Pin update error:', error)
        return res.status(500).json({ error: 'Failed to update pin state', details: error.message })
      }
      if (!memory) return res.status(404).json({ error: 'Memory not found' })

      return res.status(200).json({ success: true, memory })
    }

    // Checklist-only update — no reprocessing needed
    if (checklist_items !== undefined && title === undefined && body === undefined) {
      const { data: memory, error } = await supabase
        .from('memories')
        .update({ checklist_items })
        .eq('id', memoryId)
        .eq('user_id', userId)
        .select()
        .maybeSingle()

      if (error) {
        console.error('[handleUpdate] Checklist update error:', error)
        return res.status(500).json({ error: 'Failed to update checklist', details: error.message })
      }
      if (!memory) return res.status(404).json({ error: 'Memory not found' })

      return res.status(200).json({ success: true, memory })
    }

    const updateData: any = {
      processed: false, // Trigger reprocessing
      processed_at: null
    }

    if (title !== undefined) updateData.title = title
    if (body !== undefined) {
      updateData.body = body
      // Keep orig_transcript in sync for voice-captured notes so neither
      // background reprocessing nor stuck-memory retries can revert a manual
      // edit back to the stale raw transcript (while keeping isSpoken() true).
      const { data: existing } = await supabase
        .from('memories')
        .select('orig_transcript')
        .eq('id', memoryId)
        .eq('user_id', userId)
        .maybeSingle()
      if (existing?.orig_transcript !== null && existing?.orig_transcript !== undefined) {
        updateData.orig_transcript = body
      }
    }
    if (tags !== undefined) updateData.tags = tags
    if (memory_type !== undefined) updateData.memory_type = memory_type
    if (image_urls !== undefined) updateData.image_urls = image_urls
    if (is_pinned !== undefined) updateData.is_pinned = is_pinned
    if (checklist_items !== undefined) updateData.checklist_items = checklist_items
    if (source_reference !== undefined) updateData.source_reference = source_reference

    const { data: memory, error } = await supabase
      .from('memories')
      .update(updateData)
      .eq('id', memoryId)
      .eq('user_id', userId)
      .select()
      .maybeSingle()

    if (error) {
      console.error('[handleUpdate] Database error:', error)
      return res.status(500).json({ error: 'Failed to update memory', details: error.message })
    }
    if (!memory) return res.status(404).json({ error: 'Memory not found' })

    // Trigger background processing to regenerate embeddings/entities
    // without overwriting the user's edited body or title.
    try {
      waitUntil(
        processMemory(memoryId, {
          preserveBody: body !== undefined,
          preserveTitle: title !== undefined,
        }).catch(err =>
          console.error('[handleUpdate] Background processing failed:', err)
        )
      )
    } catch (e) {
      console.error('[handleUpdate] Failed to trigger processing:', e)
    }

    const { embedding: _embedding, ...safeMemory } = memory
    return res.status(200).json({
      success: true,
      memory: safeMemory
    })
  } catch (error) {
    console.error('[handleUpdate] Error:', error)
    return res.status(500).json({ error: 'Internal server error' })
  }
}

async function handleMediaAnalysis(req: VercelRequest, res: VercelResponse) {
  // Every call is a paid Gemini request.
  const userId = await getUserId(req)
  if (!userId) return res.status(401).json({ error: 'Sign in' })

  try {
    // Parse multipart form data
    const form = formidable({
      maxFileSize: 25 * 1024 * 1024, // 25MB max
    })

    const { files, fields } = await new Promise<{ files: formidable.Files; fields: formidable.Fields }>((resolve, reject) => {
      form.parse(req as any, (err, fields, files) => {
        if (err) reject(err)
        else resolve({ files, fields })
      })
    })

    // Check for various file keys (audio, image, file)
    const uploadedFile = files.audio || files.image || files.file
    const rawFile = Array.isArray(uploadedFile) ? uploadedFile[0] : uploadedFile

    if (!rawFile) {
      return res.status(400).json({ error: 'No file provided (expected audio, image, or file)' })
    }

    const file = rawFile as FormidableFile
    const mimeType = file.mimetype || 'application/octet-stream'
    const isImage = mimeType.startsWith('image/')
    // Assume audio for raw blobs if uncertain, unless it's clearly an image
    const isAudio = !isImage

    console.log('[media-analysis] File received:', {
      originalFilename: file.originalFilename,
      mimetype: mimeType,
      size: file.size,
      type: isImage ? 'IMAGE' : 'AUDIO'
    })

    // Read file as base64
    const fileData = fs.readFileSync(file.filepath)
    const base64Data = fileData.toString('base64')

    // Use Gemini 3 Flash
    // Transcription is mechanical: no hidden thinking, and a low temperature
    // so it writes what was said instead of improving it.
    const model = genAI.getGenerativeModel({
      model: MODELS.DEFAULT_CHAT,
      generationConfig: { temperature: 0, ...thinkingFragment('low') },
    })

    let prompt = ''
    if (isImage) {
      prompt = 'Describe this image in detail for a personal knowledge base. Capture text, key objects, diagram structures, and the overall context. If it is a whiteboard sketch, explain the concepts drawn. Return plain text.'
    } else {
      // Their own project names, so a title isn't misheard (transcribe-prompt.ts).
      prompt = transcribePrompt(readVocab(fields.vocab))
    }

    console.log('[media-analysis] Sending to Gemini...')

    const result = await model.generateContent([
      {
        inlineData: {
          mimeType: mimeType,
          data: base64Data
        }
      },
      prompt
    ])

    const response = await result.response
    const text = response.text().trim()

    console.log('[media-analysis] Gemini response length:', text.length)

    // Clean up temp file
    fs.unlinkSync(file.filepath)

    if (!text) {
      throw new Error('Empty response from Gemini')
    }

    return res.status(200).json({
      success: true,
      text: text,
      type: isImage ? 'image_description' : 'transcription'
    })

  } catch (error) {
    console.error('[handleMediaAnalysis] Error:', error)
    return res.status(500).json({
      error: 'Media analysis failed',
      details: error instanceof Error ? error.message : 'Unknown error'
    })
  }
}

/**
 * Voice Seeds — generate 3 contextual thinking prompts before capture.
 * Solves the blank-page problem by surfacing what the knowledge graph already
 * knows is worth thinking about. Fails silently; seeds are an enhancement only.
 *
 * GET /api/memories?seeds=true
 */
async function handleSeeds(
  req: VercelRequest,
  res: VercelResponse,
  supabase: any,
  userId: string
) {
  try {
    const [memoriesResult, articlesResult, projectsResult] = await Promise.all([
      supabase
        .from('memories')
        .select('title, themes, emotional_tone, created_at')
        .eq('user_id', userId)
        .eq('processed', true)
        .order('created_at', { ascending: false })
        .limit(6),
      supabase
        .from('reading_queue')
        .select('title, created_at')
        .eq('user_id', userId)
        .in('status', ['read', 'reading'])
        .order('created_at', { ascending: false })
        .limit(4),
      supabase
        .from('projects')
        .select('title, description, last_active')
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('last_active', { ascending: true })
        .limit(5),
    ])

    const memories = memoriesResult.data || []
    const articles = articlesResult.data || []
    const projects = projectsResult.data || []

    if (memories.length < 2 && articles.length < 2) {
      return res.json({ seeds: [] })
    }

    const now = Date.now()
    const context = [
      memories.length > 0 &&
        `RECENT THOUGHTS:\n${memories
          .slice(0, 5)
          .map(
            (m: any) =>
              `- "${m.title}"${m.emotional_tone ? ` [${m.emotional_tone}]` : ''}${
                m.themes?.length ? ` — ${m.themes.slice(0, 2).join(', ')}` : ''
              }`
          )
          .join('\n')}`,
      articles.length > 0 &&
        `RECENTLY READ:\n${articles
          .slice(0, 3)
          .map((a: any) => `- "${a.title}"`)
          .join('\n')}`,
      projects.length > 0 &&
        `ACTIVE PROJECTS (least-touched first):\n${projects
          .map((p: any) => {
            const daysAgo = Math.floor(
              (now - new Date(p.last_active || now).getTime()) / 86_400_000
            )
            const staleness = daysAgo > 7 ? ` [${daysAgo}d untouched]` : ''
            return `- "${p.title}"${staleness}: ${(p.description || '').slice(0, 70)}`
          })
          .join('\n')}`,
    ]
      .filter(Boolean)
      .join('\n\n')

    const prompt = `You are a thinking partner generating short, sharp prompts to make someone think. They use this app to capture thoughts and work on projects.

THEIR RECENT ACTIVITY:
${context}

Generate exactly 3 short, sharp thinking prompts. These should feel like the app noticed something the user hasn't said yet.

RULES:
- Each must reference SPECIFIC titles, themes, or project names from the data above — no generic prompts
- Phrased as questions or provocations (not instructions)
- Max 12 words each — shorter is better
- seed type "bridge": connects two items in their recent activity
- seed type "pressure": presses on something they keep circling
- seed type "neglect": about a project or topic they haven't touched lately

Return ONLY this JSON, no markdown:
{"seeds":[{"id":"s1","text":"...","type":"bridge"},{"id":"s2","text":"...","type":"pressure"},{"id":"s3","text":"...","type":"neglect"}]}`

    const raw = await generateText(prompt, {
      maxTokens: 250,
      temperature: 0.9,
      responseFormat: 'json',
    })

    const parsed = JSON.parse(raw)
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=60')
    return res.json(parsed)
  } catch (err) {
    console.error('[handleSeeds] Error:', err)
    return res.json({ seeds: [] })
  }
}

// ── Backfill tidy-thought across the user's voice-captured memories ──
//
// Walks every memory that originated from a voice capture (orig_transcript
// is non-null), runs tidyThought on the body, and writes the result back
// when it changed. Manual entries (orig_transcript IS NULL) are skipped —
// typed text was never going to have ums in the first place.
//
// This is a one-shot the user runs once after the tidy pipeline ships. The
// raw orig_transcript stays untouched so we can re-run with a different
// filler set later.
async function handleBackfillTidy(req: any, res: any) {
  const userId = await getUserId(req)
  if (!userId) return res.status(401).json({ error: 'Sign in' })
  const supabase = getSupabaseClient()

  const { data, error } = await supabase
    .from('memories')
    .select('id, body, orig_transcript')
    .eq('user_id', userId)
    .not('orig_transcript', 'is', null)
    .limit(2000)

  if (error) {
    console.error('[backfill-tidy] read failed:', error)
    return res.status(500).json({ error: error.message })
  }

  let updated = 0
  let unchanged = 0
  for (const row of (data ?? []) as Array<{ id: string; body: string | null; orig_transcript: string | null }>) {
    const original = row.body ?? ''
    const tidied = tidyThought(original)
    if (tidied && tidied !== original) {
      const { error: updErr } = await supabase
        .from('memories')
        .update({ body: tidied })
        .eq('id', row.id)
        .eq('user_id', userId)
      if (updErr) {
        console.error(`[backfill-tidy] update failed for ${row.id}:`, updErr)
        continue
      }
      updated++
    } else {
      unchanged++
    }
  }

  console.log(`[backfill-tidy] done — updated ${updated}, unchanged ${unchanged}`)
  return res.status(200).json({ updated, unchanged, total: (data ?? []).length })
}

// ── Rescan tags across the user's whole corpus ──
//
// One Flash call. We pass the full set of memory ids + truncated bodies
// + the user's existing tag vocabulary. Gemini assigns up to 5 tags per
// memory, drawn from the vocabulary by default but free to introduce a
// new tag when the body really demands it. We then merge into each
// memory.tags so:
//   - tags the AI assigned this run are present
//   - tags the user manually added survive (we union with current tags)
//   - system markers like 'onboarding' / 'live-hybrid' survive
//
// Up to 250 memories per invocation — should comfortably fit in the
// 60s budget at one batched call. Beyond that, the user can re-run.
async function handleRescanTags(req: any, res: any) {
  const userId = await getUserId(req)
  if (!userId) return res.status(401).json({ error: 'Sign in' })
  const supabase = getSupabaseClient()

  const { data, error } = await supabase
    .from('memories')
    .select('id, title, body, tags')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(250)

  if (error) {
    console.error('[rescan-tags] read failed:', error)
    return res.status(500).json({ error: error.message })
  }
  const rows = (data ?? []) as Array<{ id: string; title: string | null; body: string | null; tags: string[] | null }>
  if (rows.length === 0) return res.status(200).json({ updated: 0, total: 0 })

  // Build the user's tag vocabulary from the corpus.
  const vocab = new Set<string>()
  for (const r of rows) for (const t of (r.tags ?? [])) vocab.add(t)
  const vocabList = Array.from(vocab).filter(t => t !== 'onboarding' && t !== 'live-hybrid')

  const items = rows.map(r => ({
    id: r.id,
    title: (r.title ?? '').slice(0, 80),
    body: (r.body ?? '').replace(/\s+/g, ' ').trim().slice(0, 280),
  }))

  const prompt = `You are a tag librarian. You will see a list of voice notes from one person + their current tag vocabulary. For each note, assign 0-3 tags that genuinely apply. Zero is fine — better empty than padded.

${PLAIN_ENGLISH_RULES}

Rules:
- Tags are short THEMES the user is circling — creative direction, mood, domain. NOT proper nouns, NOT entities, NOT people, places, or brands.
- Prefer tags from the user's existing vocabulary when they fit. This keeps the system stable.
- Add a new tag ONLY when no existing tag captures the topic AND the topic recurs (≥2 notes).
- 3 tags MAX per note. Ideally 1-2. Empty array if nothing clearly fits.
- Tags are about *topic / theme / domain*, not feeling. "philosophy" yes, "thoughtful" no.
- Avoid generic words: "thought", "note", "idea", "voice", "musing", "reflection", "interesting".
- Lowercase. Single word or 2-word kebab-case.

ANTI-EXAMPLES (do NOT do this):
- "Saw Arsenal beat Spurs on BBC" → ["arsenal","spurs","bbc","football"] ❌ Entity dump.
- Correct: ["football"] only if it's already in the vocabulary below, else [].
- "Reading Flowers for Algernon" → ["flowers-for-algernon","novel"] ❌
- Correct: ["reading"] if in vocab, else [].

USER VOCABULARY (existing tags — prefer these):
${vocabList.length ? vocabList.map(v => `  - ${v}`).join('\n') : '  (none yet — you can introduce 5-10 broad tags drawn from the notes below)'}

NOTES:
${items.map(it => `  [${it.id}] ${it.title} — ${it.body}`).join('\n')}

Output strict JSON:
{ "assignments": [ { "id": "...", "tags": ["a","b","c"] } ] }
One entry per note shown. Do not omit any.`

  let raw: string
  try {
    raw = await generateText(prompt, {
      model: MODELS.FLASH_CHAT,
      maxTokens: 16000,
      temperature: 0.3,
      responseFormat: 'json',
    })
  } catch (err) {
    console.error('[rescan-tags] LLM call failed:', err)
    return res.status(500).json({ error: 'Tag rescan failed' })
  }

  let parsed: { assignments?: Array<{ id?: string; tags?: string[] }> }
  try {
    const clean = raw.trim().replace(/^```json\s*/i, '').replace(/```\s*$/, '')
    parsed = JSON.parse(clean)
  } catch {
    console.error('[rescan-tags] parse failed; raw preview:', raw.slice(0, 600))
    return res.status(500).json({ error: 'Could not parse tag results' })
  }

  let updated = 0
  for (const a of parsed.assignments ?? []) {
    if (!a.id || !Array.isArray(a.tags)) continue
    const row = rows.find(r => r.id === a.id)
    if (!row) continue

    // Merge: keep system markers + any tag the user manually added that
    // the AI missed. Cap at 8 total to avoid runaway accumulation.
    const aiTags = a.tags
      .filter(t => typeof t === 'string')
      .map(t => t.trim().toLowerCase())
      .filter(t => t.length > 0 && t.length <= 32)
      .slice(0, 3)
    const systemMarkers = (row.tags ?? []).filter(t => t === 'onboarding' || t === 'live-hybrid')
    const merged = Array.from(new Set([...systemMarkers, ...aiTags])).slice(0, 5)

    // Skip writes that wouldn't change anything.
    const before = (row.tags ?? []).slice().sort().join('|')
    const after = merged.slice().sort().join('|')
    if (before === after) continue

    const { error: upErr } = await supabase
      .from('memories')
      .update({ tags: merged })
      .eq('id', row.id)
      .eq('user_id', userId)
    if (upErr) {
      console.error(`[rescan-tags] update failed for ${row.id}:`, upErr)
      continue
    }
    updated++
  }

  console.log(`[rescan-tags] done — updated ${updated} of ${rows.length}`)
  return res.status(200).json({ updated, total: rows.length, vocabulary_size: vocabList.length })
}

// ── Tag vocabulary ──
//
// Returns the distinct tags across this user's memories, sorted by use
// count descending. Fuels the autocomplete in the per-memory tag editor:
// the user sees their existing vocabulary first, can pick from it, and
// only types when no existing tag fits.
async function handleTagVocab(req: any, res: any) {
  const userId = await getUserId(req)
  if (!userId) return res.status(401).json({ error: 'Sign in' })
  const supabase = getSupabaseClient()

  const { data, error } = await supabase
    .from('memories')
    .select('tags')
    .eq('user_id', userId)
    .range(0, 4999)

  if (error) {
    console.error('[tag-vocab] read failed:', error)
    return res.status(500).json({ error: error.message })
  }

  const counts = new Map<string, number>()
  for (const row of (data ?? []) as Array<{ tags: string[] | null }>) {
    for (const t of row.tags ?? []) {
      const norm = (t || '').trim().toLowerCase()
      if (!norm) continue
      counts.set(norm, (counts.get(norm) ?? 0) + 1)
    }
  }
  const vocab = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([tag, count]) => ({ tag, count }))

  return res.status(200).json({ vocabulary: vocab })
}

// ── Update tags on one memory ──
//
// Replaces a memory's tags with the supplied array. System markers
// ('onboarding', 'live-hybrid') are preserved automatically so the user
// can't accidentally strip them by editing the visible tag list.
async function handleUpdateTags(req: any, res: any) {
  const userId = await getUserId(req)
  if (!userId) return res.status(401).json({ error: 'Sign in' })

  const { id, tags } = (req.body ?? {}) as { id?: string; tags?: unknown }
  if (!id || typeof id !== 'string') return res.status(400).json({ error: 'id required' })
  if (!Array.isArray(tags)) return res.status(400).json({ error: 'tags must be an array' })

  const cleaned = (tags as unknown[])
    .map(t => (typeof t === 'string' ? t.trim().toLowerCase() : ''))
    .filter(t => t.length > 0 && t.length <= 32)
    // Dedupe while preserving order.
    .filter((t, i, arr) => arr.indexOf(t) === i)
    .slice(0, 12)

  const supabase = getSupabaseClient()
  const { data: existing, error: readErr } = await supabase
    .from('memories')
    .select('tags')
    .eq('id', id)
    .eq('user_id', userId)
    .single()

  if (readErr || !existing) {
    console.error('[update-tags] memory not found:', readErr)
    return res.status(404).json({ error: 'Memory not found' })
  }

  // Preserve system markers regardless of what the client sent.
  const systemMarkers = (existing.tags ?? []).filter((t: string) => t === 'onboarding' || t === 'live-hybrid')
  const merged = Array.from(new Set([...systemMarkers, ...cleaned])).slice(0, 12)

  const { error: updErr } = await supabase
    .from('memories')
    .update({ tags: merged })
    .eq('id', id)
    .eq('user_id', userId)

  if (updErr) {
    console.error('[update-tags] update failed:', updErr)
    return res.status(500).json({ error: updErr.message })
  }

  return res.status(200).json({ tags: merged })
}

// ── Theme vocabulary across the corpus ──
async function handleThemeVocab(req: any, res: any) {
  const userId = await getUserId(req)
  if (!userId) return res.status(401).json({ error: 'Sign in' })
  const supabase = getSupabaseClient()

  const { data, error } = await supabase
    .from('memories')
    .select('themes')
    .eq('user_id', userId)
    .range(0, 4999)

  if (error) {
    console.error('[theme-vocab] read failed:', error)
    return res.status(500).json({ error: error.message })
  }

  const counts = new Map<string, number>()
  for (const row of (data ?? []) as Array<{ themes: string[] | null }>) {
    for (const t of row.themes ?? []) {
      const norm = (t || '').trim().toLowerCase()
      if (!norm) continue
      counts.set(norm, (counts.get(norm) ?? 0) + 1)
    }
  }
  const vocab = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([theme, count]) => ({ theme, count }))

  return res.status(200).json({ vocabulary: vocab })
}

// ── Update themes on one memory ──
async function handleUpdateThemes(req: any, res: any) {
  const userId = await getUserId(req)
  if (!userId) return res.status(401).json({ error: 'Sign in' })

  const { id, themes } = (req.body ?? {}) as { id?: string; themes?: unknown }
  if (!id || typeof id !== 'string') return res.status(400).json({ error: 'id required' })
  if (!Array.isArray(themes)) return res.status(400).json({ error: 'themes must be an array' })

  const cleaned = (themes as unknown[])
    .map(t => (typeof t === 'string' ? t.trim().toLowerCase() : ''))
    .filter(t => t.length > 0 && t.length <= 32)
    .filter((t, i, arr) => arr.indexOf(t) === i)
    .slice(0, 6)

  const supabase = getSupabaseClient()
  const { data: existing, error: readErr } = await supabase
    .from('memories')
    .select('id')
    .eq('id', id)
    .eq('user_id', userId)
    .single()

  if (readErr || !existing) {
    console.error('[update-themes] memory not found:', readErr)
    return res.status(404).json({ error: 'Memory not found' })
  }

  const { error: updErr } = await supabase
    .from('memories')
    .update({ themes: cleaned })
    .eq('id', id)
    .eq('user_id', userId)

  if (updErr) {
    console.error('[update-themes] update failed:', updErr)
    return res.status(500).json({ error: updErr.message })
  }

  return res.status(200).json({ themes: cleaned })
}

export default withErrorLog('memories', route)
