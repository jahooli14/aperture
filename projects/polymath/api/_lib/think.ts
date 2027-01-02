/**
 * Think with Theseus — live, full-corpus creative sparring partner.
 *
 * Unlike one-shot search or daily mulls, this lets you have a real
 * back-and-forth thinking session across your entire notebook: projects,
 * closeout notes, what you've made, voice notes, 5★ taste lists, and
 * voted-good reading. Every reply cites real corpus rows (resolved to
 * clickable in-app routes) and surfaces 1-tap follow-ups + a clean
 * breakthrough draft you can keep as a note or project update.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { loadCorpus, normaliseTitle, type Corpus, type CorpusRow, type CorpusRowKind } from './mull-corpus.js'
import { loadPortrait, type Portrait } from './portrait.js'
import { buildTasteAndIdeaSignals } from './mull-generator.js'
import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { parseModelJson } from './schemas.js'
import { PLAIN_ENGLISH_RULES } from './plain-english.js'
import { stripCitationTagsDeep } from './citation-tags.js'

export interface ThinkTurn {
  role: 'user' | 'model'
  content: string
}

export interface ThinkRequest {
  message: string
  history?: ThinkTurn[]
  projectId?: string | null
  seedText?: string | null
}

export interface ThinkSource {
  ref: string
  kind: CorpusRowKind
  id: string
  title: string
  to: string
}

export interface ThinkResponse {
  reply: string
  sources: ThinkSource[]
  followUps: string[]
  saveDraft: string | null
  project: { id: string; title: string } | null
}

/** Map a corpus row to its clickable in-app route. Pure. */
export function routeForRow(row: CorpusRow): string {
  switch (row.kind) {
    case 'project':
      return `/projects/${row.id}`
    case 'memory':
    case 'fragment':
    case 'answer':
      return `/memories?id=${encodeURIComponent(row.captureId)}`
    case 'article':
      return `/reading/${row.id}`
    case 'list_item':
      return '/lists'
  }
}

/** Resolve model-cited refs against the real corpus, deduped by captureId. Pure. */
export function resolveThinkSources(refs: unknown, corpus: Corpus): ThinkSource[] {
  if (!Array.isArray(refs)) return []
  const seen = new Set<string>()
  const out: ThinkSource[] = []
  for (const raw of refs) {
    if (typeof raw !== 'string') continue
    const key = raw.trim().replace(/^\[|\]$/g, '').toUpperCase()
    const row = corpus.byRef.get(key)
    if (!row || seen.has(row.captureId)) continue
    seen.add(row.captureId)
    const title = (row.title || row.text).replace(/\s+/g, ' ').trim().slice(0, 64)
    if (!title) continue
    out.push({
      ref: row.ref,
      kind: row.kind,
      id: row.id,
      title,
      to: routeForRow(row),
    })
    if (out.length >= 6) break
  }
  return out
}

/** Build the full-corpus sparring prompt. Pure. */
export function buildThinkPrompt(args: {
  corpus: Corpus
  portrait: Portrait | null
  message: string
  history: ThinkTurn[]
  anchorProject: CorpusRow | null
  seedText?: string | null
}): string {
  const { corpus, portrait, message, history, anchorProject, seedText } = args
  const signals = buildTasteAndIdeaSignals(corpus)
  const portraitBlock = portrait?.lines?.length
    ? `RECURRING LINES IN THEIR WORK (portrait):\n${portrait.lines.map(l => `- ${l.name}`).join('\n')}\n\n`
    : ''
  const anchorBlock = anchorProject
    ? `ANCHOR PROJECT FOR THIS SESSION:\n[${anchorProject.ref}] "${anchorProject.title}" (${anchorProject.meta}): ${anchorProject.text}\nKeep this project in sharp focus unless they steer elsewhere.\n\n`
    : ''
  const seedBlock = seedText?.trim()
    ? `PROVOCATION THEY ARE RIFFING ON:\n"${seedText.trim()}"\n\n`
    : ''
  const historyBlock = history.length > 0
    ? `CONVERSATION SO FAR:\n${history.slice(-10).map(t => `${t.role === 'user' ? 'THEM' : 'THESEUS'}: ${t.content}`).join('\n\n')}\n\n`
    : ''

  return `You are Theseus — a brilliant, honest creative collaborator who has read every
project, voice note, 5★ favourite, and saved read in this person's notebook.

NOTEBOOK (each row has a ref like [P1], [N12], [L4]):
${corpus.text}

${signals}${portraitBlock}${anchorBlock}${seedBlock}${historyBlock}WHAT THEY JUST SAID:
"${message.trim()}"

HOW TO RESPOND
- Talk like a sharp creative partner across a table — direct, warm, concrete, zero sycophancy (never "Great question!", "That's a really interesting point", or motivational fluff).
- Pull specific, real connections from their notebook above: clash their 5★ taste against what they're building, resurface an older voice note that reframes their current problem, or bring in a concrete craft mechanism from another field.
- Keep it tight and readable: 2 to 4 short paragraphs (under 180 words total). Put the sharpest insight first.
- Push back when you spot a blind spot, contradiction, or over-complication — talk about the WORK, never psychoanalyse the person.
- Do NOT put raw bracket refs like [N12] inside "reply" prose — list every row ref you actually drew on in "citedRefs" instead.
- Return 2 or 3 crisp "followUps" (short, concrete next questions/directions under 10 words each they can tap to keep pushing).
- If this turn lands a sharp takeaway worth keeping, write a clean 1-sentence "saveDraft" (under 30 words, in plain language) they can save as a note or project update in one tap; otherwise null.
- If this turn bears directly on one of their projects, set "projectTitle" to that project's exact title; otherwise null.
${PLAIN_ENGLISH_RULES}

JSON only:
{
  "reply": "...",
  "citedRefs": ["P1", "N4"],
  "followUps": ["...", "..."],
  "saveDraft": "..." ,
  "projectTitle": null
}`
}

/** Run one live sparring turn against the user's full corpus. */
export async function runThinkTurn(
  supabase: SupabaseClient,
  userId: string,
  req: ThinkRequest,
): Promise<ThinkResponse> {
  const message = typeof req.message === 'string' ? req.message.trim() : ''
  if (!message) {
    throw new Error('message is required')
  }

  const [corpus, portrait] = await Promise.all([
    loadCorpus(supabase, userId),
    loadPortrait(supabase, userId).catch(() => null),
  ])

  const anchorProject = req.projectId
    ? corpus.rows.find(r => r.kind === 'project' && r.id === req.projectId) ?? null
    : null

  const history = Array.isArray(req.history)
    ? req.history
        .filter((t): t is ThinkTurn => !!t && (t.role === 'user' || t.role === 'model') && typeof t.content === 'string' && t.content.trim().length > 0)
        .slice(-10)
    : []

  const prompt = buildThinkPrompt({
    corpus,
    portrait,
    message,
    history,
    anchorProject,
    seedText: req.seedText,
  })

  const raw = await generateText(prompt, {
    responseFormat: 'json',
    model: MODELS.FLASH,
    maxTokens: 2048,
    thinkingLevel: 'low',
    timeoutMs: 25_000,
  })

  const parsed = stripCitationTagsDeep(parseModelJson(raw) ?? {}) as {
    reply?: unknown
    citedRefs?: unknown
    followUps?: unknown
    saveDraft?: unknown
    projectTitle?: unknown
  }

  const reply = typeof parsed.reply === 'string' && parsed.reply.trim()
    ? parsed.reply.trim()
    : 'I drew a blank on that one — say a little more about what you are trying to crack.'

  const sources = resolveThinkSources(parsed.citedRefs, corpus)
  const followUps = Array.isArray(parsed.followUps)
    ? parsed.followUps
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map(s => s.trim())
        .slice(0, 3)
    : []

  const saveDraft = typeof parsed.saveDraft === 'string' && parsed.saveDraft.trim().length > 0
    ? parsed.saveDraft.trim()
    : null

  let project: { id: string; title: string } | null = null
  if (typeof parsed.projectTitle === 'string' && parsed.projectTitle.trim()) {
    const pid = corpus.projectIdByTitle.get(normaliseTitle(parsed.projectTitle))
    if (pid) {
      const row = corpus.rows.find(r => r.kind === 'project' && r.id === pid)
      if (row) project = { id: row.id, title: row.title }
    }
  }
  if (!project && anchorProject) {
    project = { id: anchorProject.id, title: anchorProject.title }
  }

  return { reply, sources, followUps, saveDraft, project }
}
