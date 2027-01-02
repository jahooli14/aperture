/**
 * Brainstorm API
 *
 * Conversational project ideation with knowledge-lake awareness.
 * Steps:
 *   shaping        — turn what someone said about a new project into a plan
 *   project-reveal — why this project suits them (post-onboarding)
 *
 * (project-chat, extract, studio-magic and infer-catalysts are gone: the
 * Guide chat they served is folded into the project's next move.)
 *
 * POST /api/brainstorm
 */

import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createClient } from '@supabase/supabase-js'
import { getUserId } from './_lib/auth.js'
import { generateEmbedding, cosineSimilarity } from './_lib/gemini-embeddings.js'
import { generateText } from './_lib/gemini-chat.js'
import { PLAIN_ENGLISH_RULES, CHAT_TURN_RULES } from './_lib/plain-english.js'
import { stripCitationTagsDeep } from './_lib/citation-tags.js'
import { seededShapingReply } from './_lib/shaping-seeds.js'

const supabase = createClient(
  process.env.VITE_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
)

interface ConversationMessage {
  role: 'user' | 'model'
  content: string
  /** Versions of the idea this turn offered, so a later turn doesn't repeat them. */
  offers?: string[]
}

interface EchoItem {
  title: string
  type: 'memory' | 'article' | 'project'
  snippet: string
}

interface LakeResults {
  memories: EchoItem[]
  articles: EchoItem[]
  projects: EchoItem[]
  all: EchoItem[]
}

/** Close to the best match, not merely above a floor. Every note scores
 *  0.55-0.66 against anything in this vector space, so a floor admits the
 *  lot and the top six are near-random; the gap to the winner is what
 *  discriminates (see fragments.ts). */
const TIGHT_BAND = 0.06
const TIGHT_MAX = 3
function tighten<T extends { score: number }>(sorted: T[]): T[] {
  if (sorted.length === 0) return sorted
  const best = sorted[0].score
  return sorted.filter(i => i.score >= best - TIGHT_BAND).slice(0, TIGHT_MAX)
}

async function searchKnowledgeLake(text: string, userId: string, excludeProjectId?: string, tight = false): Promise<LakeResults> {
  let embedding: number[]
  try {
    embedding = await generateEmbedding(text)
  } catch (e) {
    console.warn('[Brainstorm] Embedding failed, skipping knowledge lake search', e)
    return { memories: [], articles: [], projects: [], all: [] }
  }

  // No row limits — cosine similarity is cheap, and we want old things to resurface.
  // The whole database is scanned in memory; Gemini Flash Lite keeps this economical.
  const [memoriesRes, articlesRes, projectsRes] = await Promise.all([
    supabase
      .from('memories')
      .select('id, title, body, embedding')
      .eq('user_id', userId)
      .not('embedding', 'is', null),
    supabase
      .from('reading_queue')
      .select('id, title, excerpt, embedding')
      .eq('user_id', userId)
      .not('embedding', 'is', null),
    supabase
      .from('projects')
      .select('id, title, description, embedding')
      .eq('user_id', userId)
      .not('embedding', 'is', null),
  ])

  // Ranked best-first, then cut: to the best few within a band of the winner
  // when `tight`, else to the old fixed counts.
  const pick = <T extends { score: number }>(ranked: T[], max: number): T[] =>
    tight ? tighten(ranked) : ranked.slice(0, max)
  const strip = ({ title, snippet, type }: EchoItem & { score: number }): EchoItem => ({ title, snippet, type })

  const memories: EchoItem[] = pick((memoriesRes.data || [])
    .map(m => ({
      title: m.title || (m.body || '').slice(0, 60),
      snippet: (m.body || '').slice(0, 120),
      score: cosineSimilarity(embedding, m.embedding as number[]),
      type: 'memory' as const,
    }))
    .filter(m => m.score > 0.38)
    .sort((a, b) => b.score - a.score), 6).map(strip)

  const articles: EchoItem[] = pick((articlesRes.data || [])
    .map(a => ({
      title: a.title || 'Untitled',
      snippet: (a.excerpt || '').slice(0, 120),
      score: cosineSimilarity(embedding, a.embedding as number[]),
      type: 'article' as const,
    }))
    .filter(a => a.score > 0.38)
    .sort((a, b) => b.score - a.score), 3).map(strip)

  const projects: EchoItem[] = pick((projectsRes.data || [])
    .filter(p => !excludeProjectId || p.id !== excludeProjectId)
    .map(p => ({
      title: p.title || 'Untitled',
      snippet: (p.description || '').slice(0, 120),
      score: cosineSimilarity(embedding, p.embedding as number[]),
      type: 'project' as const,
    }))
    .filter(p => p.score > 0.45)
    .sort((a, b) => b.score - a.score), 4).map(strip)

  return { memories, articles, projects, all: [...memories, ...articles, ...projects] }
}

function buildContextBlock(results: LakeResults): string {
  const parts: string[] = []

  if (results.memories.length > 0) {
    parts.push('NOTES FROM THEIR KNOWLEDGE LAKE:\n' +
      results.memories.map(m => `- "${m.title}": ${m.snippet}`).join('\n'))
  }
  if (results.articles.length > 0) {
    parts.push('ARTICLES THEY\'VE SAVED:\n' +
      results.articles.map(a => `- "${a.title}": ${a.snippet}`).join('\n'))
  }
  if (results.projects.length > 0) {
    parts.push('RELATED EXISTING PROJECTS:\n' +
      results.projects.map(p => `- "${p.title}": ${p.snippet}`).join('\n'))
  }

  return parts.join('\n\n')
}

// ─── Mode: shaping ──────────────────────────────────────────────────────────
// Deep project interrogation — probes motivation, constraints, skills, tools, end state.
// Used when shaping a new idea or an existing unshaped project.

async function handleShaping(
  body: { message: string; history?: ConversationMessage[]; projectTitle?: string; projectDescription?: string; parentCollection?: string },
  userId: string
): Promise<{ reply: string; echoes: EchoItem[]; offers: string[]; readyToExtract: boolean }> {
  const { message, history = [], projectTitle, projectDescription, parentCollection } = body
  const userTurns = history.filter(m => m.role === 'user').length + 1

  const collectionNote = parentCollection
    ? `This new piece will eventually live in their ongoing collection "${parentCollection}". Help them push past what they've already done in "${parentCollection}" — ask what rule, tension, or twist makes this one stand out.`
    : ''

  // First choice: built from things only they have, each cited and checked
  // (shaping-seeds.ts). Anything wrong with it and the plain chat below
  // answers instead -- a garnish never costs the turn.
  if (userTurns <= 2) {
    const trace: string[] = []
    const seedContext = [
      projectTitle ? `They are shaping this idea: "${projectTitle}"${projectDescription ? ` -- ${projectDescription}` : ''}` : '',
      collectionNote,
    ].filter(Boolean).join('\n')
    const seeded = await seededShapingReply(supabase, userId, {
      message, history, userTurnNumber: userTurns,
      context: seedContext,
    }, trace)
    if (trace.length) console.log('[Brainstorm/shaping]', trace.join(' | '))
    if (seeded) return { reply: seeded.reply, echoes: [], offers: seeded.offers, readyToExtract: seeded.readyToExtract }
  }

  // Everything they've said so far, not just the last line: one short
  // message is a poor query for what the whole idea is about.
  const lakeQuery = [parentCollection, ...history.filter(m => m.role === 'user').map(m => m.content), message].filter(Boolean).join('\n')
  const lakeResults = await searchKnowledgeLake(lakeQuery, userId, undefined, true)
  const contextBlock = buildContextBlock(lakeResults)

  const priorTurns = history
    .map(m => `${m.role === 'user' ? 'USER' : 'SHAPING PARTNER'}: ${m.content}`)
    .join('\n')

  const projectContext = [
    projectTitle ? `The user is shaping this idea: "${projectTitle}"${projectDescription ? ` — ${projectDescription}` : ''}` : '',
    collectionNote,
  ].filter(Boolean).join('\n')

  // Creative studio sparring partner: sharpen the concept, constraint, or
  // tension before locking it into a task list.
  const prompt = `Someone is in a creative studio chat thinking through a new piece they want to make
(a mix, a painting, a track, an essay, a small build, an experiment). Your job is to get
them in the right creative mindset and sharpen the idea before turning it into steps.
You're a sharp creative director and friend — think Brian Eno's Oblique Strategies, not a
project manager running an intake form.

${PLAIN_ENGLISH_RULES}

HOW TO ELEVATE THE IDEA:
- Don't just accept the first obvious version ("a December mix", "a painting"). Push gently
  for the thing that will make THIS piece unforgettable:
  1. THE CONSTRAINT — one bold rule that forces inventiveness (e.g. "only two colours plus
     raw canvas", "every transition happens on a vocal cut", "built around one tempo shift").
  2. THE TENSION — two contrasting textures, moods, or ideas colliding (e.g. accidental
     fluid pour against rigid stencil geometry; warm vinyl crackle against icy synths).
  3. THE OPENING FEELING — what should hit in the first ten seconds?
  4. THE BREAK — if it's part of an ongoing series, how does this one break from the last?
- Offer 2-3 punchy, concrete creative angles or constraints in "offers" (each 10 words or
  fewer, tappable replies) whenever the idea could still go in a few interesting directions.
  They react; that unlocks creativity faster than an open-ended interview.
- Ask ONE sharp, grounded creative question tied directly to their words. Never ask
  generic filler ("tell me more", "what tools do you have", "how much time do you have").
- If they've already locked in a clear, distinctive creative angle AND you know what
  they're making, echo the sharpest one-sentence version back and set readyToExtract: true.
${CHAT_TURN_RULES}
- Their notes below are for you. Fold one in only when it sparks a genuine creative twist.
  Never reply with a bare "you wrote about X before" — prove it through the idea itself.
- Never tell them what they "haven't" figured out.
${projectContext ? `\n${projectContext}\n` : ''}
${contextBlock ? `\n${contextBlock}\n` : ''}
${priorTurns ? `\nCONVERSATION SO FAR:\n${priorTurns}\n` : ''}
USER: ${message}

This is their turn number ${userTurns}.
On turn 1, keep readyToExtract false unless they explicitly say "just plan it" — give them
at least one creative riff before locking into steps. By turn 4 you should have what you need.

Return JSON only:
{
  "reply": "1-2 short, sharp sentences",
  "offers": ["short concrete angle or constraint", "another angle"],
  "readyToExtract": false
}`

  const raw = await generateText(prompt, { temperature: 0.8, maxTokens: 350, responseFormat: 'json' })

  try {
    const parsed = stripCitationTagsDeep(JSON.parse(raw))
    const ready = parsed.readyToExtract === true || userTurns >= 4
    const rawOffers: string[] = Array.isArray(parsed.offers)
      ? parsed.offers.filter((o: unknown): o is string => typeof o === 'string' && o.trim().length > 0 && !o.includes('?')).map((o: string) => o.trim()).slice(0, 3)
      : []
    return {
      reply: (parsed.reply || '').trim(),
      echoes: [],
      offers: ready ? [] : rawOffers,
      readyToExtract: ready,
    }
  } catch {
    // Don't surface raw JSON as if it were a chat reply — that reads as a
    // broken bot, the exact thing this whole feature is trying not to be.
    return {
      reply: "Lost my train of thought there — say that again?",
      echoes: [],
      offers: [],
      readyToExtract: false,
    }
  }
}

// ─── Mode: project-reveal ────────────────────────────────────────────────────
// Generates a personalized "why this project is perfect for you" statement
// using onboarding analysis + project data + knowledge lake context.

async function handleProjectReveal(
  body: {
    projectTitle: string
    projectDescription: string
    projectType: string
    themes: string[]
    capabilities: string[]
    firstInsight: string
  },
  userId: string
): Promise<{ statement: string }> {
  const { projectTitle, projectDescription, projectType, themes, capabilities, firstInsight } = body

  // Search knowledge lake for connections to this project
  const lakeResults = await searchKnowledgeLake(
    `${projectTitle} ${projectDescription}`,
    userId
  )
  const contextBlock = buildContextBlock(lakeResults)

  const prompt = `You are writing a single, personal statement for someone who just created their first project in Theseus — a thinking tool that turns scattered ideas into real work.

This person completed voice onboarding where we learned:
- Themes on their mind: ${themes.join(', ') || 'varied interests'}
- Capabilities detected: ${capabilities.join(', ') || 'creative problem-solving'}
- First insight about them: "${firstInsight || 'They think in connections.'}"

They just created this project:
- Title: "${projectTitle}"
- Type: ${projectType || 'Creative'}
- Description: "${projectDescription}"
${contextBlock ? `\nFrom their knowledge lake (saved thoughts, articles, projects):\n${contextBlock}\n` : ''}

Write a 2-3 sentence statement that explains why THIS person is the right person to build THIS project. Not generic encouragement. Connect specific dots:
- Reference a specific theme or capability and show how it maps to what this project needs
- If their knowledge lake has relevant entries, name one ("You've already been thinking about X")
- Make it feel like a revelation — something they half-knew but hadn't articulated

${PLAIN_ENGLISH_RULES}

Additional rules:
- No filler, no "Great job", no "This is exciting"
- Write like a sharp friend who sees you clearly, not a motivational poster
- Second person ("you"). Do NOT start with "You" — vary the opening.
- The tone is: knowing, warm, precise.

Bad: "Your multifaceted curiosity uniquely positions you to leverage cross-domain synthesis on this project."
Good: "The way you keep coming back to constraints — in the songs, in the photos — is exactly what this project needs. You already wrote about wanting fewer choices."

Return JSON only:
{ "statement": "your 2-3 sentence statement" }`

  const raw = await generateText(prompt, { temperature: 0.8, maxTokens: 200, responseFormat: 'json' })

  try {
    const parsed = stripCitationTagsDeep(JSON.parse(raw))
    return { statement: (parsed.statement || '').trim() }
  } catch {
    // The frontend only renders this beat when statement is truthy
    // (PostOnboardingFlow.tsx) — empty skips it cleanly instead of
    // flashing raw JSON as someone's "why you" reveal.
    return { statement: '' }
  }
}

// ─── Infer catalysts ────────────────────────────────────────────────────────

// ─── Handler ──────────────────────────────────────────────────────────────────

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const userId = await getUserId(req)
    if (!userId) return res.status(401).json({ error: 'Sign in to access your data' })
    const body = req.body as { step: string } & Record<string, unknown>

    if (!body.step) {
      return res.status(400).json({ error: 'step is required' })
    }

    switch (body.step) {
      case 'shaping':
        return res.json(await handleShaping(body as unknown as Parameters<typeof handleShaping>[0], userId))
      case 'project-reveal':
        return res.json(await handleProjectReveal(body as unknown as Parameters<typeof handleProjectReveal>[0], userId))
      case 'think': {
        const { runThinkTurn } = await import('./_lib/think.js')
        return res.json(await runThinkTurn(supabase, userId, {
          message: typeof body.message === 'string' ? body.message : '',
          history: Array.isArray(body.history) ? body.history as { role: 'user' | 'model'; content: string }[] : [],
          projectId: typeof body.projectId === 'string' ? body.projectId : null,
          seedText: typeof body.seedText === 'string' ? body.seedText : null,
        }))
      }
      default:
        return res.status(400).json({ error: `Unknown step: ${body.step}` })
    }
  } catch (error) {
    console.error('[Brainstorm] Error:', error)
    return res.status(500).json({
      error: error instanceof Error ? error.message : 'Internal server error',
    })
  }
}
