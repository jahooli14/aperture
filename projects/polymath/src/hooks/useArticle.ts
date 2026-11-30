import { useState, useEffect, useCallback, useRef } from 'react'
import type { Article, ArticleHighlight } from '../types/reading'
import { readingDb } from '../lib/db'
import { fetchWithTimeout } from '../lib/network'

export function useArticle(id: string | undefined, options?: { noPromote?: boolean }) {
  const [data, setData] = useState<{ article: Article | null, highlights: ArticleHighlight[] } | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // The article the consumer currently wants. Async responses for a previous
  // article (including the fire-and-forget background revalidate) must not
  // clobber state once the user has navigated to a newer one.
  const activeIdRef = useRef<string | undefined>(id)

  // When set, the server skips the unread -> reading auto-promotion. Used
  // by the home Consuming widget when Saved is at cap — opening an article
  // for reading shouldn't silently move it into Saved when the user can't
  // save anything new.
  const noPromote = !!options?.noPromote
  const queryString = noPromote ? '&no_promote=true' : ''

  const fetchArticle = useCallback(async (articleId: string, isBackgroundRefresh = false) => {
    if (!isBackgroundRefresh) {
      setIsLoading(true)
    }
    setError(null)

    try {
      // 1. ALWAYS try cache first for instant loading (stale-while-revalidate)
      const cachedArticle = await readingDb.articles.get(articleId)

      if (cachedArticle && cachedArticle.content) {
        // Show cached content immediately
        const cachedHighlights = await readingDb.highlights
          .where('article_id')
          .equals(articleId)
          .toArray()

        if (activeIdRef.current !== articleId) return
        setData({
          article: cachedArticle as Article,
          highlights: cachedHighlights as ArticleHighlight[]
        })
        console.log('[useArticle] Loaded from cache (instant)')
        setIsLoading(false)

        // If offline, we're done
        if (!navigator.onLine) {
          console.log('[useArticle] Offline - using cached version')
          return
        }

        // If online, revalidate in background (don't await)
        fetchWithTimeout(`/api/reading?id=${articleId}${queryString}`)
          .then(async (response) => {
            if (response.ok) {
              const result = await response.json()
              const articleData = result.article || result
              const highlightsData = result.highlights || []

              // Intelligent Merge: Don't overwrite content if network returns null but we have it locally
              const mergedArticle = {
                ...articleData,
                content: articleData.content || cachedArticle.content,
                excerpt: articleData.excerpt || cachedArticle.excerpt,
                processed: articleData.processed || (!!cachedArticle.content && !articleData.content)
              }

              // Bail if the user has since navigated to a different article.
              if (activeIdRef.current !== articleId) return
              setData({
                article: mergedArticle,
                highlights: highlightsData
              })
              // Update cache silently
              readingDb.cacheArticle(mergedArticle).catch(console.warn)
            }
          })
          .catch((err) => console.warn('[useArticle] Background refresh failed:', err))

        return
      }

      // 2. No cache - must fetch from network
      if (!navigator.onLine) {
        throw new Error('Article not available offline')
      }

      console.log('[useArticle] No cache found, fetching from network...')
      const response = await fetchWithTimeout(`/api/reading?id=${articleId}${queryString}`)

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      // Vercel serverless bug: Sometimes API routes return HTML error pages (500/404)
      // We must safely check content type before parsing
      const contentType = response.headers.get('content-type')
      if (!contentType || !contentType.includes('application/json')) {
        throw new Error('API returned non-JSON response (likely an error page)')
      }

      const result = await response.json()
      const articleData = result.article || result
      const highlightsData = result.highlights || []

      if (articleData) {
        // Cache for offline regardless, but only render if still the active article.
        readingDb.cacheArticle(articleData).catch(console.warn)
        if (activeIdRef.current !== articleId) return
        setData({
          article: articleData,
          highlights: highlightsData
        })
      } else {
        throw new Error('Article not found')
      }

    } catch (err) {
      console.error('[useArticle] Failed to load article:', err)
      // Don't surface a stale article's error over the one now in view.
      if (activeIdRef.current !== articleId) return
      setError(err instanceof Error ? err.message : 'Failed to load article')
      setData(null)
    } finally {
      if (activeIdRef.current === articleId) {
        setIsLoading(false)
      }
    }
  }, [queryString])

  useEffect(() => {
    activeIdRef.current = id
    if (id) {
      fetchArticle(id)
    } else {
      setIsLoading(false)
    }
  }, [id, fetchArticle])

  const refetch = useCallback(() => (id ? fetchArticle(id, true) : undefined), [id, fetchArticle])

  return {
    data,
    isLoading,
    error,
    refetch,
  }
}
