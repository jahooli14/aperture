/**
 * Optional per-month titles and theme overrides for a story's Doors calendar.
 *
 * Degrades cleanly when migration 0005_month_themes.sql hasn't been run yet:
 * reads return an empty list with `storage_ready: false` so automatic seasonal
 * themes still work without breaking anything.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { getSupabaseClient } from './supabase.js'
import { cleanText, fail } from './http.js'
import { loadStory } from './stories.js'

type Client = ReturnType<typeof getSupabaseClient>

const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/
const VALID_THEMES = new Set(['advent', 'winter', 'spring', 'summer', 'autumn', 'classic'])

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  return error.code === '42P01' || error.code === 'PGRST205' || /story_months/i.test(error.message ?? '')
}

export async function listStoryMonths(
  res: VercelResponse,
  supabase: Client,
  userId: string,
  storyId: string
) {
  const loaded = await loadStory(supabase, storyId)
  if (!loaded) return fail(res, 404, 'Story not found')
  if (!loaded.members.some((m) => m.user_id === userId)) {
    return fail(res, 403, "You're not in this story")
  }

  const { data, error } = await supabase
    .from('story_months')
    .select('month_key, title, theme')
    .eq('story_id', storyId)
    .order('month_key')

  if (error) {
    if (isMissingTable(error)) return res.status(200).json({ months: [], storage_ready: false })
    throw error
  }

  return res.status(200).json({ months: data ?? [], storage_ready: true })
}

export async function upsertStoryMonth(
  req: VercelRequest,
  res: VercelResponse,
  supabase: Client,
  userId: string,
  storyId: string
) {
  const loaded = await loadStory(supabase, storyId)
  if (!loaded) return fail(res, 404, 'Story not found')
  if (!loaded.members.some((m) => m.user_id === userId)) {
    return fail(res, 403, "You're not in this story")
  }

  const monthKey = typeof req.body?.month_key === 'string' ? req.body.month_key.trim() : ''
  if (!MONTH_KEY_RE.test(monthKey)) return fail(res, 400, 'Month must be YYYY-MM')

  const title = req.body?.title ? cleanText(req.body.title, 80) : null
  const rawTheme = typeof req.body?.theme === 'string' ? req.body.theme.trim() : ''
  const theme = rawTheme ? rawTheme : null
  if (theme && !VALID_THEMES.has(theme)) return fail(res, 400, 'Unknown theme')

  if (!title && !theme) {
    const { error } = await supabase
      .from('story_months')
      .delete()
      .eq('story_id', storyId)
      .eq('month_key', monthKey)
    if (error) {
      if (isMissingTable(error)) return fail(res, 503, 'Run migration 0005_month_themes.sql to save custom themes')
      throw error
    }
    return res.status(200).json({ month: { month_key: monthKey, title: null, theme: null } })
  }

  const { data, error } = await supabase
    .from('story_months')
    .upsert(
      {
        story_id: storyId,
        month_key: monthKey,
        title,
        theme,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'story_id,month_key' }
    )
    .select('month_key, title, theme')
    .single()

  if (error) {
    if (isMissingTable(error)) return fail(res, 503, 'Run migration 0005_month_themes.sql to save custom themes')
    throw error
  }

  return res.status(200).json({ month: data })
}
