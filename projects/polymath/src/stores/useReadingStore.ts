/**
 * Reading Queue Store
 * Manages state for saved articles and reading list
 */

import { create } from 'zustand'
import { logger } from '../lib/logger'
import type { Article, ArticleResonance, ArticleStatus, SaveArticleRequest } from '../types/reading'
import { queueOperation } from '../lib/offlineQueue'
import { useOfflineStore, markOnlineIfNeeded } from './useOfflineStore'
import { CACHE_TTL } from '../lib/cacheConfig'
import { fetchWithTimeout, NetworkError } from '../lib/network'

/**
 * Debounced localStorage write to reduce I/O operations
 * Batches multiple rapid writes into a single delayed write
 */
let pendingArticlesWriteTimer: ReturnType<typeof setTimeout> | null = null
const debouncedSavePendingArticles = (articles: Article[]) => {
  if (pendingArticlesWriteTimer) {
    clearTimeout(pendingArticlesWriteTimer)
  }
  pendingArticlesWriteTimer = setTimeout(() => {
    try {
      localStorage.setItem('pending-articles', JSON.stringify(articles))
      pendingArticlesWriteTimer = null
    } catch (e) {
      logger.error('Failed to save pending articles to localStorage:', e)
    }
  }, 300) // 300ms debounce
}

interface ReadingState {
  articles: Article[]
  loading: boolean
  error: string | null
  currentFilter: ArticleStatus | 'all'
  lastFetched: number | null
  offlineMode: boolean

  pendingArticles: Article[]

  // Actions
  fetchArticles: (status?: ArticleStatus, force?: boolean) => Promise<void>
  fetchShelf: (shelf: 'good' | 'not_for_me' | 'archived') => Promise<void>
  saveArticle: (request: SaveArticleRequest) => Promise<Article>
  updateArticle: (id: string, updates: Partial<Article>) => Promise<void>
  updateArticleStatus: (id: string, status: ArticleStatus) => Promise<void>
  setResonance: (id: string, resonance: ArticleResonance | null) => Promise<void>
  deleteArticle: (id: string) => Promise<void>
  setFilter: (filter: ArticleStatus | 'all') => void
  syncPendingArticles: () => Promise<void>
  // React Query Sync Actions
  setArticles: (articles: Article[]) => void
  setLoading: (loading: boolean) => void
}

export const useReadingStore = create<ReadingState>((set, get) => {
  // Load pending articles from localStorage on init
  let initialPending: Article[] = []
  try {
    const stored = localStorage.getItem('pending-articles')
    if (stored) {
      initialPending = JSON.parse(stored)
    }
  } catch (e) {
    logger.error('Failed to load pending articles:', e)
  }

  return {
    articles: [],
    pendingArticles: initialPending,
    loading: false,
    error: null,
    currentFilter: 'all',
    lastFetched: null,
    offlineMode: false,

    fetchArticles: async (status?: ArticleStatus, force = false) => {
      const state = get()
      const now = Date.now()

      // 1. In-memory cache check (fastest)
      if (!force && state.articles.length > 0 && state.lastFetched && (now - state.lastFetched < CACHE_TTL)) {
        logger.debug('[ReadingStore] Using in-memory cache')
        return
      }

      const { readingDb } = await import('../lib/db')

      // 2. Local DB check  only used for cold start (empty in-memory state).
      // When articles already exist in memory they are always fresher than the
      // Dexie cache, so reading from Dexie would replace them with a stale
      // snapshot causing a visible flicker (e.g. 2  6) before the API responds.
      if (!force && state.articles.length === 0) {
        try {
          const cachedArticles = await readingDb.articles.toArray()
          const filtered = status
            ? cachedArticles.filter(a => a.status === status)
            : cachedArticles

          if (filtered.length > 0) {
            const currentPending = get().pendingArticles
            const cachedIds = new Set(filtered.map(a => a.id))
            const cachedUrls = new Set(filtered.map(a => a.url))
            const pendingNotInCache = currentPending.filter(
              p => !cachedIds.has(p.id) && !cachedUrls.has(p.url)
            )
            set({
              articles: [...pendingNotInCache, ...filtered],
              loading: false,
              error: null
            })
          } else if (get().pendingArticles.length > 0) {
            set({
              articles: [...get().pendingArticles],
              loading: false,
              error: null
            })
          } else {
            set({ loading: true, error: null })
          }
        } catch (dbError) {
          logger.warn('[ReadingStore] Failed to load from DB:', dbError)
          set({ loading: true, error: null })
        }
      }

      // 3. Network Fetch (Background Sync)
      if (!useOfflineStore.getState().isOnline) {
        set({ offlineMode: true, loading: false }) // Stop loading if we are offline
        return
      }

      try {
        const params = new URLSearchParams()
        if (status) params.append('status', status)

        const response = await fetchWithTimeout(`/api/reading?${params}`)

        if (!response.ok) {
          throw new Error('Failed to fetch articles')
        }
        markOnlineIfNeeded()

        const payload = await response.json()
        // An odd body must read as a failed fetch (keeps what's cached), not
        // as "no articles", which would clear the cache below.
        if (!payload || !Array.isArray(payload.articles)) throw new Error('Unexpected articles response')
        let articles: Article[] = payload.articles

        // Apply pending offline operations so a fetch doesn't resurrect
        // deleted articles or clobber un-synced updates.
        try {
          const { getPendingOperations } = await import('../lib/offlineQueue')
          const pendingOps = await getPendingOperations()
          const pendingDeleteIds = new Set(
            pendingOps
              .filter(op => op.type === 'delete_article' && op.data?.id)
              .map(op => op.data.id as string)
          )
          const pendingUpdatesById = new Map<string, Partial<Article>>()
          for (const op of pendingOps) {
            if (op.type === 'update_article' && op.data?.id) {
              const { id: opId, ...rest } = op.data
              pendingUpdatesById.set(opId, { ...(pendingUpdatesById.get(opId) || {}), ...rest })
            }
          }
          if (pendingDeleteIds.size > 0 || pendingUpdatesById.size > 0) {
            articles = articles
              .filter(a => !pendingDeleteIds.has(a.id))
              .map(a => {
                const pendingUpdate = pendingUpdatesById.get(a.id)
                return pendingUpdate ? { ...a, ...pendingUpdate } : a
              })
          }
        } catch (queueError) {
          logger.warn('[ReadingStore] Failed to apply pending offline operations:', queueError)
        }

        // 4. Update Cache & State
        try {
          // Preserve existing images_cached flags so re-fetches don't force re-downloads
          const existingRecords = await readingDb.articles.bulkGet(articles.map((a: Article) => a.id))
          const imagesCachedById = new Map<string, boolean>()
          for (const rec of existingRecords) {
            if (rec) imagesCachedById.set(rec.id, rec.images_cached)
          }

          // Map to CachedArticle type
          const cachedArticles = articles.map((a: any) => ({
            ...a,
            offline_available: true,
            images_cached: imagesCachedById.get(a.id) ?? false,
            last_synced: new Date().toISOString()
          }))

          await readingDb.articles.bulkPut(cachedArticles)

          // Remove Dexie records that no longer exist on the server.
          // bulkPut only adds/updates — without this cleanup, stale records
          // accumulate and cause wrong counts on the next cold start.
          const serverIdSet = new Set(articles.map((a: Article) => a.id))
          const allCachedKeys = await readingDb.articles.toCollection().primaryKeys()
          const staleIds = (allCachedKeys as string[]).filter(
            id => !serverIdSet.has(id) && !id.startsWith('temp-')
          )
          if (staleIds.length > 0) {
            await Promise.all(staleIds.map(id => readingDb.clearArticleCache(id)))
            logger.debug(`[ReadingStore] Cleaned ${staleIds.length} stale Dexie records`)
          }
        } catch (cacheError) {
          logger.warn('[ReadingStore] Failed to auto-cache articles:', cacheError)
        }

        // INTELLIGENT DEDUPLICATION & PENDING CLEANUP
        // 1. Identify which pending articles are now in the server response
        const serverUrls = new Set(articles.map((a: any) => a.url))
        const serverTitles = new Set(articles.map((a: any) => a.title))

        const currentPending = get().pendingArticles
        const remainingPending = currentPending.filter(pending => {
          // If server has this URL, it's saved. Remove from pending.
          if (serverUrls.has(pending.url)) return false
          // If server has this Title (and it's not a generic URL title), it's saved.
          if (pending.title && pending.title !== pending.url && serverTitles.has(pending.title)) return false

          return true
        })

        // 2. Update local storage if pending list changed
        if (remainingPending.length !== currentPending.length) {
          logger.debug(`[ReadingStore] cleaned up ${currentPending.length - remainingPending.length} pending articles`)
          debouncedSavePendingArticles(remainingPending)
          set({ pendingArticles: remainingPending })
        }

        // Check against current state to avoid unnecessary renders
        const currentArticles = get().articles
        const currentPendingAfterCleanup = get().pendingArticles

        // Use Set-based comparison to catch reorderings and any differences
        const currentById = new Map<string, Article>(currentArticles.map(a => [a.id, a]))
        const serverIds = new Set<string>(articles.map((a: Article) => a.id))
        const hasChanges =
          articles.length !== currentArticles.length ||
          articles.some((a: Article) => {
            const prev = currentById.get(a.id)
            return (
              !prev ||
              prev.status !== a.status ||
              prev.processed !== a.processed ||
              prev.title !== a.title ||
              prev.read_at !== a.read_at
            )
          }) ||
          ![...currentById.keys()].every(id => serverIds.has(id) || id.startsWith('temp-'))

        // Merge server articles with any remaining pending articles that haven't synced yet
        // This prevents optimistic articles from disappearing
        const pendingNotInServer = currentPendingAfterCleanup.filter(
          p => !serverIds.has(p.id) && !serverUrls.has(p.url)
        )
        const mergedArticles = [...pendingNotInServer, ...articles]

        if (hasChanges || force || currentArticles.length === 0) {
          set({ articles: mergedArticles, loading: false, lastFetched: now, offlineMode: false })
        } else {
          // Even if no major changes, ensure pending articles are visible
          if (pendingNotInServer.length > 0) {
            set({ articles: mergedArticles, loading: false, lastFetched: now, offlineMode: false })
          } else {
            set({ loading: false, lastFetched: now, offlineMode: false })
          }
        }

        // 5. Trigger offline sync in background
        const { syncAllArticlesForOffline } = await import('../lib/offlineSync')
        syncAllArticlesForOffline(articles).catch(console.error)

      } catch (error) {
        logger.error('[ReadingStore] Network fetch failed:', error)
        // We might already have data from DB, so don't wipe it with an error screen
        // Just set the error flag lightly or toast
        const errorMessage = error instanceof Error ? error.message : 'Unknown error'

        // Only set global error if we have NO data
        if (get().articles.length === 0) {
          set({ error: errorMessage, loading: false })
        } else {
          // We have stale data, just stop loading
          set({ loading: false })
        }
      }
    },

    fetchShelf: async (shelf: 'good' | 'not_for_me' | 'archived') => {
      if (!useOfflineStore.getState().isOnline) return

      const params = shelf === 'archived'
        ? 'status=archived&limit=200'
        : `resonance=${shelf}&limit=200`

      try {
        const response = await fetchWithTimeout(`/api/reading?${params}`)
        if (!response.ok) throw new Error('Failed to fetch shelf')
        markOnlineIfNeeded()

        const { articles: shelfArticles } = await response.json()
        if (!Array.isArray(shelfArticles) || shelfArticles.length === 0) return

        // Merge rather than replace: the shelf is a second window onto the
        // same table, and the default list is still the one driving the
        // other tabs.
        const byId = new Map<string, Article>(get().articles.map(a => [a.id, a]))
        for (const article of shelfArticles) {
          byId.set(article.id, { ...byId.get(article.id), ...article })
        }
        set({ articles: [...byId.values()] })

        try {
          const { readingDb } = await import('../lib/db')
          const existingRecords = await readingDb.articles.bulkGet(shelfArticles.map((a: Article) => a.id))
          const imagesCachedById = new Map<string, boolean>()
          for (const rec of existingRecords) {
            if (rec) imagesCachedById.set(rec.id, rec.images_cached)
          }
          await readingDb.articles.bulkPut(shelfArticles.map((a: Article) => ({
            ...a,
            offline_available: true,
            images_cached: imagesCachedById.get(a.id) ?? false,
            last_synced: new Date().toISOString(),
          })))
        } catch (cacheError) {
          logger.warn('[ReadingStore] Failed to cache shelf:', cacheError)
        }
      } catch (error) {
        logger.error('[ReadingStore] Shelf fetch failed:', error)
      }
    },

    saveArticle: async (request: SaveArticleRequest) => {
      // Create optimistic article
      const tempId = `temp-${Date.now()}`
      const optimisticArticle: Article = {
        id: tempId,
        url: request.url,
        title: request.title || request.url,
        status: 'unread',
        created_at: new Date().toISOString(),
        tags: request.tags || [],
        user_id: 'current-user', // Placeholder
        processed: !!(request.content),
        author: null,
        content: request.content || null,
        excerpt: request.excerpt || null,
        published_date: null,
        read_time_minutes: request.content ? Math.ceil(request.content.length / 1000) : null,
        thumbnail_url: null,
        favicon_url: null,
        source: null,
        read_at: null,
        archived_at: null,
        word_count: request.content ? request.content.split(/\s+/).length : null,
        notes: null
      }

      // Add to pending articles immediately
      const currentPending = get().pendingArticles
      const newPending = [optimisticArticle, ...currentPending]

      set({
        pendingArticles: newPending,
        // Also add to main list for immediate UI feedback
        articles: [optimisticArticle, ...get().articles]
      })

      // Persist pending to localStorage
      try {
        debouncedSavePendingArticles(newPending)

        // CRITICAL: Cache optimistic article in valid DB format immediately
        // This allows useArticle() to find it on the ReaderPage instantly
        const { readingDb } = await import('../lib/db')
        await readingDb.articles.put({
          ...optimisticArticle,
          offline_available: true,
          images_cached: false,
          last_synced: new Date().toISOString()
        })
        logger.debug('[ReadingStore] Optimistic article cached:', optimisticArticle.id)
      } catch (e) {
        logger.error('Failed to save pending/optimistic:', e)
      }

      try {
        const response = await fetch('/api/reading', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: request.url,
            title: request.title,
            tags: request.tags,
            content: request.content,
            excerpt: request.excerpt
          }),
        })

        if (!response.ok) {
          throw new Error('Failed to save to API')
        }
        markOnlineIfNeeded()

        const { article: rawArticle } = await response.json()

        // HYDRATION FIX: If running locally against old PROD API, the returned article might have null content.
        // We MUST inject our local optimistic content into the "real" article before caching/returning it.
        const article = {
          ...rawArticle,
          content: rawArticle.content || request.content || null,
          excerpt: rawArticle.excerpt || request.excerpt || null,
          processed: !!(rawArticle.content || request.content) // Treat as processed if we have content
        }

        // Cache the REAL article (replacing optimistic one)
        try {
          const { readingDb } = await import('../lib/db')

          // Remove optimistic version first if IDs differ
          if (article.id !== tempId) {
            await readingDb.articles.delete(tempId)
          }

          const existing = await readingDb.articles.get(article.id)
          await readingDb.articles.put({
            ...article,
            offline_available: true,
            images_cached: existing?.images_cached ?? false,
            last_synced: new Date().toISOString()
          })
        } catch (cacheError) {
          logger.warn('[ReadingStore] Failed to cache real article:', cacheError)
        }

        // Success! Replace temp article with real one
        set((state) => {
          const filteredPending = state.pendingArticles.filter(a => a.id !== tempId)
          debouncedSavePendingArticles(filteredPending)

          return {
            pendingArticles: filteredPending,
            articles: state.articles.map(a => a.id === tempId ? article : a),
            lastFetched: Date.now(),
          }
        })

        // Synchronize for offline immediately
        const { syncArticleForOffline } = await import('../lib/offlineSync')
        syncArticleForOffline(article).catch(console.error)

        return article
      } catch (error) {
        logger.warn('[ReadingStore] Offline save - keeping in pending queue:', error)
        // Keep in pending, it's already there. 
        // We return the optimistic article so the UI can continue
        return optimisticArticle
      }
    },

    syncPendingArticles: async () => {
      const state = get()
      if (state.pendingArticles.length === 0) return

      logger.debug(`[ReadingStore] Syncing ${state.pendingArticles.length} pending articles...`)

      const remainingPending: Article[] = []
      let hasChanges = false

      for (const article of state.pendingArticles) {
        try {
          const response = await fetch('/api/reading', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: article.url,
              title: article.title && article.title !== article.url ? article.title : undefined,
              tags: article.tags
            }),
          })

          if (response.ok) {
            markOnlineIfNeeded()
            const { article: savedArticle } = await response.json()

            // Cache synced article and remove the stale temp- row
            try {
              const { readingDb } = await import('../lib/db')
              if (article.id !== savedArticle.id) {
                await readingDb.articles.delete(article.id)
              }
              const existing = await readingDb.articles.get(savedArticle.id)
              await readingDb.articles.put({
                ...savedArticle,
                offline_available: true,
                images_cached: existing?.images_cached ?? false,
                last_synced: new Date().toISOString()
              })
            } catch (cacheError) {
              logger.warn('[ReadingStore] Failed to cache synced article:', cacheError)
            }

            // Update the real article in the list
            set(s => ({
              articles: s.articles.map(a => a.id === article.id ? savedArticle : a)
            }))
            hasChanges = true
          } else {
            remainingPending.push(article)
          }
        } catch (e) {
          logger.error(`[ReadingStore] Failed to sync article ${article.url}:`, e)
          remainingPending.push(article)
        }
      }

      if (hasChanges || remainingPending.length !== state.pendingArticles.length) {
        set({ pendingArticles: remainingPending })
        debouncedSavePendingArticles(remainingPending)

        // Refresh list if we synced everything
        if (remainingPending.length === 0) {
          get().fetchArticles(undefined, true)
        }
      }
    },

    updateArticle: async (id: string, updates: Partial<Article>) => {
      // Optimistic update — applied synchronously so taps feel instant.
      const previousArticles = get().articles
      const updatedArticle = previousArticles.find(a => a.id === id)
      if (!updatedArticle) return

      const newArticle = { ...updatedArticle, ...updates }
      set((state) => ({
        articles: state.articles.map((a) => (a.id === id ? newArticle : a)),
      }))

      // Mirror to Dexie so a reload (or offline open) keeps the new state.
      try {
        const { readingDb } = await import('../lib/db')
        const cached = await readingDb.articles.get(id)
        if (cached) {
          await readingDb.articles.put({ ...cached, ...updates })
        }
      } catch (cacheError) {
        logger.warn('[ReadingStore] Failed to update cached article:', cacheError)
      }

      // Offline → queue and stop. The optimistic state stays as the source of truth.
      const { isOnline } = useOfflineStore.getState()
      if (!isOnline) {
        await queueOperation('update_article', { id, ...updates })
        await useOfflineStore.getState().updateQueueSize()
        return
      }

      try {
        const response = await fetchWithTimeout('/api/reading', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, ...updates }),
        })

        if (!response.ok) throw new Error('Failed to update article')
        markOnlineIfNeeded()

        // Intentionally do NOT replace the local article with the server
        // response. The optimistic update already reflects the user's
        // intent; a server replace here clobbers rapid follow-up taps
        // (e.g. switching reactions twice in 200ms) and causes flicker.
      } catch (error) {
        // Network blip (including our own timeout): queue rather than
        // rolling back — the user's intent shouldn't disappear because the
        // request timed out. Also correct the online flag so the next write
        // this session skips straight to the queue instead of stalling again.
        if (error instanceof NetworkError) {
          useOfflineStore.getState().setOnlineStatus(false)
          await queueOperation('update_article', { id, ...updates })
          await useOfflineStore.getState().updateQueueSize()
          return
        }
        logger.warn('[ReadingStore] updateArticle failed:', error)
        set({ articles: previousArticles })
        try {
          const { readingDb } = await import('../lib/db')
          await readingDb.cacheArticle(updatedArticle)
        } catch (cacheError) {
          logger.warn('[ReadingStore] Failed to rollback cached article:', cacheError)
        }
      }
    },

    /**
     * The end-of-article verdict, and the only thing that lets an article
     * into the corpus (see api/_lib/reading-corpus.ts). Both answers file
     * the article, so this doubles as the archive action — there is no
     * separate "done" step to remember.
     *
     * Optimistic, and it throws on failure so the reader can put the
     * buttons back rather than pretending the answer landed. Unlike a
     * status change this is NOT queued offline: the server does real work
     * on a "good" (embedding, connections) that a replayed PATCH wouldn't
     * trigger, so it's better to ask again than to silently half-apply it.
     */
    setResonance: async (id: string, resonance: ArticleResonance | null) => {
      const previous = get().articles.find((a) => a.id === id)
      const patch: Partial<Article> = {
        resonance,
        resonance_at: resonance ? new Date().toISOString() : null,
        status: resonance ? 'archived' : 'reading',
      }

      set((state) => ({
        articles: state.articles.map((a) => (a.id === id ? { ...a, ...patch } : a)),
      }))

      try {
        const { readingDb } = await import('../lib/db')
        const cached = await readingDb.articles.get(id)
        if (cached) await readingDb.articles.put({ ...cached, ...patch })
      } catch (cacheError) {
        logger.warn('[ReadingStore] Failed to cache resonance:', cacheError)
      }

      // Same signal archiving sends, so home's Consuming widget drops the
      // article from "Saved reads" straight away.
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('article-status-changed', {
          detail: { id, status: patch.status },
        }))
      }

      try {
        const response = await fetchWithTimeout('/api/reading?resource=resonance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, resonance }),
        })
        if (!response.ok) {
          // Carry the server's own explanation up to the toast. Collapsing
          // it to a status code is what let a missing column read as
          // "you're offline".
          const body = await response.json().catch(() => null)
          throw new Error(body?.details || body?.error || `HTTP ${response.status}`)
        }
        markOnlineIfNeeded()
      } catch (error) {
        // Put everything back exactly as it was and let the caller say so.
        // A verdict that looks saved but isn't is worse than one you have
        // to give twice — it's the difference between an article counting
        // towards your project ideas and silently not.
        if (previous) {
          set((state) => ({
            articles: state.articles.map((a) => (a.id === id ? previous : a)),
          }))
          try {
            const { readingDb } = await import('../lib/db')
            const cached = await readingDb.articles.get(id)
            if (cached) await readingDb.articles.put({ ...cached, ...previous })
          } catch {
            // The cache is a convenience; don't mask the real failure.
          }
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('article-status-changed', {
              detail: { id, status: previous.status },
            }))
          }
        }
        throw error
      }
    },

    updateArticleStatus: async (id: string, status: ArticleStatus) => {
      // Optimistic update - update UI immediately
      const previousArticles = get().articles
      const articleToUpdate = previousArticles.find((a) => a.id === id)

      if (articleToUpdate) {
        set((state) => ({
          articles: state.articles.map((a) =>
            a.id === id ? { ...a, status } : a
          ),
        }))

        // Update cache optimistically
        try {
          const { readingDb } = await import('../lib/db')
          const cached = await readingDb.articles.get(id)
          if (cached) {
            await readingDb.articles.put({ ...cached, status })
          }
        } catch (cacheError) {
          logger.warn('[ReadingStore] Failed to update cached article status:', cacheError)
        }
      }

      // Let other surfaces (e.g. home's ConsumingWidget, which fetches the
      // reading queue separately and caches it) react immediately — otherwise
      // an archived article lingers in "Saved reads" until the next refetch.
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('article-status-changed', { detail: { id, status } }))
      }

      // If offline, queue operation and return (optimistic update already done)
      const { isOnline } = useOfflineStore.getState()
      if (!isOnline) {
        await queueOperation('update_article', { id, status })
        await useOfflineStore.getState().updateQueueSize()
        logger.debug('[ReadingStore] Article status update queued for offline sync')
        return
      }

      try {
        const response = await fetchWithTimeout('/api/reading', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, status }),
        })

        if (!response.ok) {
          throw new Error('Failed to update article')
        }
        markOnlineIfNeeded()

        const { article } = await response.json()

        // Update cache with server response
        try {
          const { readingDb } = await import('../lib/db')
          const cached = await readingDb.articles.get(id)
          if (cached) {
            await readingDb.articles.put({ ...cached, ...article })
          }
        } catch (cacheError) {
          logger.warn('[ReadingStore] Failed to update cached article status from server:', cacheError)
        }

        // Replace with server data
        set((state) => ({
          articles: state.articles.map((a) =>
            a.id === id ? article : a
          ),
        }))
      } catch (error) {
        // Network blip (including our own timeout): the status change was
        // real user intent (archive, favorite, etc) — queue it instead of
        // rolling it back just because the request couldn't reach the server.
        if (error instanceof NetworkError) {
          useOfflineStore.getState().setOnlineStatus(false)
          await queueOperation('update_article', { id, status })
          await useOfflineStore.getState().updateQueueSize()
          logger.debug('[ReadingStore] Article status update queued after network failure')
          return
        }
        // Rollback on a real (non-network) error
        const prevArticle = previousArticles.find((a) => a.id === id)
        if (prevArticle) {
          import('../lib/db')
            .then(({ readingDb }) => readingDb.cacheArticle(prevArticle))
            .catch(() => {})
        }
        set({ articles: previousArticles })
        const errorMessage = error instanceof Error ? error.message : 'Unknown error'
        set({ error: errorMessage })
        throw error
      }
    },

    deleteArticle: async (id: string) => {
      // Optimistic delete - remove from UI immediately
      const previousArticles = get().articles

      set((state) => ({
        articles: state.articles.filter((a) => a.id !== id),
      }))

      const removeFromCache = async () => {
        try {
          const { readingDb } = await import('../lib/db')
          await readingDb.clearArticleCache(id)
        } catch (cacheError) {
          logger.warn('[ReadingStore] Failed to delete cached article:', cacheError)
        }
      }

      // If it's a temporary item (optimistic), just remove from pending
      if (id.startsWith('temp-')) {
        await removeFromCache()
        set((state) => {
          const newPending = state.pendingArticles.filter((a) => a.id !== id)
          debouncedSavePendingArticles(newPending)
          return { pendingArticles: newPending }
        })
        return
      }

      // If offline, queue operation and return (optimistic update already done)
      const { isOnline } = useOfflineStore.getState()
      if (!isOnline) {
        await removeFromCache()
        await queueOperation('delete_article', { id })
        await useOfflineStore.getState().updateQueueSize()
        logger.debug('[ReadingStore] Article deletion queued for offline sync')
        return
      }

      try {
        const response = await fetchWithTimeout(`/api/reading?id=${id}`, {
          method: 'DELETE',
        })

        if (!response.ok) {
          throw new Error('Failed to delete article')
        }
        markOnlineIfNeeded()
        await removeFromCache()
      } catch (error) {
        // Network blip (including our own timeout): the delete was real
        // intent — queue it instead of resurrecting the article the user
        // just removed just because the request couldn't reach the server.
        if (error instanceof NetworkError) {
          await removeFromCache()
          useOfflineStore.getState().setOnlineStatus(false)
          await queueOperation('delete_article', { id })
          await useOfflineStore.getState().updateQueueSize()
          logger.debug('[ReadingStore] Article deletion queued after network failure')
          return
        }
        // Rollback on a real (non-network) error
        const prevArticle = previousArticles.find((a) => a.id === id)
        if (prevArticle) {
          import('../lib/db')
            .then(({ readingDb }) => readingDb.cacheArticle(prevArticle))
            .catch(() => {})
        }
        set({ articles: previousArticles })
        const errorMessage = error instanceof Error ? error.message : 'Unknown error'
        set({ error: errorMessage })
        throw error
      }
    },

    setFilter: (filter: ArticleStatus | 'all') => {
      set({ currentFilter: filter })

      // Re-fetch with new filter
      if (filter === 'all') {
        get().fetchArticles()
      } else {
        get().fetchArticles(filter)
      }
    },
    setArticles: (articles) => set({ articles }),
    setLoading: (loading) => set({ loading })
  }
})

// Setup auto-sync when online
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    useReadingStore.getState().syncPendingArticles()
  })
}
