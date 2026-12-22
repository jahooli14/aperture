/**
 * This week's spotlight, read from the database: the pick (spotlight.ts),
 * its own words, and a photo from a note filed under it if there is one.
 * One reader for both the home card (`utilities?resource=spotlight`) and
 * the daily draft, so the two always agree. A garnish: any failure is null.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { pickSpotlight, weekIndex, type SpotlightCandidate } from './spotlight.js'
import { filedProjectId, isAppSuggested } from './mull-corpus.js'
import { isSensitive } from './sensitive.js'
import { generateText } from './gemini-chat.js'
import { MODELS } from './models.js'
import { PLAIN_ENGLISH_RULES } from './plain-english.js'

export interface Spotlight {
  id: string
  title: string
  /** Their own words for it; empty when the app wrote the description. */
  description: string
  image: string | null
  collision?: string | null
  withProject?: string | null
}

interface ProjectRow extends SpotlightCandidate {
  description?: string | null
  is_priority?: boolean | null
}

interface TasteRow {
  content?: string | null
  user_rating?: number | null
  lists?: { title?: string | null } | { title?: string | null }[] | null
}

interface CachedCollision {
  week?: unknown
  text?: unknown
  withProject?: unknown
}

function formatTasteItem(item: TasteRow): string {
  const content = (item.content ?? '').trim()
  if (!content) return ''
  const listTitle = Array.isArray(item.lists)
    ? item.lists[0]?.title
    : item.lists?.title
  return listTitle ? `${content} (from "${listTitle}")` : content
}

export async function loadSpotlight(
  supabase: SupabaseClient,
  userId: string,
  now = new Date(),
  { withCollision = true }: { withCollision?: boolean } = {},
): Promise<Spotlight | null> {
  try {
    const [projectsRes, notesRes, listItemsRes] = await Promise.all([
      supabase.from('projects').select('id, title, description, status, state, is_priority, created_at, metadata')
        .eq('user_id', userId).order('created_at', { ascending: false }).limit(500),
      supabase.from('memories').select('id, title, body, image_urls, source_reference, triage, created_at')
        .eq('user_id', userId).order('created_at', { ascending: false }).limit(500),
      supabase.from('list_items').select('content, user_rating, lists(title)')
        .eq('user_id', userId).gte('user_rating', 4)
        .order('user_rating', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(3),
    ])
    if (projectsRes.error) return null
    const projects = (projectsRes.data ?? []) as ProjectRow[]
    // Notes filed under each project, sensitive ones left out; and the
    // newest photo among them.
    const material = new Map<string, number>()
    const image = new Map<string, string>()
    for (const m of (notesRes.error ? [] : notesRes.data ?? []) as Record<string, unknown>[]) {
      const pid = filedProjectId(m)
      if (!pid || isSensitive(`${m.title ?? ''} ${m.body ?? ''}`)) continue
      material.set(pid, (material.get(pid) ?? 0) + 1)
      const urls = Array.isArray(m.image_urls) ? m.image_urls.filter((u): u is string => typeof u === 'string' && !!u) : []
      if (urls.length && !image.has(pid)) image.set(pid, urls[0])
    }
    const pick = pickSpotlight(projects, now, material)
    if (!pick) return null

    const description = isAppSuggested(pick) ? '' : (pick.description ?? '').trim()
    const base: Spotlight = {
      id: pick.id,
      title: pick.title,
      description,
      image: image.get(pick.id) ?? null,
      collision: null,
      withProject: null,
    }

    const currentWeek = weekIndex(now)
    const meta = (pick.metadata && typeof pick.metadata === 'object' ? pick.metadata : {}) as Record<string, unknown>
    const cached = meta.spotlight_collision as CachedCollision | undefined
    if (cached && cached.week === currentWeek && typeof cached.text === 'string' && cached.text.trim()) {
      return {
        ...base,
        collision: cached.text.trim(),
        withProject: typeof cached.withProject === 'string' && cached.withProject.trim() ? cached.withProject.trim() : null,
      }
    }

    if (!withCollision) return base

    const liveProject =
      projects.find(p => p.id !== pick.id && p.state === 'live') ??
      projects.find(p => p.id !== pick.id && p.is_priority) ??
      null
    const tasteItems = (listItemsRes.error ? [] : listItemsRes.data ?? []) as TasteRow[]
    const tasteLines = tasteItems.map(formatTasteItem).filter(Boolean)

    if (!liveProject && tasteLines.length === 0) {
      return base
    }

    const withProject = liveProject?.title?.trim() || null
    const promptParts = [
      `Write a sharp 1-2 sentence Venn collision / provocation connecting this week's Building Block with what the user is actively making and/or their 4-5 star taste favourites.`,
      `Building Block: "${pick.title}"${description ? ` — ${description}` : ''}`,
      liveProject
        ? `Live Project: "${liveProject.title}"${liveProject.description?.trim() ? ` — ${liveProject.description.trim()}` : ''}`
        : null,
      tasteLines.length ? `4-5 Star Taste Favourites:\n- ${tasteLines.join('\n- ')}` : null,
      `Rules:\n- Concrete, surprising, asks a real question or flips an assumption.\n- 1-2 sentences max. Plain text only, no quotes, no preamble, no bullet points.\n${PLAIN_ENGLISH_RULES}`,
    ].filter(Boolean)

    try {
      const generated = (await generateText(promptParts.join('\n\n'), {
        model: MODELS.DEFAULT_CHAT,
        thinkingLevel: 'low',
        timeoutMs: 8000,
        maxTokens: 220,
        temperature: 0.8,
      })).trim()

      if (!generated) return base

      // Best-effort, non-blocking cache write.
      try {
        const nextMetadata = {
          ...meta,
          spotlight_collision: {
            week: currentWeek,
            text: generated,
            withProject,
          },
        }
        void Promise.resolve(
          supabase
            .from('projects')
            .update({ metadata: nextMetadata })
            .eq('id', pick.id)
            .eq('user_id', userId),
        ).catch(() => {})
      } catch {
        // Ignore DB write errors
      }

      return {
        ...base,
        collision: generated,
        withProject,
      }
    } catch {
      return base
    }
  } catch {
    return null
  }
}
