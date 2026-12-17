/** Loads the crafts for craft-subject.ts: projects plus how many pieces each has. */

import { isAppSuggested, summaryText } from '../mull-corpus.js'
import type { getSupabaseClient } from '../supabase.js'
import { craftsFrom, type Craft, type CraftProject } from './craft-subject.js'

type Supabase = ReturnType<typeof getSupabaseClient>

function unitOf(md: Record<string, unknown> | null): string | null {
  const cycle = md?.cycle as { unit?: unknown } | undefined
  const u = typeof cycle?.unit === 'string' ? cycle.unit : md?.output_unit
  return typeof u === 'string' && u.trim() ? u.trim() : null
}

/** Never throws: no crafts just means the press falls back to the older prompts. */
export async function loadCrafts(supabase: Supabase, userId: string): Promise<Craft[]> {
  try {
    const [projectsRes, outputsRes] = await Promise.all([
      supabase.from('projects').select('id, title, description, status, metadata').eq('user_id', userId).limit(300),
      supabase.from('project_outputs').select('project_id').eq('user_id', userId).limit(3000),
    ])
    if (projectsRes.error) throw projectsRes.error
    const pieces = new Map<string, number>()
    for (const o of (outputsRes.data ?? []) as { project_id: string | null }[]) {
      if (o.project_id) pieces.set(o.project_id, (pieces.get(o.project_id) ?? 0) + 1)
    }
    const rows: CraftProject[] = ((projectsRes.data ?? []) as { id: string; title: string | null; description: string | null; status: string; metadata: Record<string, unknown> | null }[])
      .map(p => ({
        id: p.id,
        title: p.title ?? '',
        // "What it is now" first: the novel's own description never says novel.
        description: summaryText(p) ?? p.description,
        unit: unitOf(p.metadata),
        status: p.status,
        stage: typeof p.metadata?.stage === 'string' ? p.metadata.stage : null,
        appSuggested: isAppSuggested(p),
        pieces: pieces.get(p.id) ?? 0,
      }))
    return craftsFrom(rows)
  } catch (e) {
    console.warn('[project-ideas] crafts not loaded:', e instanceof Error ? e.message : e)
    return []
  }
}
