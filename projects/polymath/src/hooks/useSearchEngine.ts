/**
 * Runs searches for the Search page: what's on the phone shows at once, the
 * server's meaning-based results replace it, a question's answer is its own
 * request, and only the newest search may land.
 */
import { useEffect, useRef, useState } from 'react'
import { useToast } from '../components/ui/toast'
import { haptic } from '../utils/haptics'
import { useOfflineStore } from '../stores/useOfflineStore'
import { isQuestion, searchOffline, type SearchResponse, type SearchResult } from '../lib/searchOffline'

const isAbort = (e: unknown) =>
  (e instanceof DOMException && e.name === 'AbortError') || (e as { name?: string })?.name === 'AbortError'

export function useSearchEngine() {
  const { addToast } = useToast()
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState<SearchResponse | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  // A question's answer can land before or after its results.
  const answerRef = useRef<{ req: number; text: string } | null>(null)
  // Only the most recent query's results may land.
  const searchReqRef = useRef(0)
  const lastSearchedRef = useRef<string | null>(null)

  useEffect(() => () => { abortRef.current?.abort() }, [])

  /** "Find similar" for one note. Returns the title shown in the box. */
  const runSimilar = (similarId: string, onTitle: (t: string) => void) => {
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
          const label = `Similar to: ${data.source_title || 'memory'}`
          const count = (t: string) => data.results.filter((r: SearchResult) => r.type === t).length
          setResults({
            query: label,
            total: data.total || data.results.length,
            results: data.results,
            breakdown: data.breakdown || {
              memories: count('memory'), projects: count('project'), articles: count('article'), suggestions: 0,
            },
          })
          onTitle(label)
        }
      })
      .catch(err => {
        if (isAbort(err)) return
        console.error('[SearchPage] Similar search failed:', err)
        addToast({ title: 'Similar search failed', description: 'Could not find similar items.', variant: 'destructive' })
      })
      .finally(() => { if (searchReqRef.current === myReq) setLoading(false) })
  }

  const clear = () => { lastSearchedRef.current = null; setResults(null) }

  const performSearch = async (searchQuery: string, remember: (q: string) => void) => {
    const trimmed = searchQuery.trim()
    if (!trimmed || trimmed.length < 2) {
      addToast({ title: 'Invalid search', description: 'Please enter at least 2 characters', variant: 'destructive' })
      return
    }
    remember(trimmed)
    lastSearchedRef.current = trimmed

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    const myReq = ++searchReqRef.current
    setLoading(true)
    const isStale = () => searchReqRef.current !== myReq
    try {
      const { isOnline } = useOfflineStore.getState()

      if (!isOnline) {
        const offlineResults = await searchOffline(searchQuery)
        if (isStale()) return
        setResults(offlineResults)
        haptic.light()
      } else {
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
          if (!response.ok) throw new Error('Online search failed')

          const data: SearchResponse = await response.json()
          const local = await localPromise.catch(() => null)
          serverDone = true
          if (isStale()) return

          // Merge local Taste (lists / listItems) matches so the Taste filter
          // works online as well as offline.
          const existingTasteKeys = new Set(
            data.results.filter(r => r.type === 'suggestion').map(r => `${r.id}::${r.title}`)
          )
          const localTaste = (local?.results ?? []).filter(
            r => r.type === 'suggestion' && !existingTasteKeys.has(`${r.id}::${r.title}`)
          )
          const mergedResults = [...data.results, ...localTaste]
          setResults({
            ...data,
            total: mergedResults.length,
            results: mergedResults,
            breakdown: {
              memories: data.breakdown?.memories ?? 0,
              projects: data.breakdown?.projects ?? 0,
              articles: data.breakdown?.articles ?? 0,
              suggestions: (data.breakdown?.suggestions ?? 0) + localTaste.length,
            },
            answer: answerRef.current?.req === myReq ? answerRef.current.text : null,
          })
          haptic.light()
        } catch (onlineError) {
          clearTimeout(timeoutId)
          if (isAbort(onlineError)) return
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
      if (isAbort(error)) return
      console.error('Search error:', error)
      addToast({ title: 'Search failed', description: 'Try again in a moment.', variant: 'destructive' })
    } finally {
      if (!isStale()) setLoading(false)
    }
  }

  return { loading, results, performSearch, runSimilar, clear, lastSearchedRef }
}
