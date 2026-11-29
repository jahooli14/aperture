/**
 * Unified Dexie.js Database for Offline Storage
 * Combines reading list, pending captures, and memory cache
 */

import Dexie, { Table } from 'dexie'
import type { Article, ArticleHighlight } from '../types/reading'

// --- Interfaces from ReadingDatabase ---

// Extended Article interface for offline storage
export interface CachedArticle extends Article {
  // Track offline sync status
  offline_available: boolean
  images_cached: boolean
  last_synced: string
}

// Cached image blob
export interface CachedImage {
  id?: number
  article_id: string
  url: string
  blob: Blob
  content_type: string
  cached_at: string
}

// Reading progress tracking
export interface ReadingProgress {
  id?: number
  article_id: string
  scroll_position: number
  scroll_percentage: number
  last_position_text?: string // Text snippet at last position
  updated_at: string
}

// --- Interfaces from ClandestinedDB ---

export interface PendingCapture {
  id?: number
  transcript?: string
  audio_blob?: Blob
  mime_type?: string
  /** `project:<id>` when it was said on a project's page. */
  source_reference?: string | null
  timestamp: number
  synced: boolean
  retries?: number
}

export interface CachedMemory {
  id: string
  title: string
  body: string
  tags: string[]
  themes: string[]
  image_urls?: string[]
  created_at: string
  cached_at: number
}
// Cached Project interface
export interface CachedProject {
  id: string
  user_id: string
  title: string
  description: string | null
  status: string
  last_active: string
  created_at: string
  updated_at?: string
  is_priority?: boolean
  metadata?: any
  cached_at: string
}

// Cached List interface
export interface CachedList {
  id: string
  user_id: string
  title: string
  description: string | null
  type: string
  created_at: string
  updated_at?: string
  cached_at: string
}

// Cached List Item interface
export interface CachedListItem {
  id: string
  list_id: string
  user_id: string
  content: string
  status: string
  metadata?: any
  enrichment_status: string
  sort_order?: number
  created_at: string
  cached_at: string
}

// Cached List Cover Image interface
export interface CachedListCoverImage {
  list_id: string
  image_url: string
  image_type: 'image' | 'quote'
  cached_at: string
}

// Mirrored auth token so the Service Worker can authenticate background sync
// requests when no window client is open.
export interface MirroredAuth {
  id: string
  access_token: string
  expires_at: number | null
  updated_at: number
}

function isLocalTempId(id: unknown): boolean {
  return typeof id === 'string' &&
    (id.startsWith('temp-') || id.startsWith('temp_') || id.startsWith('offline_'))
}

export class RosetteDatabase extends Dexie {
  // Reading Tables
  articles!: Table<CachedArticle, string>
  images!: Table<CachedImage, number>
  highlights!: Table<ArticleHighlight, string>
  progress!: Table<ReadingProgress, number>

  // Project Tables
  projects!: Table<CachedProject, string>

  // List Tables
  lists!: Table<CachedList, string>
  listItems!: Table<CachedListItem, string>
  listCoverImages!: Table<CachedListCoverImage, string>

  // Capture & Memory Tables
  pendingCaptures!: Table<PendingCapture, number>
  memories!: Table<CachedMemory, string>

  // New Tables for Connections and Dashboard
  connections!: Table<any, string>
  dashboard!: Table<any, string>

  // Operations table (for future offline queue consolidation)
  operations!: Table<any, number>

  // Mirrored auth token for Service Worker background sync
  auth!: Table<MirroredAuth, string>

  constructor() {
    super('RosetteDB')

    // Define database schema
    this.version(1).stores({
      articles: 'id, user_id, status, created_at, last_synced, offline_available',
      images: '++id, article_id, url, cached_at',
      highlights: 'id, article_id, created_at',
      progress: '++id, article_id, updated_at',
      projects: 'id, status, is_priority, updated_at, last_active',
      pendingCaptures: '++id, timestamp, synced',
      memories: 'id, cached_at',
      connections: 'id, source_id, target_id, type',
      dashboard: 'id, updated_at'
    })

    this.version(2).stores({
      articles: 'id, user_id, status, created_at, last_synced, offline_available',
      images: '++id, article_id, url, cached_at',
      highlights: 'id, article_id, created_at',
      progress: '++id, article_id, updated_at',
      projects: 'id, status, is_priority, updated_at, last_active',
      lists: 'id, user_id, type, created_at',
      listItems: 'id, list_id, user_id, enrichment_status, created_at',
      pendingCaptures: '++id, timestamp, synced',
      memories: 'id, cached_at',
      connections: 'id, source_id, target_id, type',
      dashboard: 'id, updated_at'
    })

    // Version 3: Support for audio blobs in pending captures
    this.version(3).stores({
      articles: 'id, user_id, status, created_at, last_synced, offline_available',
      images: '++id, article_id, url, cached_at',
      highlights: 'id, article_id, created_at',
      progress: '++id, article_id, updated_at',
      projects: 'id, status, is_priority, updated_at, last_active',
      lists: 'id, user_id, type, created_at',
      listItems: 'id, list_id, user_id, enrichment_status, created_at',
      pendingCaptures: '++id, timestamp, synced, mime_type',
      memories: 'id, cached_at',
      connections: 'id, source_id, target_id, type',
      dashboard: 'id, updated_at'
    })

    // Version 4: Add listCoverImages table for performance optimization
    this.version(4).stores({
      articles: 'id, user_id, status, created_at, last_synced, offline_available',
      images: '++id, article_id, url, cached_at',
      highlights: 'id, article_id, created_at',
      progress: '++id, article_id, updated_at',
      projects: 'id, status, is_priority, updated_at, last_active',
      lists: 'id, user_id, type, created_at',
      listItems: 'id, list_id, user_id, enrichment_status, created_at',
      listCoverImages: 'list_id, cached_at, image_type',
      pendingCaptures: '++id, timestamp, synced, mime_type',
      memories: 'id, cached_at',
      connections: 'id, source_id, target_id, type',
      dashboard: 'id, updated_at'
    })

    // Version 5: Add operations table for future offline queue consolidation
    this.version(5).stores({
      articles: 'id, user_id, status, created_at, last_synced, offline_available',
      images: '++id, article_id, url, cached_at',
      highlights: 'id, article_id, created_at',
      progress: '++id, article_id, updated_at',
      projects: 'id, status, is_priority, updated_at, last_active',
      lists: 'id, user_id, type, created_at',
      listItems: 'id, list_id, user_id, enrichment_status, created_at',
      listCoverImages: 'list_id, cached_at, image_type',
      pendingCaptures: '++id, timestamp, synced, mime_type',
      memories: 'id, cached_at',
      connections: 'id, source_id, target_id, type',
      dashboard: 'id, updated_at',
      operations: '++id, type, table, timestamp'
    })

    // Version 6: Add todos tables (Things 3-inspired task management — retired in v7)
    this.version(6).stores({
      articles: 'id, user_id, status, created_at, last_synced, offline_available',
      images: '++id, article_id, url, cached_at',
      highlights: 'id, article_id, created_at',
      progress: '++id, article_id, updated_at',
      projects: 'id, status, is_priority, updated_at, last_active',
      lists: 'id, user_id, type, created_at',
      listItems: 'id, list_id, user_id, enrichment_status, created_at',
      listCoverImages: 'list_id, cached_at, image_type',
      pendingCaptures: '++id, timestamp, synced, mime_type',
      memories: 'id, cached_at',
      connections: 'id, source_id, target_id, type',
      dashboard: 'id, updated_at',
      operations: '++id, type, table, timestamp',
      todos: 'id, user_id, done, scheduled_date, deadline_date, area_id, priority, cached_at',
      todoAreas: 'id, user_id, sort_order, cached_at'
    })

    // Version 7: Drop the standalone todos surface — feature retired.
    // Setting a table to null tells Dexie to drop it from the live schema.
    this.version(7).stores({
      todos: null,
      todoAreas: null,
    })

    // Version 8: Mirror auth token for Service Worker background sync
    this.version(8).stores({
      auth: 'id',
    })

  }

  // --- Reading Methods ---

  async cacheArticle(article: Article): Promise<void> {
    const cachedArticle: CachedArticle = {
      ...article,
      offline_available: true,
      images_cached: false,
      last_synced: new Date().toISOString()
    }
    await this.articles.put(cachedArticle)
  }

  async cacheImage(articleId: string, url: string, blob: Blob): Promise<void> {
    await this.images.add({
      article_id: articleId,
      url,
      blob,
      content_type: blob.type,
      cached_at: new Date().toISOString()
    })
  }

  async getCachedImage(url: string): Promise<CachedImage | undefined> {
    return await this.images.where('url').equals(url).first()
  }

  async getArticleImages(articleId: string): Promise<CachedImage[]> {
    return await this.images.where('article_id').equals(articleId).toArray()
  }

  async markImagesCached(articleId: string): Promise<void> {
    await this.articles.update(articleId, { images_cached: true })
  }

  async saveProgress(articleId: string, position: number, percentage: number, text?: string): Promise<void> {
    const existing = await this.progress.where('article_id').equals(articleId).first()
    const progressData: ReadingProgress = {
      article_id: articleId,
      scroll_position: position,
      scroll_percentage: percentage,
      last_position_text: text,
      updated_at: new Date().toISOString()
    }

    if (existing) {
      await this.progress.update(existing.id!, progressData)
    } else {
      await this.progress.add(progressData)
    }
  }

  async getProgress(articleId: string): Promise<ReadingProgress | undefined> {
    return await this.progress.where('article_id').equals(articleId).first()
  }

  async clearArticleCache(articleId: string): Promise<void> {
    await this.transaction('rw', [this.articles, this.images, this.highlights, this.progress], async () => {
      await this.articles.delete(articleId)
      await this.images.where('article_id').equals(articleId).delete()
      await this.highlights.where('article_id').equals(articleId).delete()
      await this.progress.where('article_id').equals(articleId).delete()
    })
  }

  async getCacheSize(): Promise<number> {
    const images = await this.images.toArray()
    return images.reduce((total, img) => total + img.blob.size, 0)
  }

  async cleanupOldCache(daysToKeep: number = 30): Promise<number> {
    const cutoffDate = new Date()
    cutoffDate.setDate(cutoffDate.getDate() - daysToKeep)
    const cutoffISO = cutoffDate.toISOString()

    const deletedImages = await this.images.where('cached_at').below(cutoffISO).delete()
    const expiredArticles = await this.articles
      .where('last_synced').below(cutoffISO)
      .and(article => article.status === 'archived')
      .toArray()

    for (const article of expiredArticles) {
      await this.clearArticleCache(article.id)
    }

    return deletedImages + expiredArticles.length
  }

  // --- Pending Capture Methods ---

  async addPendingCapture(input: { transcript?: string, blob?: Blob, mimeType?: string, sourceReference?: string | null }): Promise<number> {
    return await this.pendingCaptures.add({
      transcript: input.transcript,
      source_reference: input.sourceReference ?? null,
      audio_blob: input.blob,
      mime_type: input.mimeType,
      timestamp: Date.now(),
      synced: false,
      retries: 0
    })
  }

  async getPendingCaptures(): Promise<PendingCapture[]> {
    return await this.pendingCaptures.toArray()
  }

  async deletePendingCapture(id: number): Promise<void> {
    await this.pendingCaptures.delete(id)
  }

  async getPendingCaptureCount(): Promise<number> {
    return await this.pendingCaptures.count()
  }

  async clearAllPendingCaptures(): Promise<void> {
    await this.pendingCaptures.clear()
  }

  // --- Memory Cache Methods ---

  async cacheMemory(memory: Omit<CachedMemory, 'cached_at'>): Promise<void> {
    await this.memories.put({
      ...memory,
      cached_at: Date.now()
    })
  }

  async bulkCacheMemories(memories: Omit<CachedMemory, 'cached_at'>[]): Promise<void> {
    const timestamp = Date.now()
    const cachedMemories = memories.map(m => ({
      ...m,
      cached_at: timestamp
    }))
    const serverIds = new Set(memories.map(m => m.id))
    await this.transaction('rw', this.memories, async () => {
      const existingKeys = await this.memories.toCollection().primaryKeys()
      const staleIds = existingKeys.filter(id => !serverIds.has(id) && !isLocalTempId(id))
      if (staleIds.length > 0) {
        await this.memories.bulkDelete(staleIds)
      }
      await this.memories.bulkPut(cachedMemories)
    })
  }

  async getCachedMemories(): Promise<CachedMemory[]> {
    return await this.memories.toArray()
  }

  async clearOldMemoryCache(maxAge: number = 7 * 24 * 60 * 60 * 1000): Promise<void> {
    const cutoff = Date.now() - maxAge
    await this.memories.where('cached_at').below(cutoff).delete()
  }

  // --- Project Cache Methods ---

  async cacheProjects(projects: any[]): Promise<void> {
    const cachedProjects: CachedProject[] = projects.map(p => ({
      ...p,
      cached_at: new Date().toISOString()
    }))
    const serverIds = new Set(projects.map(p => p.id))
    await this.transaction('rw', this.projects, async () => {
      const existingKeys = await this.projects.toCollection().primaryKeys()
      const staleIds = existingKeys.filter(id => !serverIds.has(id) && !isLocalTempId(id))
      if (staleIds.length > 0) {
        await this.projects.bulkDelete(staleIds)
      }
      await this.projects.bulkPut(cachedProjects)
    })
  }

  async getCachedProjects(): Promise<CachedProject[]> {
    return await this.projects.toArray()
  }

  // --- Connections & Dashboard Methods ---

  async cacheConnections(connections: any[]): Promise<void> {
    await this.connections.bulkPut(connections)
  }

  async getConnectionsFor(id: string): Promise<any[]> {
    // Dexie or queries: manually filter for now as OR queries are complex without multi-entry index
    // Ideally: this.connections.where('source_id').equals(id).or('target_id').equals(id).toArray()
    const source = await this.connections.where('source_id').equals(id).toArray()
    const target = await this.connections.where('target_id').equals(id).toArray()

    // De-dupe by ID
    const map = new Map()
    source.forEach(c => map.set(c.id, c))
    target.forEach(c => map.set(c.id, c))

    return Array.from(map.values())
  }

  async cacheDashboard(key: string, data: any): Promise<void> {
    await this.dashboard.put({
      id: key,
      data,
      updated_at: new Date().toISOString()
    })
  }

  async getDashboard(key: string): Promise<any | null> {
    const entry = await this.dashboard.get(key)
    return entry ? entry.data : null
  }

  // --- List Cache Methods ---

  async cacheLists(lists: any[]): Promise<void> {
    const cachedLists: CachedList[] = lists.map(l => ({
      ...l,
      cached_at: new Date().toISOString()
    }))
    const serverIds = new Set(lists.map(l => l.id))
    await this.transaction('rw', [this.lists, this.listItems, this.listCoverImages], async () => {
      const existingKeys = await this.lists.toCollection().primaryKeys()
      const staleIds = existingKeys.filter(id => !serverIds.has(id) && !isLocalTempId(id))
      if (staleIds.length > 0) {
        await this.lists.bulkDelete(staleIds)
        await this.listItems.where('list_id').anyOf(staleIds).delete()
        await this.listCoverImages.bulkDelete(staleIds)
      }
      await this.lists.bulkPut(cachedLists)
    })
  }

  async getCachedLists(): Promise<CachedList[]> {
    return await this.lists.toArray()
  }

  async cacheListItems(items: any[], pruneForListId?: string): Promise<void> {
    const cachedItems: CachedListItem[] = items.map(i => ({
      ...i,
      cached_at: new Date().toISOString()
    }))
    if (pruneForListId) {
      const serverIds = new Set(items.map(i => i.id))
      await this.transaction('rw', this.listItems, async () => {
        const existingKeys = await this.listItems.where('list_id').equals(pruneForListId).primaryKeys()
        const staleIds = existingKeys.filter(id => !serverIds.has(id) && !isLocalTempId(id))
        if (staleIds.length > 0) {
          await this.listItems.bulkDelete(staleIds)
        }
        if (cachedItems.length > 0) {
          await this.listItems.bulkPut(cachedItems)
        }
      })
    } else {
      await this.listItems.bulkPut(cachedItems)
    }
  }

  async getCachedListItems(listId: string): Promise<CachedListItem[]> {
    return await this.listItems.where('list_id').equals(listId).toArray()
  }

  async getAllCachedListItems(): Promise<CachedListItem[]> {
    return await this.listItems.toArray()
  }

  async deleteListItemFromCache(id: string): Promise<void> {
    await this.listItems.delete(id)
  }

  async deleteListFromCache(id: string): Promise<void> {
    await this.lists.delete(id)
    // Also delete associated items
    await this.listItems.where('list_id').equals(id).delete()
    // Also delete cover image cache
    await this.listCoverImages.delete(id)
  }

  // --- List Cover Image Cache Methods ---

  async cacheListCoverImage(listId: string, imageUrl: string, imageType: 'image' | 'quote'): Promise<void> {
    await this.listCoverImages.put({
      list_id: listId,
      image_url: imageUrl,
      image_type: imageType,
      cached_at: new Date().toISOString()
    })
  }

  async getCachedListCoverImage(listId: string): Promise<CachedListCoverImage | undefined> {
    return await this.listCoverImages.get(listId)
  }

  async getAllCachedListCoverImages(): Promise<CachedListCoverImage[]> {
    return await this.listCoverImages.toArray()
  }

  async deleteListCoverImageCache(listId: string): Promise<void> {
    await this.listCoverImages.delete(listId)
  }

  async bulkCacheListCoverImages(covers: Array<{ listId: string, imageUrl: string, imageType: 'image' | 'quote' }>): Promise<void> {
    const cachedCovers: CachedListCoverImage[] = covers.map(c => ({
      list_id: c.listId,
      image_url: c.imageUrl,
      image_type: c.imageType,
      cached_at: new Date().toISOString()
    }))
    await this.listCoverImages.bulkPut(cachedCovers)
  }

  // --- Mirrored Auth Methods (for Service Worker background sync) ---

  async setAuthToken(accessToken: string | null, expiresAt?: number | null): Promise<void> {
    if (!accessToken) {
      await this.auth.delete('current')
      return
    }
    await this.auth.put({
      id: 'current',
      access_token: accessToken,
      expires_at: expiresAt ?? null,
      updated_at: Date.now()
    })
  }

  async getAuthToken(): Promise<MirroredAuth | undefined> {
    return await this.auth.get('current')
  }

}

// Export singleton instance
export const db = new RosetteDatabase()

// Export alias for backward compatibility during migration (optional, but helpful)
export const readingDb = db