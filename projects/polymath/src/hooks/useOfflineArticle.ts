/**
 * Hook for offline article caching and image downloading
 * Delegates to OfflineContentManager and manages blob URL lifecycle
 */

import { useState, useCallback, useRef, useEffect } from 'react'
import { readingDb } from '../lib/db'
import { offlineContentManager } from '../lib/offline/OfflineContentManager'
import type { Article } from '../types/reading'

interface UseOfflineArticleResult {
  caching: boolean
  downloadForOffline: (article: Article) => Promise<void>
  isCached: (articleId: string) => Promise<boolean>
  getCachedImages: (articleId: string) => Promise<Map<string, string>>
  clearCache: (articleId: string) => Promise<void>
}

export function useOfflineArticle(): UseOfflineArticleResult {
  const [caching, setCaching] = useState(false)
  const blobUrlsRef = useRef<string[]>([])
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      blobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url))
      blobUrlsRef.current = []
    }
  }, [])

  /**
   * Download article and all its images for offline reading
   */
  const downloadForOffline = useCallback(async (article: Article) => {
    setCaching(true)
    try {
      await offlineContentManager.downloadArticle(article)
    } finally {
      setCaching(false)
    }
  }, [])

  /**
   * Check if article is cached for offline reading
   * Returns true if article content is available (even if images aren't fully cached)
   */
  const isCached = useCallback(async (articleId: string): Promise<boolean> => {
    return await offlineContentManager.isContentCached(articleId)
  }, [])

  /**
   * Get cached images as blob URLs for rendering (revoked on unmount or next call)
   */
  const getCachedImages = useCallback(async (articleId: string): Promise<Map<string, string>> => {
    blobUrlsRef.current.forEach((url) => URL.revokeObjectURL(url))
    blobUrlsRef.current = []

    const imageMap = await offlineContentManager.getCachedImageUrls(articleId)
    if (!mountedRef.current) {
      imageMap.forEach((url) => URL.revokeObjectURL(url))
      return new Map()
    }
    blobUrlsRef.current = Array.from(imageMap.values())
    return imageMap
  }, [])

  /**
   * Clear all cached data for an article
   */
  const clearCache = useCallback(async (articleId: string) => {
    await readingDb.clearArticleCache(articleId)
    console.log('[Offline] Cache cleared for article:', articleId)
  }, [])

  return {
    caching,
    downloadForOffline,
    isCached,
    getCachedImages,
    clearCache
  }
}
