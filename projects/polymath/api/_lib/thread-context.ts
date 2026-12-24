/**
 * What a thread is pulled against: their portrait, a few projects and
 * notes, their best-rated tastes, and the project the thread is filed under.
 * Fast on purpose (~150ms): one press of "go further" should be spent on
 * the draft and its fact check, not on reading.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadPortrait } from './portrait.js'
import { userSaid, isElicitedAnswer } from './corpus-provenance.js'
import { isSensitive } from './sensitive.js'
import { filedProjectId } from './mull-corpus.js'

export interface ThreadPromptContext {
  portrait?: string
  corpusAnchors?: string
  tasteSignals?: string
  /** The project the thread is filed under, as one line (title, what it is, their last words). */
  project?: string
}

export interface ProjectSeedInput {
  title: string
  description?: string | null
  metadata?: Record<string, unknown> | null
  focusNote?: string | null
}

/** Pure: combine a project's title, summary/description, and optional focus note into a seed line. */
export function buildProjectSeedLine(input: ProjectSeedInput): string {
  const title = input.title.trim()
  const metaSummary = (input.metadata?.summary as { text?: unknown } | null | undefined)?.text
  const rawSummary = typeof metaSummary === 'string' && metaSummary.trim()
    ? metaSummary.trim()
    : (typeof input.description === 'string' ? input.description.trim() : '')
  const summary = rawSummary && rawSummary.toLowerCase() !== title.toLowerCase()
    ? rawSummary.slice(0, 240)
    : ''
  const focus = typeof input.focusNote === 'string' && input.focusNote.trim()
    ? input.focusNote.trim().slice(0, 160)
    : ''
  return [title, summary, focus].filter(Boolean).join(' — ')
}

/** Pure: prepend up to 5 recent notes filed under this project into the thread context anchors. */
export function mergeProjectNotesIntoContext(
  context: ThreadPromptContext,
  projectTitle: string,
  notes: { title?: string | null; body?: string | null }[],
): ThreadPromptContext {
  const projectLines = notes
    .slice(0, 5)
    .map((m, i) => {
      const title = typeof m.title === 'string' && m.title.trim() ? `"${m.title.trim()}": ` : ''
      const body = typeof m.body === 'string' ? m.body.trim().slice(0, 140) : ''
      const text = `${title}${body}`.trim()
      return text ? `- [PN${i + 1}] (${projectTitle}) ${text}` : ''
    })
    .filter(Boolean)
  if (projectLines.length === 0) return context
  const combined = [projectLines.join('\n'), context.corpusAnchors].filter(Boolean).join('\n')
  return { ...context, corpusAnchors: combined }
}

/**
 * Lightweight context fetch for "Go further" (~150ms instead of full loadCorpus).
 * Fetches only the tiny slice that buildThreadContext actually uses.
 */
export async function loadFastThreadContext(
  supabase: SupabaseClient,
  userId: string,
): Promise<ThreadPromptContext> {
  const [portrait, projectsRes, memoriesRes, tasteRes] = await Promise.all([
    loadPortrait(supabase, userId).catch(() => null),
    supabase
      .from('projects')
      .select('id, title, description, metadata')
      .eq('user_id', userId)
      .neq('status', 'archived')
      .order('updated_at', { ascending: false })
      .limit(10),
    supabase
      .from('memories')
      .select('id, title, body, tags')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('list_items')
      .select('content, user_rating')
      .eq('user_id', userId)
      .gte('user_rating', 4)
      .order('updated_at', { ascending: false })
      .limit(8),
  ])

  const portraitText = portrait?.lines?.length
    ? portrait.lines.map(l => `- ${l.name}`).join('\n')
    : undefined

  const projects = (projectsRes.data || []).map((p: any, i: number) => {
    const stage = p.metadata?.stage === 'idea' ? ' [stage: idea]' : ''
    const desc = typeof p.description === 'string' && p.description.trim() ? `: ${p.description.trim().slice(0, 120)}` : ''
    return `- [P${i + 1}] "${p.title}"${stage}${desc}`
  })
  const notes = userSaid((memoriesRes.data || []) as any[])
    .filter((m: any) => !isElicitedAnswer(m.body) && !isSensitive(m.title) && !isSensitive(m.body))
    .slice(0, 10)
    .map((m: any, i: number) => {
      const title = m.title ? `"${m.title}": ` : ''
      const body = typeof m.body === 'string' ? m.body.trim().slice(0, 140) : ''
      return `- [N${i + 1}] ${title}${body}`
    })
  const corpusAnchors = [...projects, ...notes].length > 0
    ? [...projects, ...notes].join('\n')
    : undefined

  const tasteRows = (tasteRes.data || [])
    .filter((t: any) => typeof t.content === 'string' && t.content.trim())
    .map((t: any, i: number) => `- [L${i + 1}] ${t.content.trim()} (${t.user_rating}★)`)
  const tasteSignals = tasteRows.length > 0 ? tasteRows.join('\n') : undefined

  return { portrait: portraitText, corpusAnchors, tasteSignals }
}

/** Fetch a project and up to 5 most recent notes filed under it. */
export async function loadProjectWithNotes(
  supabase: SupabaseClient,
  userId: string,
  projectId: string,
) {
  const memoriesQuery = () => supabase.from('memories').select('id, title, body, created_at').eq('user_id', userId)
  const [projectRes, pinnedRes, linkedRes, triagedRes] = await Promise.all([
    supabase
      .from('projects')
      .select('id, title, description, metadata')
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
  ])

  const project = projectRes.data as {
    id: string
    title: string
    description: string | null
    metadata: Record<string, unknown> | null
  } | null

  // Dedupe up to 5 most recent notes filed under this project.
  const seen = new Set<string>()
  const notes = [
    ...(pinnedRes.data ?? []),
    ...(linkedRes.data ?? []),
    ...(triagedRes.data ?? []),
  ]
    .filter((m: any) => {
      if (!m?.id || seen.has(m.id)) return false
      seen.add(m.id)
      return true
    })
    .sort((a: any, b: any) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
    .slice(0, 5)

  return { project, error: projectRes.error, notes }
}

export interface NoteRow {
  id: string
  title?: string | null
  body?: string | null
  orig_transcript?: string | null
  tags?: string[] | null
  source_reference?: unknown
  triage?: unknown
}

const SEED_CHARS = 260

/** Pure: their own words, as the thread's first line. Transcript first, since processing tidies the body. */
export function noteSeedLine(note: NoteRow): string {
  const said = [note.orig_transcript, note.body].find(t => typeof t === 'string' && t.trim().length > 0)
  const text = (said ?? note.title ?? '').replace(/\s+/g, ' ').trim()
  if (text.length <= SEED_CHARS) return text
  const cut = text.slice(0, SEED_CHARS)
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '))
  return (stop > 40 ? cut.slice(0, stop + 1) : cut.replace(/\s+\S*$/, '') + '…').trim()
}

/** Pure: a note as a thread's line 1. Every later step is pulled against it. */
export function noteAnchorLine(note: NoteRow): string {
  return `They said: "${noteSeedLine(note)}"`
}

/**
 * A note thread's anchor, read again on every press: their words, and the
 * project the note is filed under. Before this, a note thread's second press
 * was pulled against the first fact, and the note was gone.
 */
export async function loadNoteAnchor(
  supabase: SupabaseClient, userId: string, noteId: string,
): Promise<{ line: string; projectId: string | null } | null> {
  const { data } = await supabase.from('memories')
    .select('id, title, body, orig_transcript, tags, source_reference, triage')
    .eq('user_id', userId).eq('id', noteId).limit(1)
  const note = ((data as NoteRow[] | null) ?? [])[0]
  if (!note) return null
  return { line: noteAnchorLine(note), projectId: filedProjectId(note) }
}

/** The thread context with the project it is filed under riding beside it. */
export async function loadProjectContext(
  supabase: SupabaseClient, userId: string, base: ThreadPromptContext, projectId: string | null,
): Promise<ThreadPromptContext> {
  if (!projectId) return base
  const { project, notes } = await loadProjectWithNotes(supabase, userId, projectId)
  if (!project) return base
  const seedLine = buildProjectSeedLine({ title: project.title, description: project.description, metadata: project.metadata })
  const { readDossier, formatDossierForPrompt } = await import('./studio-routes.js')
  const dossierText = formatDossierForPrompt(readDossier(project.metadata))
  const projectBlock = [seedLine, dossierText].filter(Boolean).join('\n')
  return { ...mergeProjectNotesIntoContext(base, project.title, notes), project: projectBlock || undefined }
}
