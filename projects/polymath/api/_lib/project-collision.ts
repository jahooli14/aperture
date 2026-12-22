/**
 * "Borrow from another world": cross-pollinate one project with one
 * specific item from the rest of their corpus (another project, a 4-5 star
 * taste, a note from elsewhere). Split out of mull-thread.ts, which is the
 * thread itself.
 */

import { SchemaType, type ResponseSchema } from '@google/generative-ai'
import type { SupabaseClient } from '@supabase/supabase-js'
import { parseModelJson } from './schemas.js'
import { PLAIN_ENGLISH_RULES, findVoiceViolations } from './plain-english.js'
import { SHELF_LIFE_HOURS } from './mull-generator.js'
import { filedProjectId, summaryText } from './mull-corpus.js'
import { isOutOfCorpus } from './project-state.js'
import { userSaid, isElicitedAnswer } from './corpus-provenance.js'
import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import type { FurtherResult } from './mull-thread.js'

const BUDGET_MS = 24_000
const COLLISION_RESPONSE_SCHEMA: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    take: { type: SchemaType.STRING },
    borrowedFrom: { type: SchemaType.STRING },
  },
  required: ['take', 'borrowedFrom'],
}

/** Pure: prompt for borrowing one concrete structure, constraint, or observation from another world. */
export function collisionPrompt(
  targetTitle: string,
  targetContext: string,
  otherWorldsText: string,
  retryNote?: string,
): string {
  return `You are a sharp, observant friend helping someone cross-pollinate their own work.

TARGET PROJECT:
<target_project>
Title: ${targetTitle}
${targetContext.trim() || '(no extra notes yet)'}
</target_project>

OTHER WORLDS (their other projects, top-rated tastes, and recent notes from elsewhere):
<other_worlds>
${otherWorldsText.trim()}
</other_worlds>

Pick ONE specific item from <other_worlds> (a different project, a top-rated book/film/album/taste item, or a voice note from elsewhere) and write a concrete, plain-English 1–2 sentence bridge showing how a specific structure, constraint, or observation from that other world opens up "${targetTitle}".
- Ground it strictly in what is actually written in <other_worlds> — never invent details, quotes, or items not listed there.
- Put the exact short title or label of the item you picked from <other_worlds> in "borrowedFrom".
- Under 45 words total. One or two crisp sentences.
- Zero filler, zero preamble, zero advice, zero tasks, zero moralising, zero "you should" or "try to".
- State the structural connection directly — show how the piece from the other world reframes or opens up "${targetTitle}".
${retryNote ? `- ${retryNote}\n` : ''}${PLAIN_ENGLISH_RULES}

JSON only: {"take": "1-2 concrete plain-English sentences under 45 words", "borrowedFrom": "Exact short title from <other_worlds>"}`
}

/** Pure: parse and validate a collision response (plain English, under 45 words, non-empty borrowedFrom). */
export function parseCollision(raw: unknown): { take: string; borrowedFrom: string } | null {
  const parsed = typeof raw === 'string' ? parseModelJson(raw) : raw
  if (!parsed || typeof parsed !== 'object') return null
  const r = parsed as Record<string, unknown>
  const take = typeof r.take === 'string' ? r.take.trim() : ''
  const rawBorrowed = typeof r.borrowedFrom === 'string'
    ? r.borrowedFrom
    : (typeof r.borrowed_from === 'string' ? r.borrowed_from : '')
  const borrowedFrom = rawBorrowed.trim()
  if (!take || !borrowedFrom) return null
  const words = take.split(/\s+/).filter(Boolean).length
  if (words < 4 || words >= 45) return null
  if (findVoiceViolations(take).length > 0) return null
  return { take, borrowedFrom }
}

/** Borrow from another world: cross-pollinate this project with one specific item from the rest of their corpus. */
export async function startProjectCollision(
  supabase: SupabaseClient,
  userId: string,
  projectId: string,
  trace: string[] = [],
): Promise<FurtherResult> {
  const deadline = Date.now() + BUDGET_MS
  const memoriesQuery = () => supabase.from('memories').select('id, title, body, created_at').eq('user_id', userId)

  const [
    projectRes,
    pinnedRes,
    linkedRes,
    triagedRes,
    otherProjectsRes,
    tasteRes,
    otherNotesRes,
  ] = await Promise.all([
    supabase
      .from('projects')
      .select('id, title, description, last_closeout_text, metadata')
      .eq('id', projectId)
      .eq('user_id', userId)
      .maybeSingle(),
    memoriesQuery()
      .filter('source_reference', 'eq', JSON.stringify(`project:${projectId}`))
      .order('created_at', { ascending: false })
      .limit(5),
    memoriesQuery()
      .filter('source_reference->>type', 'eq', 'project')
      .filter('source_reference->>id', 'eq', projectId)
      .order('created_at', { ascending: false })
      .limit(5),
    memoriesQuery()
      .filter('triage->>project_id', 'eq', projectId)
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('projects')
      .select('id, title, description, last_closeout_text, state, status, metadata')
      .eq('user_id', userId)
      .neq('id', projectId)
      .order('updated_at', { ascending: false })
      .limit(25),
    supabase
      .from('list_items')
      .select('id, content, user_rating, lists(title, type)')
      .eq('user_id', userId)
      .gte('user_rating', 4)
      .order('user_rating', { ascending: false })
      .limit(8),
    supabase
      .from('memories')
      .select('id, title, body, created_at, source_reference, triage, tags')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30),
  ])

  if (projectRes.error) return { ok: false, status: 500, error: projectRes.error.message }
  const project = projectRes.data as {
    id: string
    title: string
    description: string | null
    last_closeout_text: string | null
    metadata: Record<string, unknown> | null
  } | null
  if (!project) return { ok: false, status: 404, error: 'project not found' }

  // Dedupe up to 5 most recent notes filed under this target project.
  const seenTarget = new Set<string>()
  const targetNotes = [
    ...(pinnedRes.data ?? []),
    ...(linkedRes.data ?? []),
    ...(triagedRes.data ?? []),
  ]
    .filter((m: any) => {
      if (!m?.id || seenTarget.has(m.id)) return false
      seenTarget.add(m.id)
      return true
    })
    .sort((a: any, b: any) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
    .slice(0, 5)

  const targetSummary = summaryText(project) ?? (typeof project.description === 'string' ? project.description.trim() : '')
  const targetParts: string[] = []
  if (targetSummary) targetParts.push(`Summary: ${targetSummary.slice(0, 260)}`)
  if (typeof project.last_closeout_text === 'string' && project.last_closeout_text.trim()) {
    targetParts.push(`Last closeout: ${project.last_closeout_text.trim().slice(0, 200)}`)
  }
  if (targetNotes.length > 0) {
    const noteLines = targetNotes
      .map((m: any) => {
        const t = typeof m.title === 'string' && m.title.trim() ? `"${m.title.trim()}": ` : ''
        const b = typeof m.body === 'string' ? m.body.trim().slice(0, 160) : ''
        return `${t}${b}`.trim()
      })
      .filter(Boolean)
      .map(line => `- ${line}`)
    if (noteLines.length > 0) targetParts.push(`Recent notes:\n${noteLines.join('\n')}`)
  }
  const targetContext = targetParts.join('\n')

  // Build <other_worlds> strictly excluding projectId.
  const otherProjects = ((otherProjectsRes.data ?? []) as any[])
    .filter(p => p?.id && p.id !== projectId && !isOutOfCorpus(p))
    .slice(0, 10)
    .map(p => {
      const sum = summaryText(p) ?? (typeof p.description === 'string' ? p.description.trim() : '')
      const closeout = typeof p.last_closeout_text === 'string' && p.last_closeout_text.trim()
        ? ` | last closeout: ${p.last_closeout_text.trim().slice(0, 120)}`
        : ''
      return `- [Project] ${p.title}${sum ? `: ${sum.slice(0, 160)}` : ''}${closeout}`
    })

  const tasteItems = ((tasteRes.data ?? []) as any[])
    .filter(t => typeof t?.content === 'string' && t.content.trim())
    .slice(0, 8)
    .map(t => {
      const listMeta = Array.isArray(t.lists) ? t.lists[0] : t.lists
      const listLabel = listMeta?.title ? ` (${listMeta.title})` : ''
      return `- [Taste ${t.user_rating}★] ${t.content.trim()}${listLabel}`
    })

  const otherNotes = userSaid((otherNotesRes.data ?? []) as any[])
    .filter(m =>
      m?.id &&
      !seenTarget.has(m.id) &&
      filedProjectId(m) !== projectId &&
      !isElicitedAnswer(m.body) &&
      typeof m.body === 'string' &&
      m.body.trim(),
    )
    .slice(0, 10)
    .map(m => {
      const title = typeof m.title === 'string' && m.title.trim() ? `"${m.title.trim()}": ` : ''
      return `- [Note] ${title}${m.body.trim().slice(0, 160)}`
    })

  const sections: string[] = []
  if (otherProjects.length > 0) sections.push(`Other projects:\n${otherProjects.join('\n')}`)
  if (tasteItems.length > 0) sections.push(`Top-rated tastes:\n${tasteItems.join('\n')}`)
  if (otherNotes.length > 0) sections.push(`Recent notes from elsewhere:\n${otherNotes.join('\n')}`)

  if (sections.length === 0) {
    return { ok: false, status: 200, error: 'nothing in other worlds yet', slow: true }
  }

  const otherWorldsText = sections.join('\n\n')
  let parsed: { take: string; borrowedFrom: string } | null = null
  let retryNote: string | undefined

  for (let attempt = 0; attempt < 2 && !parsed && deadline - Date.now() > 3_000; attempt++) {
    const left = Math.max(3_000, deadline - Date.now() - 1_000)
    try {
      const raw = await generateText(
        collisionPrompt(project.title, targetContext, otherWorldsText, retryNote),
        {
          model: MODELS.DEFAULT_CHAT,
          thinkingLevel: 'low',
          responseFormat: 'json',
          responseSchema: COLLISION_RESPONSE_SCHEMA,
          maxTokens: 320,
          timeoutMs: Math.min(11_000, left),
        },
      )
      parsed = parseCollision(raw)
      if (!parsed) {
        trace.push('collision draft unusable')
        retryNote = 'Keep "take" under 45 words in plain everyday English, and include "borrowedFrom".'
      }
    } catch (e) {
      trace.push(`collision draft failed: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  if (!parsed) return { ok: false, status: 200, error: 'nothing held up', slow: true }

  const now = new Date()
  const row: Record<string, unknown> = {
    user_id: userId,
    type: 'mull',
    text: parsed.take,
    project_id: project.id,
    subject_id: project.id,
    subject_kind: 'project_thread',
    sources: [
      { kind: 'project', title: project.title },
      { kind: 'borrow', title: parsed.borrowedFrom },
    ],
    shown_at: now.toISOString(),
    expires_at: new Date(now.getTime() + SHELF_LIFE_HOURS * 3600_000).toISOString(),
  }
  const select = 'id, type, text, project_id, shown_at, answered_at, expires_at, sources, projects(title)'
  let ins = await supabase.from('sparks').insert(row).select(select)
  if (ins.error && (ins.error.code === '42703' || ins.error.code === 'PGRST204')) {
    const { sources: _s, ...bare } = row
    ins = await supabase.from('sparks').insert(bare).select(select.replace(', sources', ''))
  }
  if (ins.error) return { ok: false, status: 500, error: ins.error.message }

  return { ok: true, spark: { ...(ins.data as Record<string, unknown>[])[0], earlier: [] } }
}
