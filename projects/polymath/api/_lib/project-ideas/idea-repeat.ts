/**
 * The same project idea, suggested again in new words.
 *
 * Measured 12 Dec 2026 on the owner's 93 ideas from 90 days: "Logic Pro
 * drum loop batch" was suggested 15 times (once after a "not for me"), and
 * some version of "a vocal take over track two" about fifteen times in 30
 * days ("Spoken word over track two", "Drop vocal take over beat", "Voice
 * note beat over track two"...). The prompt already lists the last 14 days'
 * titles; the model rewords them and carries on. So it is checked in code.
 *
 * Word overlap couldn't tell them apart (the same title scored 0.44 to 0.93
 * against itself, because the pitch is reworded every time). Embeddings of
 * title + pitch could: rewordings of one idea scored 0.86-0.99, different
 * ideas mostly under 0.85 ("Paint the second wood block" vs "Build a wooden
 * chess board" 0.63). Measured in the app's one vector space (CORPUS_TASK).
 */

import { batchGenerateEmbeddings, cosineSimilarity } from '../gemini-embeddings.js'
import type { getSupabaseClient } from '../supabase.js'

/** At or above this, it's the same idea. See the header. */
export const SAME_IDEA_SIM = 0.86
/** Any idea suggested in this window counts, whatever happened to it. */
export const REPEAT_WINDOW_DAYS = 90
/** One they said "not for me" to counts for longer. */
export const REJECTED_WINDOW_DAYS = 180

export interface PastIdea { title: string | null; pitch: string | null; status: string | null; generated_at: string }
export interface NewIdea { title: string; pitch?: string | null }

/** The text an idea is compared on. */
export function ideaText(idea: { title?: string | null; pitch?: string | null }): string {
  return `${(idea.title ?? '').trim()}. ${(idea.pitch ?? '').trim()}`.trim()
}

/** Pure: which past ideas still count as "already suggested". */
export function pastToCheck(rows: PastIdea[], now: number = Date.now()): PastIdea[] {
  return rows.filter(r => {
    if (!r.title) return false
    const ageDays = (now - Date.parse(r.generated_at)) / 86_400_000
    if (!(ageDays >= 0)) return false
    return ageDays <= (r.status === 'rejected' ? REJECTED_WINDOW_DAYS : REPEAT_WINDOW_DAYS)
  })
}

/** Pure: for each new vector, the closest past one and how close. */
export function closestPast(newVecs: number[][], pastVecs: number[][]): { index: number; sim: number }[] {
  return newVecs.map(v => {
    let index = -1
    let sim = 0
    pastVecs.forEach((p, i) => {
      const s = cosineSimilarity(v, p)
      if (s > sim) { sim = s; index = i }
    })
    return { index, sim }
  })
}

export interface RepeatCheck<T> {
  kept: T[]
  dropped: { title: string; like: string; sim: number }[]
}

/**
 * Drop any new idea that repeats one already suggested. Any failure (no
 * history, embedding error) keeps everything: a check that can't run
 * should not empty the button.
 */
export async function dropRepeatedIdeas<T extends NewIdea>(
  supabase: ReturnType<typeof getSupabaseClient>, userId: string, ideas: T[],
): Promise<RepeatCheck<T>> {
  if (!ideas.length) return { kept: ideas, dropped: [] }
  try {
    const since = new Date(Date.now() - REJECTED_WINDOW_DAYS * 86_400_000).toISOString()
    const { data, error } = await supabase
      .from('project_ideas')
      .select('title, pitch, status, generated_at')
      .eq('user_id', userId)
      .gte('generated_at', since)
      .order('generated_at', { ascending: false })
      .limit(200)
    if (error) throw error
    const past = pastToCheck((data ?? []) as PastIdea[])
    if (!past.length) return { kept: ideas, dropped: [] }

    const vecs = await batchGenerateEmbeddings([...ideas.map(ideaText), ...past.map(ideaText)])
    const near = closestPast(vecs.slice(0, ideas.length), vecs.slice(ideas.length))
    const kept: T[] = []
    const dropped: RepeatCheck<T>['dropped'] = []
    ideas.forEach((idea, i) => {
      const { index, sim } = near[i]
      if (index >= 0 && sim >= SAME_IDEA_SIM) dropped.push({ title: idea.title, like: past[index].title ?? '', sim })
      else kept.push(idea)
    })
    return { kept, dropped }
  } catch (e) {
    console.warn('[project-ideas] repeat check skipped:', e instanceof Error ? e.message : e)
    return { kept: ideas, dropped: [] }
  }
}
