/**
 * What counts as "Saved to read" and "Good" on Taste. Pure.
 *
 * Saved to read: something you chose to keep and haven't answered yet.
 * An article from a feed you never opened (old rows tagged `rss`, still
 * unread) was never chosen, so it isn't here. Good: the ones voted good.
 */

import type { Article } from '../types/reading'

type Row = Pick<Article, 'status' | 'resonance' | 'tags' | 'created_at'>

export function isSavedToRead(a: Row): boolean {
  if (a.status === 'archived' || a.resonance) return false
  const fromFeed = a.tags?.includes('rss') || a.tags?.includes('auto-imported')
  return !(fromFeed && a.status === 'unread')
}

export function isGood(a: Pick<Article, 'resonance'>): boolean {
  return a.resonance === 'good'
}

export function savedToRead<T extends Row>(articles: T[]): T[] {
  return articles.filter(isSavedToRead).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
}

export function hostOf(url: string, fallback?: string | null): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return fallback ?? ''
  }
}

/** "longreads.com · 6 min", or "Saved 26 Nov" when there is nothing to say about it yet. */
export function readMeta(a: Pick<Article, 'url' | 'source' | 'read_time_minutes' | 'created_at'>): string {
  const bits = [a.source || hostOf(a.url), a.read_time_minutes ? `${a.read_time_minutes} min` : ''].filter(Boolean)
  if (bits.length > 0) return bits.join(' · ')
  return `Saved ${new Date(a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
}
