import React, { useState, useEffect, useRef } from 'react'
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Search, Brain, Layers, BookOpen, Loader2, Lightbulb, Mic } from 'lucide-react'
import { useToast } from '../components/ui/toast'
import { haptic } from '../utils/haptics'
import { SubtleBackground } from '../components/SubtleBackground'
import { EmptyState } from '../components/ui/empty-state'
import { VoiceSearch } from '../components/VoiceSearch'
import { readingDb } from '../lib/db'
import { useOfflineStore } from '../stores/useOfflineStore'
import { useProjectStore } from '../stores/useProjectStore'
import { handleInputFocus } from '../utils/keyboard'

interface SearchResult {
  type: 'memory' | 'project' | 'article' | 'suggestion'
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

interface SearchResponse {
  query: string
  answer?: string | null
  total: number
  results: SearchResult[]
  breakdown: {
    memories: number
    projects: number
    articles: number
    suggestions: number
  }
}

// Helper function for offline search
/** Same rule as the server's isQuestionQuery (api/memories.ts). */
function isQuestion(q: string): boolean {
  const t = q.trim()
  return t.endsWith('?') || /^(why|what|how|when|where|who|which|do i|did i|have i|am i|should i)\b/i.test(t)
}

async function searchOffline(searchQuery: string): Promise<SearchResponse> {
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

export function SearchPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const { addToast } = useToast()
  const projects = useProjectStore(s => s.projects)

  const starterQuestions = React.useMemo(() => {
    const active = projects.find(p => p.status === 'active' || p.metadata?.stage === 'active')
    const list: string[] = []
    if (active?.title) {
      list.push(`What links my notes to ${active.title}?`)
    }
    list.push('What have I been putting off?')
    list.push('What themes keep coming back?')
    return list.slice(0, 3)
  }, [projects])

  const [query, setQuery] = useState(searchParams.get('q') || '')
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState<SearchResponse | null>(null)
  const [activeFilter, setActiveFilter] = useState<'all' | 'memory' | 'project' | 'suggestion' | 'article'>('all')
  const [searchFocused, setSearchFocused] = useState(false)
  const [showVoiceSearch, setShowVoiceSearch] = useState(false)
  const debounceRef = useRef<NodeJS.Timeout | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  // A question's answer can land before or after its results.
  const answerRef = useRef<{ req: number; text: string } | null>(null)
  // Monotonic search id — only the most recent query's results may land, so a
  // slow earlier search can't overwrite a faster later one.
  const searchReqRef = useRef(0)
  const lastSearchedRef = useRef<string | null>(null)

  // Last few searches, per device, so the empty page isn't blank.
  const [recent, setRecent] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('recent-searches') || '[]') as string[] } catch { return [] }
  })
  const remember = (q: string) => {
    const next = [q, ...recent.filter(r => r !== q)].slice(0, 5)
    setRecent(next)
    try { localStorage.setItem('recent-searches', JSON.stringify(next)) } catch { /* private window */ }
  }

  // Handle ?similar=<id> parameter for "find similar" searches
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const similarId = params.get('similar')
    if (similarId) {
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      const myReq = ++searchReqRef.current
      setLoading(true)
      fetch(`/api/memories?similar=${encodeURIComponent(similarId)}`, { signal: controller.signal })
        .then(async r => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`)
          return r.json()
        })
        .then(data => {
          if (data?.results && searchReqRef.current === myReq) {
            setResults({
              query: `Similar to: ${data.source_title || 'memory'}`,
              total: data.total || data.results.length,
              results: data.results,
              breakdown: data.breakdown || {
                memories: data.results.filter((r: SearchResult) => r.type === 'memory').length,
                projects: data.results.filter((r: SearchResult) => r.type === 'project').length,
                articles: data.results.filter((r: SearchResult) => r.type === 'article').length,
                suggestions: 0
              }
            })
            setQuery(`Similar to: ${data.source_title || 'memory'}`)
          }
        })
        .catch(err => {
          if (err instanceof DOMException && err.name === 'AbortError') return
          if ((err as { name?: string })?.name === 'AbortError') return
          console.error('[SearchPage] Similar search failed:', err)
          addToast({
            title: 'Similar search failed',
            description: 'Could not find similar items.',
            variant: 'destructive'
          })
        })
        .finally(() => { if (searchReqRef.current === myReq) setLoading(false) })
    }
  }, [location.search])

  useEffect(() => () => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    abortRef.current?.abort()
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    // Skip if this is a similar search
    if (params.get('similar')) return

    const q = searchParams.get('q')?.trim() || ''
    if (q && q !== lastSearchedRef.current) {
      setQuery(q)
      performSearch(q)
    } else if (!q && lastSearchedRef.current !== null && !debounceRef.current) {
      lastSearchedRef.current = null
      setQuery('')
      setResults(null)
    }
  }, [searchParams])

  const performSearch = async (searchQuery: string) => {
    const trimmed = searchQuery.trim()
    if (!trimmed || trimmed.length < 2) {
      addToast({
        title: 'Invalid search',
        description: 'Please enter at least 2 characters',
        variant: 'destructive'
      })
      return
    }
    remember(trimmed)
    lastSearchedRef.current = trimmed

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    const myReq = ++searchReqRef.current
    setLoading(true)
    // Ignore this result if a newer search has since started.
    const isStale = () => searchReqRef.current !== myReq
    try {
      const { isOnline } = useOfflineStore.getState()

      if (!isOnline) {
        console.log('[SearchPage] Offline mode - performing local search.')
        const offlineResults = await searchOffline(searchQuery)
        if (isStale()) return
        setResults(offlineResults)
        haptic.light()
      } else {
        // What's already on the phone shows at once; the server's fuller,
        // meaning-based results replace it when they land.
        let serverDone = false
        const localPromise = searchOffline(searchQuery)
        localPromise
          .then(local => { if (!isStale() && !serverDone && local.total > 0) setResults(local) })
          .catch(() => { /* the server answer still comes */ })
        // A question's answer is its own request, so results never wait on it.
        const url = `/api/memories?q=${encodeURIComponent(searchQuery)}&semantic=true`
        if (isQuestion(searchQuery)) {
          fetch(url, { signal: controller.signal })
            .then(r => (r.ok ? r.json() : null))
            .then((full: SearchResponse | null) => {
              if (isStale() || !full?.answer) return
              answerRef.current = { req: myReq, text: full.answer }
              setResults(prev => (prev ? { ...prev, answer: full.answer } : full))
            })
            .catch(() => { /* results stand without an answer */ })
        }
        const timeoutId = setTimeout(() => controller.abort(new Error('Search timed out')), 12000)
        try {
          const response = await fetch(`${url}&no_answer=true`, { signal: controller.signal })
          clearTimeout(timeoutId)
          if (!response.ok) {
            throw new Error('Online search failed')
          }

          const data: SearchResponse = await response.json()
          const local = await localPromise.catch(() => null)
          serverDone = true
          if (isStale()) return

          // Merge local Taste (lists / listItems) matches so the Taste filter
          // works online as well as offline.
          const existingTasteKeys = new Set(
            data.results
              .filter(r => r.type === 'suggestion')
              .map(r => `${r.id}::${r.title}`)
          )
          const localTaste = (local?.results ?? []).filter(
            r => r.type === 'suggestion' && !existingTasteKeys.has(`${r.id}::${r.title}`)
          )
          const mergedResults = [...data.results, ...localTaste]
          const mergedBreakdown = {
            memories: data.breakdown?.memories ?? 0,
            projects: data.breakdown?.projects ?? 0,
            articles: data.breakdown?.articles ?? 0,
            suggestions: (data.breakdown?.suggestions ?? 0) + localTaste.length,
          }

          setResults({
            ...data,
            total: mergedResults.length,
            results: mergedResults,
            breakdown: mergedBreakdown,
            answer: answerRef.current?.req === myReq ? answerRef.current.text : null,
          })
          haptic.light()
        } catch (onlineError) {
          clearTimeout(timeoutId)
          if ((onlineError as { name?: string })?.name === 'AbortError') {
            return
          }
          serverDone = true
          console.error('[SearchPage] Online search failed, falling back to offline:', onlineError)
          if (isStale()) return
          const offlineResults = await searchOffline(searchQuery)
          if (isStale()) return
          setResults(offlineResults)
          haptic.light()
        }
      }
    } catch (error) {
      if ((error as { name?: string })?.name === 'AbortError') return
      console.error('Search error:', error)
      addToast({
        title: 'Search failed',
        description: 'Try again in a moment.',
        variant: 'destructive'
      })
    } finally {
      if (!isStale()) setLoading(false)
    }
  }

  const handleTextSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null }
    if (query.trim()) {
      setSearchParams({ q: query.trim() })
      performSearch(query.trim())
    }
  }

  // Debounced live search: fires 300ms after the user stops typing
  const handleQueryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setQuery(val)
    if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null }
    if (val.trim().length >= 2) {
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null
        setSearchParams({ q: val.trim() })
        performSearch(val.trim())
      }, 300)
    } else if (!val.trim()) {
      lastSearchedRef.current = null
      setResults(null)
    }
  }

  const handleVoiceSearch = (voiceQuery: string) => {
    if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null }
    setQuery(voiceQuery)
    setShowVoiceSearch(false)
    setSearchParams({ q: voiceQuery })
    performSearch(voiceQuery)
  }


  const navigateToResult = (result: SearchResult) => {
    haptic.light()
    switch (result.type) {
      case 'memory':
        navigate(`/memories?id=${result.id}`)
        break
      case 'project':
        navigate(`/projects/${result.id}`)
        break
      case 'article':
        navigate(`/reading/${result.id}`)
        break
      case 'suggestion':
        navigate(result.id ? `/lists/${result.id}` : '/lists')
        break
    }
  }

  const getResultIcon = (type: string) => {
    switch (type) {
      case 'memory':
        return <Brain className="h-4 w-4" style={{ color: 'var(--ink)' }} />
      case 'project':
        return <Layers className="h-4 w-4" style={{ color: 'var(--ink)' }} />
      case 'article':
        return <BookOpen className="h-4 w-4" style={{ color: 'var(--ink)' }} />
      case 'suggestion':
        return <Lightbulb className="h-4 w-4" style={{ color: 'var(--ink)' }} />
    }
  }

  const getResultBadgeColor = (type: string) => {
    switch (type) {
      case 'memory':
        return 'var(--lilac)'
      case 'project':
        return 'var(--mint)'
      case 'article':
        return 'var(--sky)'
      case 'suggestion':
        return 'var(--peach)'
      default:
        return 'var(--raised-2)'
    }
  }

  const filterPills: { id: 'all' | 'memory' | 'project' | 'suggestion' | 'article'; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'memory', label: 'Notes' },
    { id: 'project', label: 'Projects' },
    { id: 'suggestion', label: 'Taste' },
    { id: 'article', label: 'Reading' },
  ]

  const filteredResults = results
    ? activeFilter === 'all'
      ? results.results
      : results.results.filter(r => r.type === activeFilter)
    : []

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.1 }}
    >
      {/* Subtle Background Effect */}
      <SubtleBackground />

        {/* Dia-leaning search — single big soft input, page is mostly air */}
        <div className="min-h-screen page-bottom">
          <div className="max-w-2xl mx-auto px-4 sm:px-6">

            <header className="page-masthead">
              <div className="page-masthead-text">
                <h1 className="page-hero-sm mb-2">What are you looking for?</h1>
                <p className="meta-serif mb-10">
                  Thoughts, projects, articles — anything you've kept.
                </p>
              </div>
            </header>

            <form onSubmit={handleTextSearch} className="flex gap-2.5 mb-4">
              <div className="flex-1 relative">
                <Search
                  className="absolute left-5 top-1/2 transform -translate-y-1/2 h-5 w-5"
                  style={{ color: searchFocused ? 'var(--txt)' : 'var(--mut)' }}
                />
                <input
                  type="text"
                  // You opened the search page to type. Landing with the
                  // keyboard down and the cursor nowhere costs a tap every
                  // single time.
                  autoFocus
                  value={query}
                  onChange={handleQueryChange}
                  onFocus={(e) => { setSearchFocused(true); handleInputFocus(e) }}
                  onBlur={() => setSearchFocused(false)}
                  placeholder="Search…"
                  className="soft-input soft-input-lg pl-14 pr-5 h-14 w-full"
                  style={{
                    border: `1.5px solid ${searchFocused ? 'var(--ink)' : 'var(--edge-bold)'}`,
                    boxShadow: 'var(--shadow-offset)',
                    background: 'var(--brand-bg)',
                    color: 'var(--txt)',
                  }}
                />
              </div>
              {/* Voice search button — quiet round affordance */}
              <button
                type="button"
                onClick={() => setShowVoiceSearch(v => !v)}
                className="h-14 w-14 flex-shrink-0 rounded-2xl flex items-center justify-center transition-all active:translate-x-[1px] active:translate-y-[1px]"
                style={{
                  background: showVoiceSearch ? 'var(--peach)' : 'var(--raised)',
                  border: `1.5px solid ${showVoiceSearch ? 'var(--ink)' : 'var(--edge-bold)'}`,
                  boxShadow: 'var(--shadow-offset)',
                  color: showVoiceSearch ? 'var(--ink)' : 'var(--txt)',
                }}
                aria-label="Voice search"
              >
                <Mic className="h-5 w-5" />
              </button>
            </form>

            {/* Quick-filter pills */}
            <div className="flex flex-wrap gap-2 mb-6" role="group" aria-label="Filter results">
              {filterPills.map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  data-on={activeFilter === pill.id}
                  onClick={() => { haptic.light(); setActiveFilter(pill.id) }}
                  className="quiet-pill min-h-[36px] px-3.5"
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {/* Voice search panel */}
            <AnimatePresence>
              {showVoiceSearch && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2 }}
                  className="overflow-hidden mt-3"
                >
                  <VoiceSearch
                    onSearch={handleVoiceSearch}
                    onClose={() => setShowVoiceSearch(false)}
                    autoStart={true}
                  />
                </motion.div>
              )}
            </AnimatePresence>

          {/* Results */}
          {loading && (
            <div
              className="p-6 rounded-[14px]"
              style={{
                background: 'var(--raised)',
                border: '1.5px solid var(--edge-bold)',
                boxShadow: 'var(--shadow-offset)',
              }}
            >
              <div className="text-center py-16">
                <Loader2 className="h-10 w-10 animate-spin mx-auto mb-4" style={{ color: 'var(--txt)' }} />
                <p style={{ color: 'var(--mut)', fontFamily: 'var(--brand-font-reading)' }}>Searching…</p>
              </div>
            </div>
          )}

          {!loading && results && (
            <>
              {/* Results Summary */}
              <div
                className="p-5 rounded-[14px] mb-5"
                style={{
                  background: 'var(--raised)',
                  border: '1.5px solid var(--edge-bold)',
                  boxShadow: 'var(--shadow-offset)',
                }}
              >
                <h2 className="section-title mb-1.5" style={{ color: 'var(--txt)' }}>
                  {filteredResults.length} {filteredResults.length === 1 ? 'result' : 'results'} for &ldquo;{results.query}&rdquo;
                </h2>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm" style={{ color: 'var(--mut)' }}>
                  <span>{results.breakdown.memories} {results.breakdown.memories === 1 ? 'note' : 'notes'}</span>
                  <span>·</span>
                  <span>{results.breakdown.projects} {results.breakdown.projects === 1 ? 'project' : 'projects'}</span>
                  <span>·</span>
                  <span>{results.breakdown.articles} reading</span>
                  {results.breakdown.suggestions > 0 && (
                    <>
                      <span>·</span>
                      <span>{results.breakdown.suggestions} taste</span>
                    </>
                  )}
                </div>
              </div>

              {/* Results List */}
              {results.answer && (
                <div
                  className="mb-6 p-4 rounded-[14px]"
                  style={{
                    background: 'var(--butter)',
                    color: '#11152a',
                    border: '1.5px solid #11152a',
                    boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.22)',
                  }}
                >
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#343a63] mb-1.5">
                    From your archive
                  </p>
                  <p
                    className="text-[15px] leading-relaxed"
                    style={{ fontFamily: 'var(--brand-font-reading)' }}
                  >
                    {results.answer}
                  </p>
                </div>
              )}
              {filteredResults.length === 0 ? (
                <EmptyState
                  icon={Search}
                  title="No matches"
                  description={activeFilter === 'all' ? 'Try a different word, or tap the mic.' : 'Nothing in this filter. Try All, or a different word.'}
                  action={
                    activeFilter !== 'all' ? (
                      <button
                        type="button"
                        className="quiet-pill min-h-[40px] px-4"
                        onClick={() => setActiveFilter('all')}
                      >
                        Show all results
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="quiet-pill min-h-[40px] px-4"
                        onClick={() => {
                          if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null }
                          lastSearchedRef.current = null
                          setQuery('')
                          setResults(null)
                          setSearchParams({})
                        }}
                      >
                        Clear search
                      </button>
                    )
                  }
                />
              ) : (
                <div className="space-y-3.5">
                  {filteredResults.map((result, index) => (
                    <motion.div
                      key={`${result.type}-${result.id}-${index}`}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: Math.min(index * 0.04, 0.24) }}
                      role="button"
                      tabIndex={0}
                      onClick={() => navigateToResult(result)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          navigateToResult(result)
                        }
                      }}
                      className="p-4 sm:p-5 rounded-[14px] cursor-pointer transition-transform active:translate-x-[1px] active:translate-y-[1px]"
                      style={{
                        background: 'var(--raised)',
                        border: '1.5px solid var(--edge-bold)',
                        boxShadow: 'var(--shadow-offset)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          {/* Type Badge */}
                          <div className="flex items-center gap-2 mb-2">
                            <span
                              className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] px-2.5 py-0.5 rounded-full"
                              style={{
                                backgroundColor: getResultBadgeColor(result.type),
                                color: 'var(--ink)',
                                border: '1px solid var(--ink)',
                              }}
                            >
                              {getResultIcon(result.type)}
                              {result.type === 'memory' ? 'note' : result.type === 'suggestion' ? 'taste' : result.type}
                            </span>
                          </div>

                          {/* Title */}
                          <h3 className="text-base sm:text-lg font-bold mb-1.5 line-clamp-2" style={{ color: 'var(--txt)' }}>
                            {result.title}
                          </h3>

                          {/* Literata snippet */}
                          {(result.body || result.description) && (
                            <p
                              className="text-[15px] leading-relaxed line-clamp-2 mb-2.5"
                              style={{
                                fontFamily: 'var(--brand-font-reading)',
                                color: 'var(--brand-text-secondary)',
                              }}
                            >
                              {result.body || result.description}
                            </p>
                          )}

                          {/* Tags */}
                          {result.tags && result.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {result.tags.slice(0, 3).map((tag, i) => (
                                <span
                                  key={i}
                                  className="text-xs font-medium px-2 py-0.5 rounded-full"
                                  style={{
                                    backgroundColor: 'var(--raised-2)',
                                    color: 'var(--mut)',
                                    border: '1px solid var(--edge)',
                                  }}
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Tactile → affordance */}
                        <span
                          className="flex-shrink-0 text-[18px] font-bold mt-1"
                          style={{ color: 'var(--txt)' }}
                          aria-hidden
                        >
                          →
                        </span>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </>
          )}

          {!loading && !results && !query && (
            <div className="pt-6 space-y-6">
              <div>
                <p className="eyebrow mb-2">Ask your archive</p>
                <div className="flex flex-wrap gap-2">
                  {starterQuestions.map(q => (
                    <button
                      key={q}
                      type="button"
                      className="quiet-pill min-h-[40px] py-2 text-left"
                      onClick={() => {
                        haptic.light()
                        setQuery(q)
                        setSearchParams({ q })
                        performSearch(q)
                      }}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              {recent.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="eyebrow">Recent</p>
                    <button
                      type="button"
                      className="text-[13px] min-h-[40px] px-2"
                      style={{ color: 'var(--brand-text-muted)' }}
                      onClick={() => { setRecent([]); try { localStorage.removeItem('recent-searches') } catch { /* private window */ } }}
                    >
                      Clear
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {recent.map(r => (
                      <button
                        key={r}
                        type="button"
                        className="quiet-pill min-h-[40px] py-2"
                        onClick={() => { setQuery(r); setSearchParams({ q: r }); performSearch(r) }}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {!loading && !results && query && (
            <EmptyState
              icon={Search}
              title="Search your stuff"
              description="Type a query or tap the mic."
            />
          )}
        </div>
      </div>
    </motion.div>
  )
}
