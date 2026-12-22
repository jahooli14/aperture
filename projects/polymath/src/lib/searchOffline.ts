import { readingDb } from './db'
import type { VennEpisode } from './vennPodcast'

export interface SearchResult {
  type: 'memory' | 'project' | 'article' | 'suggestion' | 'episode'
  id: string
  title: string
  body?: string
  description?: string
  url?: string
  score: number
  created_at: string
  entities?: any
  tags?: string[]
  status?: string
}

export interface SearchResponse {
  query: string
  answer?: string | null
  total: number
  results: SearchResult[]
  breakdown: {
    memories: number
    projects: number
    articles: number
    suggestions: number
    episodes?: number
  }
}

/**
 * Pure client-side matcher for ready Venn Podcast episodes across title,
 * summary, closing question, outside lens, threads, and transcript turns.
 */
export function searchEpisodes(episodes: VennEpisode[], searchQuery: string): SearchResult[] {
  const q = searchQuery.trim().toLowerCase()
  if (q.length < 2) return []
  const tokens = q.split(/\s+/).filter(Boolean)

  const matches: SearchResult[] = []
  for (const ep of episodes) {
    if (ep.status !== 'ready') continue
    const title = ep.title?.trim() || 'Untitled episode'
    const summary = ep.summary?.trim() || ''
    const carry = ep.carry?.trim() || ''
    const lens = ep.outside_lens?.trim() || ''
    const threads = (ep.threads ?? []).join(' ')
    const turns = ep.script?.turns ?? []
    const transcriptText = turns.map(t => t.line).join(' ')

    const primaryHaystack = `${title} ${summary} ${carry} ${lens} ${threads}`.toLowerCase()
    const fullHaystack = `${primaryHaystack} ${transcriptText.toLowerCase()}`

    if (!tokens.every(tok => fullHaystack.includes(tok))) continue

    const matchedPrimary = tokens.every(tok => primaryHaystack.includes(tok))
    let snippet = summary || carry || lens
    if (!matchedPrimary) {
      const hitTurn = turns.find(t => {
        const lower = t.line.toLowerCase()
        return tokens.some(tok => lower.includes(tok))
      })
      if (hitTurn) {
        const who = hitTurn.speaker?.trim() || hitTurn.who?.trim()
        snippet = who ? `${who}: ${hitTurn.line}` : hitTurn.line
      }
    }

    matches.push({
      type: 'episode',
      id: ep.id,
      title,
      description: snippet,
      score: matchedPrimary ? 0.92 : 0.78,
      created_at: ep.created_at,
    })
  }

  return matches.sort((a, b) => b.score - a.score || Date.parse(b.created_at) - Date.parse(a.created_at))
}

/** Same rule as the server's isQuestionQuery (api/memories.ts). */
export function isQuestion(q: string): boolean {
  const t = q.trim()
  return t.endsWith('?') || /^(why|what|how|when|where|who|which|do i|did i|have i|am i|should i)\b/i.test(t)
}

export async function searchOffline(searchQuery: string): Promise<SearchResponse> {
  const lowerCaseQuery = searchQuery.toLowerCase()
  const now = new Date().toISOString()

  const [memories, projects, articles, lists, listItems] = await Promise.all([
    readingDb.memories.toArray(),
    readingDb.projects.toArray(),
    readingDb.articles.toArray(),
    readingDb.lists.toArray(),
    readingDb.listItems.toArray(),
  ])

  const filteredMemories = memories
    .filter(m => (m.title ?? '').toLowerCase().includes(lowerCaseQuery) || (m.body ?? '').toLowerCase().includes(lowerCaseQuery))
    .map(m => ({
      type: 'memory' as const,
      id: m.id,
      title: m.title,
      body: m.body,
      score: 1, // Placeholder
      created_at: m.created_at || now,
    }))

  const filteredProjects = projects
    .filter(p => (p.title ?? '').toLowerCase().includes(lowerCaseQuery) || (p.description && p.description.toLowerCase().includes(lowerCaseQuery)))
    .map(p => ({
      type: 'project' as const,
      id: p.id,
      title: p.title,
      description: p.description || '',
      score: 1, // Placeholder
      created_at: p.created_at || now,
    }))

  const filteredArticles = articles
    .filter(a => (a.title ?? '').toLowerCase().includes(lowerCaseQuery) || (a.content && a.content.toLowerCase().includes(lowerCaseQuery)) || (a.excerpt && a.excerpt.toLowerCase().includes(lowerCaseQuery)))
    .map(a => ({
      type: 'article' as const,
      id: a.id,
      title: a.title,
      body: a.content || a.excerpt || '',
      url: a.url,
      score: 1, // Placeholder
      created_at: a.created_at || now,
    }))

  const filteredLists = lists
    .filter(l => (l.title ?? '').toLowerCase().includes(lowerCaseQuery) || (l.description ?? '').toLowerCase().includes(lowerCaseQuery))
    .map(l => ({
      type: 'suggestion' as const,
      id: l.id,
      title: l.title,
      description: l.description || 'Taste shelf',
      score: 1,
      created_at: l.created_at || now,
    }))

  const filteredListItems = listItems
    .filter(li => (li.content ?? '').toLowerCase().includes(lowerCaseQuery))
    .map(li => ({
      type: 'suggestion' as const,
      id: li.list_id || li.id,
      title: li.content,
      description: 'Saved on a shelf',
      score: 1,
      created_at: li.created_at || now,
    }))

  const allResults = [...filteredMemories, ...filteredProjects, ...filteredArticles, ...filteredLists, ...filteredListItems];

  // Sort by created_at descending (most recent first)
  allResults.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  return {
    query: searchQuery,
    total: allResults.length,
    results: allResults as SearchResult[],
    breakdown: {
      memories: filteredMemories.length,
      projects: filteredProjects.length,
      articles: filteredArticles.length,
      suggestions: filteredLists.length + filteredListItems.length,
    },
  }
}
