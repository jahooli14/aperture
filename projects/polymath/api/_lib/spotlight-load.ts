/**
 * This week's spotlight, read from the database: the pick (spotlight.ts),
 * its own words, and a photo from a note filed under it if there is one.
 * One reader for both the home card (`utilities?resource=spotlight`) and
 * the daily draft, so the two always agree. A garnish: any failure is null.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { pickSpotlight, type SpotlightCandidate } from './spotlight.js'
import { filedProjectId, isAppSuggested } from './mull-corpus.js'
import { isSensitive } from './sensitive.js'

export interface Spotlight {
  id: string
  title: string
  /** Their own words for it; empty when the app wrote the description. */
  description: string
  image: string | null
}

export async function loadSpotlight(supabase: SupabaseClient, userId: string, now = new Date()): Promise<Spotlight | null> {
  try {
    const [projectsRes, notesRes] = await Promise.all([
      supabase.from('projects').select('id, title, description, status, state, created_at, metadata')
        .eq('user_id', userId).order('created_at', { ascending: false }).limit(500),
      supabase.from('memories').select('id, title, body, image_urls, source_reference, triage, created_at')
        .eq('user_id', userId).order('created_at', { ascending: false }).limit(500),
    ])
    if (projectsRes.error) return null
    const projects = (projectsRes.data ?? []) as (SpotlightCandidate & { description?: string | null })[]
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
    return {
      id: pick.id,
      title: pick.title,
      description: isAppSuggested(pick) ? '' : (pick.description ?? '').trim(),
      image: image.get(pick.id) ?? null,
    }
  } catch {
    return null
  }
}
