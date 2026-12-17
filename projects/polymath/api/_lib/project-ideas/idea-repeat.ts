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
 *
 * A "not for me" rules out the whole well, not just the wording (13 Dec
 * 2026). The night after this shipped, "Logic Pro track two export" got
 * through at 0.82: the sixth second-track idea in a week, after five
 * second-track ideas were turned down. Against the ten rejected ideas, a
 * 0.78 bar caught 15 of the last 30 days' ideas, every one a real repeat
 * (track two, vocal over a beat, paradox notes) and nothing different;
 * distinct rejected ideas sit 0.70-0.76 from each other.
 *
 * An idea that IS one of their projects is a repeat too (17 Dec 2026). The
 * nightly pass offered "Paradox notes: five sentences tonight" while a
 * project of exactly that name sat on their list: an idea they built is
 * older than 90 days, so the window above never saw it. Every project they
 * have counts, at the same-idea bar.
 */

import { batchGenerateEmbeddings, cosineSimilarity } from '../gemini-embeddings.js'
import type { getSupabaseClient } from '../supabase.js'

/** At or above this, it's the same idea. See the header. */
export const SAME_IDEA_SIM = 0.86
/** Against an idea they turned down, this close is the same well. See the header. */
export const REJECTED_WELL_SIM = 0.78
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

/** Pure: their projects, read as ideas already had (any age, any status). */
export function projectsAsPast(rows: { title: string | null; description: string | null }[]): PastIdea[] {
  return rows.filter(r => r.title && r.title.trim()).map(r => ({
    title: r.title, pitch: r.description ? r.description.slice(0, 400) : null, status: 'project', generated_at: new Date(0).toISOString(),
  }))
}

/** Pure: how close a new idea may get to this past one. */
export function barFor(past: Pick<PastIdea, 'status'>): number {
  return past.status === 'rejected' ? REJECTED_WELL_SIM : SAME_IDEA_SIM
}

export interface RepeatCheck<T> {
  kept: T[]
  dropped: { title: string; like: string; sim: number }[]
}

/** Pure: keep each new idea unless it clears some past idea's bar. */
export function splitRepeats<T extends NewIdea>(
  ideas: T[], newVecs: number[][], past: Pick<PastIdea, 'title' | 'status'>[], pastVecs: number[][],
): RepeatCheck<T> {
  const kept: T[] = []
  const dropped: RepeatCheck<T>['dropped'] = []
  ideas.forEach((idea, i) => {
    let like = ''
    let best = 0
    for (let j = 0; j < past.length; j++) {
      const sim = cosineSimilarity(newVecs[i], pastVecs[j])
      if (sim >= barFor(past[j]) && sim > best) { best = sim; like = past[j].title ?? '' }
    }
    if (best > 0) dropped.push({ title: idea.title, like, sim: best })
    else kept.push(idea)
  })
  return { kept, dropped }
}

/** The batch endpoint takes at most 100 texts a request. */
const EMBED_BATCH = 100

async function embedAll(texts: string[]): Promise<number[][]> {
  const chunks: string[][] = []
  for (let i = 0; i < texts.length; i += EMBED_BATCH) chunks.push(texts.slice(i, i + EMBED_BATCH))
  return (await Promise.all(chunks.map(c => batchGenerateEmbeddings(c)))).flat()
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
    const [{ data, error }, projectsRes] = await Promise.all([
      supabase
        .from('project_ideas')
        .select('title, pitch, status, generated_at')
        .eq('user_id', userId)
        .gte('generated_at', since)
        .order('generated_at', { ascending: false })
        .limit(200),
      supabase.from('projects').select('title, description').eq('user_id', userId).limit(300),
    ])
    if (error) throw error
    const past = [
      ...pastToCheck((data ?? []) as PastIdea[]),
      ...projectsAsPast((projectsRes.data ?? []) as { title: string | null; description: string | null }[]),
    ]
    if (!past.length) return { kept: ideas, dropped: [] }

    const vecs = await embedAll([...ideas.map(ideaText), ...past.map(ideaText)])
    return splitRepeats(ideas, vecs.slice(0, ideas.length), past, vecs.slice(ideas.length))
  } catch (e) {
    console.warn('[project-ideas] repeat check skipped:', e instanceof Error ? e.message : e)
    return { kept: ideas, dropped: [] }
  }
}
