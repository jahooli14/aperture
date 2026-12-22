import React, { useState, useEffect, useRef } from 'react'
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Search, Mic } from 'lucide-react'
import { haptic } from '../utils/haptics'
import { SubtleBackground } from '../components/SubtleBackground'
import { VoiceSearch } from '../components/VoiceSearch'
import { SearchAnswer, SearchResultList, SearchSkeleton } from '../components/search/SearchResultList'
import { SearchStarter } from '../components/search/SearchStarter'
import { useProjectStore } from '../stores/useProjectStore'
import { useSearchEngine } from '../hooks/useSearchEngine'
import { handleInputFocus } from '../utils/keyboard'
import type { SearchResult } from '../lib/searchOffline'

type Filter = 'all' | 'memory' | 'project' | 'suggestion' | 'article' | 'episode'

const FILTER_PILLS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'memory', label: 'Notes' },
  { id: 'project', label: 'Projects' },
  { id: 'episode', label: 'Podcast' },
  { id: 'suggestion', label: 'Taste' },
  { id: 'article', label: 'Reading' },
]

export function SearchPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const projects = useProjectStore(s => s.projects)
  const { loading, results, performSearch, runSimilar, clear, lastSearchedRef } = useSearchEngine()

  const starterQuestions = React.useMemo(() => {
    const active = projects.find(p => p.status === 'active' || p.metadata?.stage === 'active')
    const list: string[] = []
    if (active?.title) list.push(`What links my notes to ${active.title}?`)
    list.push('What have I been putting off?')
    list.push('What themes keep coming back?')
    return list.slice(0, 3)
  }, [projects])

  const [query, setQuery] = useState(searchParams.get('q') || '')
  const [activeFilter, setActiveFilter] = useState<Filter>('all')
  const [searchFocused, setSearchFocused] = useState(false)
  const [showVoiceSearch, setShowVoiceSearch] = useState(false)
  const debounceRef = useRef<NodeJS.Timeout | null>(null)

  // Last few searches, per device, so the empty page isn't blank.
  const [recent, setRecent] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('recent-searches') || '[]') as string[] } catch { return [] }
  })
  const remember = (q: string) => {
    const next = [q, ...recent.filter(r => r !== q)].slice(0, 5)
    setRecent(next)
    try { localStorage.setItem('recent-searches', JSON.stringify(next)) } catch { /* private window */ }
  }
  const search = (q: string) => performSearch(q, remember)
  const stopDebounce = () => { if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null } }

  // ?similar=<id> is "find similar" for one note.
  useEffect(() => {
    const similarId = new URLSearchParams(location.search).get('similar')
    if (similarId) runSimilar(similarId, setQuery)
  }, [location.search])

  useEffect(() => () => stopDebounce(), [])

  useEffect(() => {
    if (new URLSearchParams(location.search).get('similar')) return
    const q = searchParams.get('q')?.trim() || ''
    if (q && q !== lastSearchedRef.current) {
      setQuery(q)
      void search(q)
    } else if (!q && lastSearchedRef.current !== null && !debounceRef.current) {
      setQuery('')
      clear()
    }
  }, [searchParams])

  const runNow = (q: string) => { stopDebounce(); setQuery(q); setSearchParams({ q }); void search(q) }

  const handleTextSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (query.trim()) runNow(query.trim())
  }

  // Live search: fires 300ms after the user stops typing
  const handleQueryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setQuery(val)
    stopDebounce()
    if (val.trim().length >= 2) {
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null
        setSearchParams({ q: val.trim() })
        void search(val.trim())
      }, 300)
    } else if (!val.trim()) {
      clear()
    }
  }

  const handleVoiceSearch = (voiceQuery: string) => {
    setShowVoiceSearch(false)
    runNow(voiceQuery)
  }

  const navigateToResult = (result: SearchResult) => {
    haptic.light()
    switch (result.type) {
      case 'memory': navigate(`/memories?id=${result.id}`); break
      case 'project': navigate(`/projects/${result.id}`); break
      case 'article': navigate(`/reading/${result.id}`); break
      case 'suggestion': navigate(result.id ? `/lists/${result.id}` : '/lists'); break
      case 'episode': navigate(`/podcast?episode=${encodeURIComponent(result.id)}`); break
    }
  }

  // Only offer a filter for kinds that came back, and only when there is a choice.
  const kindsFound = new Set(results?.results.map(r => r.type) ?? [])
  const shownPills = FILTER_PILLS.filter(p => p.id === 'all' || kindsFound.has(p.id))
  const filteredResults = results
    ? activeFilter === 'all' ? results.results : results.results.filter(r => r.type === activeFilter)
    : []

  const emptyAction = activeFilter !== 'all'
    ? { text: 'Nothing in this filter. Try All, or a different word.', actionLabel: 'Show all results', onAction: () => setActiveFilter('all') }
    : {
        text: 'Try a different word, or tap the mic.',
        actionLabel: 'Clear search',
        onAction: () => { stopDebounce(); setQuery(''); clear(); setSearchParams({}) },
      }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.1 }}>
      <SubtleBackground />
      <div className="max-w-2xl mx-auto px-4 sm:px-6">
        <form onSubmit={handleTextSearch} className="flex gap-2 mb-4 pt-4">
          <div className="flex-1 relative">
            <Search
              className="absolute left-5 top-1/2 transform -translate-y-1/2 h-5 w-5"
              style={{ color: searchFocused ? 'var(--txt)' : 'var(--mut)' }}
            />
            <input
              type="text"
              // You opened the search page to type; landing with the keyboard
              // down costs a tap every single time.
              autoFocus
              value={query}
              onChange={handleQueryChange}
              onFocus={(e) => { setSearchFocused(true); handleInputFocus(e) }}
              onBlur={() => setSearchFocused(false)}
              placeholder="Notes, projects, episodes, reading…"
              className="soft-input soft-input-lg pl-14 pr-5 h-14 w-full"
              style={{
                border: `1.5px solid ${searchFocused ? 'var(--ink)' : 'var(--edge-bold)'}`,
                background: 'var(--brand-bg)',
                color: 'var(--txt)',
              }}
            />
          </div>
          <button
            type="button"
            onClick={() => setShowVoiceSearch(v => !v)}
            className="h-14 w-14 flex-shrink-0 rounded-2xl flex items-center justify-center"
            style={{
              background: showVoiceSearch ? 'var(--peach)' : 'transparent',
              border: `1.5px solid ${showVoiceSearch ? 'var(--ink)' : 'var(--edge-bold)'}`,
              color: showVoiceSearch ? 'var(--ink)' : 'var(--txt)',
            }}
            aria-label="Voice search"
          >
            <Mic className="h-5 w-5" />
          </button>
        </form>

        {/* Filters only once there is something to filter */}
        {!loading && results && shownPills.length > 2 && (
          <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label="Filter results">
            {shownPills.map((pill) => (
              <button
                key={pill.id}
                type="button"
                data-on={activeFilter === pill.id}
                onClick={() => { haptic.light(); setActiveFilter(pill.id) }}
                className="quiet-pill min-h-[40px] px-3.5"
              >
                {pill.label}
              </button>
            ))}
          </div>
        )}

        <AnimatePresence>
          {showVoiceSearch && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden mt-3"
            >
              <VoiceSearch onSearch={handleVoiceSearch} onClose={() => setShowVoiceSearch(false)} autoStart={true} />
            </motion.div>
          )}
        </AnimatePresence>

        {loading && <SearchSkeleton />}

        {!loading && results && (
          <>
            {results.answer && <SearchAnswer text={results.answer} />}
            <SearchResultList results={filteredResults} onOpen={navigateToResult} empty={emptyAction} />
          </>
        )}

        {!loading && !results && !query && (
          <SearchStarter
            questions={starterQuestions}
            recent={recent}
            onPick={runNow}
            onClearRecent={() => { setRecent([]); try { localStorage.removeItem('recent-searches') } catch { /* private window */ } }}
          />
        )}
      </div>
    </motion.div>
  )
}
