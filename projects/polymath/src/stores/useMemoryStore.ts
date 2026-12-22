import { waitForFind } from '../lib/noteFinds'
import { create } from 'zustand'
import { v4 as uuidv4 } from 'uuid'
import { logger } from '../lib/logger'
import type { Memory, Bridge, BridgeWithMemories, SourceReference, ChecklistItem } from '../types'
import { queueOperation } from '../lib/offlineQueue'
import { useOfflineStore, markOnlineIfNeeded } from './useOfflineStore'
import { CACHE_TTL } from '../lib/cacheConfig'
import { fetchWithTimeout, NetworkError } from '../lib/network'
import { api, ApiError } from '../lib/apiClient'
import { uploadImageFile } from '../lib/imageUpload'
import { attachHeldAudio, NOTE_AUDIO_EVENT } from '../lib/voiceAudio'

interface CreateMemoryInput {
  title?: string
  body?: string
  tags?: string[]
  memory_type?: 'foundational' | 'event' | 'insight' | 'quick-note'
  image_urls?: string[]
  /**
   * Photos picked but not yet uploaded. Preferred over pre-uploading in the
   * caller: on a flaky connection the upload itself can be the thing that
   * fails, and passing the raw files lets createMemory fall back to queuing
   * them for background sync instead of the photo silently vanishing.
   */
  image_files?: File[]
  source_reference?: SourceReference
  checklist_items?: ChecklistItem[]
}

interface MemoryStore {
  memories: Memory[]
  bridges: Bridge[]
  loading: boolean
  error: string | null
  lastFetched: number | null

  fetchMemories: (force?: boolean) => Promise<void>
  loadFromOfflineDB: () => Promise<boolean>
  setMemories: (memories: Memory[]) => void
  clearError: () => void
  clearCache: () => void
  fetchBridgesForMemory: (memoryId: string) => Promise<BridgeWithMemories[]>
  createMemory: (input: CreateMemoryInput) => Promise<Memory>
  updateMemory: (id: string, input: CreateMemoryInput) => Promise<Memory>
  updateChecklistItems: (id: string, items: ChecklistItem[]) => Promise<void>
  deleteMemory: (id: string) => Promise<void>
  addOptimisticMemory: (transcript: string) => string
  replaceOptimisticMemory: (tempId: string, realMemory: Memory) => void
  removeOptimisticMemory: (tempId: string) => void
  pinMemory: (id: string) => Promise<void>
  unpinMemory: (id: string) => Promise<void>
}

// Track active polling controllers so they can be aborted on navigation/unmount
const activePollingControllers = new Map<string, AbortController>()

/** Poll for processing completion to show the one-line "where it went" note */
async function pollProcessing(memoryId: string) {
  // Abort any existing poll for this memory
  activePollingControllers.get(memoryId)?.abort()
  const controller = new AbortController()
  activePollingControllers.set(memoryId, controller)

  try {
    for (let i = 0; i < 6; i++) {
      if (controller.signal.aborted) return
      await new Promise(r => setTimeout(r, 3000)) // Check every 3s
      if (controller.signal.aborted) return
      try {
        const checkRes = await fetch(`/api/memories?id=${memoryId}`, {
          signal: controller.signal,
        })
        if (checkRes.ok) {
          const { memory: processed } = await checkRes.json()
          if (processed?.processed) {
            // Patch the store directly so Notes / detail views update immediately
            // without waiting on CACHE_TTL to expire.
            useMemoryStore.setState((state) => ({
              memories: Array.isArray(state.memories)
                ? state.memories.map((m) => (m.id === memoryId ? { ...m, ...processed } : m))
                : state.memories,
            }))
            window.dispatchEvent(new CustomEvent('memory-extracted', {
              detail: {
                memoryId,
                triageCategory: processed.triage?.category || null,
                suggestedProjectId: processed.triage?.project_id || null,
              }
            }))

            return
          }
        }
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return
        // Non-critical polling, silently fail
      }
    }
  } finally {
    activePollingControllers.delete(memoryId)
  }
}

/** Abort all active polling (call on unmount/navigation) */
export function abortAllPolling() {
  activePollingControllers.forEach(c => c.abort())
  activePollingControllers.clear()
}

/** Invalidate Home's ThoughtOfTheDay sessionStorage cache after edits/deletes. */
function clearThoughtOfTheDayCache() {
  try {
    if (typeof sessionStorage === 'undefined') return
    const keysToRemove: string[] = []
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i)
      if (key?.startsWith('thought-of-the-day:')) {
        keysToRemove.push(key)
      }
    }
    keysToRemove.forEach((key) => sessionStorage.removeItem(key))
  } catch {
    // sessionStorage unavailable (e.g. private browsing)
  }
}

export const useMemoryStore = create<MemoryStore>((set, get) => ({
  memories: [],
  bridges: [],
  loading: false,
  error: null,
  lastFetched: null,

  fetchMemories: async (force = false) => {
    const state = get()
    const now = Date.now()

    // Skip if we have recent data and not forcing refresh
    if (!force && state.memories.length > 0 && state.lastFetched && (now - state.lastFetched < CACHE_TTL)) {
      logger.debug('[MemoryStore] Using cached memories (Zustand)')
      return
    }

    // Check offline status first
    const { isOnline } = useOfflineStore.getState()
    if (!isOnline) {
      await get().loadFromOfflineDB()
      return
    }

    // Only show loading skeleton if we have no data at all  prevents flash
    // when navigating back to a page that already has cached data
    if (state.memories.length === 0) {
      set({ loading: true, error: null })
    }

    try {
      // Use API endpoint to ensure consistency with search and avoiding RLS issues with client-side auth
      const response = await fetchWithTimeout('/api/memories')

      if (!response.ok) {
        throw new Error(`Failed to fetch memories: ${response.statusText}`)
      }
      markOnlineIfNeeded()

      const { memories: data } = await response.json()

      // Cache the fetched data for offline use in the background — never block
      // first paint on IndexedDB writes.
      if (data && data.length > 0) {
        void import('../lib/db')
          .then(({ readingDb }) => {
            const memoriesToCache = data.map((m: Memory) => ({
              id: m.id,
              title: m.title || 'Untitled',
              body: m.body || '',
              tags: m.tags || [],
              themes: m.themes || [],
              image_urls: m.image_urls || undefined,
              created_at: m.audiopen_created_at || new Date().toISOString()
            }))
            return readingDb.bulkCacheMemories(memoriesToCache)
          })
          .catch((cacheError) => {
            logger.warn('[MemoryStore] Failed to cache memories:', cacheError)
          })
      }

      // Proactively fetch local pending items to ensure they don't "disappear" while online
      // but not yet synced to the server.
      const { db } = await import('../lib/db')
      const { getPendingOperations } = await import('../lib/offlineQueue')
      const pendingCaptures = await db.getPendingCaptures()
      const pendingOps = await getPendingOperations()

      const queuedMemories: Memory[] = pendingOps
        .filter(op => op.type === 'create_memory')
        .map(op => ({
          id: op.data.tempId || `offline_op_${op.timestamp}`,
          title: op.data.title || 'Saving thought...',
          body: op.data.body || '',
          tags: op.data.tags || [],
          created_at: new Date(op.timestamp).toISOString(),
          audiopen_created_at: new Date(op.timestamp).toISOString(),
          processed: false,
          memory_type: op.data.memory_type || null,
          image_urls: op.data.image_urls || null,
          review_count: 0
        } as any))

      const queuedCaptures: Memory[] = pendingCaptures.map(pc => ({
        id: `offline_cap_${pc.timestamp}`,
        title: 'Saved offline — will sync soon',
        body: pc.transcript || 'Audio note captured while offline.',
        tags: ['offline-pending'],
        created_at: new Date(pc.timestamp).toISOString(),
        audiopen_created_at: new Date(pc.timestamp).toISOString(),
        processed: false,
        memory_type: null,
        review_count: 0
      } as any))

      // Preserve optimistic memories from current session
      const currentMemories = get().memories
      const sessionOptimistic = currentMemories.filter(m =>
        m.id.startsWith('temp_') &&
        !queuedMemories.some(q => q.body === m.body) &&
        !queuedCaptures.some(q => q.body === m.body) &&
        // Drop the optimistic temp once the server has returned the real row
        // (its create POST landed between this fetch and the temp→real swap).
        // Without this, the temp and the real row coexist — and after the swap
        // both share the same id, colliding React keys.
        !(data || []).some((d: Memory) => d.body === m.body)
      )

      const mergedMemories = [
        ...sessionOptimistic,
        ...queuedMemories,
        ...queuedCaptures,
        ...(data || [])
      ].sort((a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )

      // Use smart update logic to prevent flickering from polling
      // Skip update if data hasn't changed (prevent unnecessary re-renders during polling)
      if (currentMemories.length === mergedMemories.length && mergedMemories.length > 0) {
        const currentById = new Map(currentMemories.map(m => [m.id, m]))
        const sameIds = mergedMemories.every(m => currentById.has(m.id))

        if (sameIds) {
          // Check if processed status changed for any memory
          const hasProcessedChange = mergedMemories.some(m => {
            const current = currentById.get(m.id)
            return current && current.processed !== m.processed
          })

          if (!hasProcessedChange) {
            logger.debug('[MemoryStore] Skipping fetchMemories state update - data unchanged')
            set({ loading: false, lastFetched: now })
            return
          }
        }
      }

      set({ memories: mergedMemories, loading: false, lastFetched: now })
    } catch (error) {
      logger.error('[MemoryStore] Fetch failed, attempting offline fallback:', error)
      if (error instanceof NetworkError) {
        useOfflineStore.getState().setOnlineStatus(false)
      }

      const loadedOffline = await get().loadFromOfflineDB()
      if (!loadedOffline) {
        set({
          error: error instanceof Error ? error.message : 'Failed to fetch memories',
          loading: false,
        })
      }
    }
  },

  setMemories: (memories: Memory[]) => {
    const currentMemories = get().memories

    // Preserve optimistic memories from current state
    const optimisticMemories = currentMemories.filter(m =>
      m.id.startsWith('temp_') || m.id.startsWith('offline_')
    )

    // Filter out any optimistic memories from the incoming list to avoid duplicates if they were somehow passed in
    const incomingRealMemories = memories.filter(m =>
      !m.id.startsWith('temp_') && !m.id.startsWith('offline_')
    )

    const mergedMemories = [...optimisticMemories, ...incomingRealMemories].sort((a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )

    // Skip update if data hasn't changed (prevent unnecessary re-renders)
    if (currentMemories.length === mergedMemories.length && mergedMemories.length > 0) {
      // Create ID maps for efficient lookup
      const currentById = new Map(currentMemories.map(m => [m.id, m]))

      // Check if same IDs exist
      const sameIds = mergedMemories.every(m => currentById.has(m.id))

      if (sameIds) {
        // Check if processed status changed for any memory
        const hasProcessedChange = mergedMemories.some(m => {
          const current = currentById.get(m.id)
          return current && current.processed !== m.processed
        })

        if (!hasProcessedChange) {
          logger.debug('[MemoryStore] Skipping state update - data unchanged')
          return
        }
      }
    }

    set({ memories: mergedMemories, loading: false, error: null, lastFetched: Date.now() })
  },

  clearError: () => {
    set({ error: null })
  },

  clearCache: () => {
    set({ memories: [], bridges: [], lastFetched: null, error: null })
  },

  fetchBridgesForMemory: async (memoryId: string) => {
    // Skip fetching for temporary/optimistic memory IDs
    if (memoryId.startsWith('temp_')) {
      return []
    }

    try {
      // bridges has no user_id, so RLS keeps it server-only; the API checks
      // both ends belong to this user.
      const res = await fetch(`/api/memories?bridges=true&id=${encodeURIComponent(memoryId)}`)
      if (!res.ok) throw new Error(`Bridges request failed (${res.status})`)
      const data = await res.json()
      return data.bridges || []
    } catch (error) {
      logger.error('[store] Failed to fetch bridges:', error)
      return []
    }
  },

  createMemory: async (input: CreateMemoryInput) => {
    const now = new Date().toISOString()

    // Generate a soft fallback title from the body so empty titles don't look broken.
    // Server-side Gemini will overwrite this with a real summary on capture / sync.
    const fallbackTitle = input.title?.trim()
      || (input.checklist_items?.length ? 'Checklist' : null)
      || (input.body?.trim().split(/\s+/).slice(0, 8).join(' ') || 'New thought')

    const pendingFiles = input.image_files || []

    const baseMemory = {
      audiopen_id: `manual_${Date.now()}`, // Generate unique ID for manual entries
      title: input.title || fallbackTitle,
      body: input.body,
      orig_transcript: null, // Manual entries don't have transcripts
      tags: input.tags || [],
      audiopen_created_at: now,
      memory_type: input.memory_type || null,
      checklist_items: input.checklist_items || null,
      entities: null,
      themes: null,
      emotional_tone: null,
      embedding: null,
      processed: false,
      processed_at: null,
      error: null,
      source_reference: input.source_reference || null,
    }

    // Show the memory IMMEDIATELY (optimistic), then reconcile with the
    // server response. Picked photos preview from local blob URLs right away
    // — swapped for the real hosted URLs once they've actually uploaded —
    // so attaching a photo never looks like a no-op.
    const tempId = `temp_${Date.now()}`
    const previewImageUrls = pendingFiles.length > 0
      ? pendingFiles.map((f) => URL.createObjectURL(f))
      : (input.image_urls || null)

    const optimisticMemory = {
      id: tempId,
      created_at: now,
      ...baseMemory,
      image_urls: previewImageUrls,
      last_reviewed_at: null,
      review_count: 0,
      source_reference: input.source_reference || null,
      triage: null,
    } as Memory

    set((state) => ({
      memories: [optimisticMemory, ...(Array.isArray(state.memories) ? state.memories : [])],
      lastFetched: Date.now(),
    }))

    // Queue for background sync instead of losing the note. Used both when
    // we already know we're offline and as the fallback when an "online"
    // attempt turns out not to be able to reach the network — a bad cell
    // signal often reports online right up until a request stalls.
    const queueOffline = async (resolvedImageUrls: string[] | null, filesToRetry: File[]) => {
      const realId = uuidv4()
      await queueOperation('create_memory', {
        ...baseMemory,
        // Strip the fallback title so the server can generate a proper
        // Gemini summary once we're online again.
        title: input.title || null,
        image_urls: resolvedImageUrls,
        // Raw files ride along for background sync to upload — never
        // require a successful upload just to save the note's text.
        pending_image_files: filesToRetry.length > 0 ? filesToRetry : undefined,
        tempId,
        id: realId,
      })
      await useOfflineStore.getState().updateQueueSize()

      // Mark the already-visible optimistic row as offline-pending so the
      // card shows it honestly instead of looking indistinguishable from a
      // normal saved note (this only fires once we actually know we
      // couldn't reach the server — never on the brief optimistic window
      // while a healthy online save is still in flight).
      set((state) => ({
        memories: Array.isArray(state.memories)
          ? state.memories.map((m) =>
            m.id === tempId ? { ...m, tags: [...(m.tags || []), 'offline-pending'] } : m
          )
          : state.memories,
      }))

      logger.debug('[MemoryStore] Memory queued for offline sync')
      return optimisticMemory
    }

    const { isOnline } = useOfflineStore.getState()
    if (!isOnline) {
      return queueOffline(input.image_urls || null, pendingFiles)
    }

    // Online flow. Every request here is time-bounded — on a flaky
    // connection a hung request is worse than a fast, honest fallback to
    // the offline queue.
    let uploadedUrls: string[] = []
    if (pendingFiles.length > 0) {
      try {
        uploadedUrls = await Promise.all(pendingFiles.map(uploadImageFile))
      } catch (error) {
        if (error instanceof NetworkError) {
          logger.debug('[MemoryStore] Photo upload unreachable, queuing memory + photos offline')
          useOfflineStore.getState().setOnlineStatus(false)
          return queueOffline(input.image_urls || null, pendingFiles)
        }
        // A real (non-network) upload failure — save the note anyway, just
        // without the photo, rather than losing the whole capture.
        logger.error('[MemoryStore] Image upload failed:', error)
      }
    }

    const finalImageUrls = [...(input.image_urls || []), ...uploadedUrls]

    try {
      logger.debug('[MemoryStore] Creating memory via API...')
      const response = await fetchWithTimeout('/api/memories?capture=true', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: input.body,
          title: input.title,
          tags: input.tags,
          memory_type: input.memory_type,
          image_urls: finalImageUrls.length > 0 ? finalImageUrls : null,
          source_reference: input.source_reference,
          checklist_items: input.checklist_items,
        })
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        logger.error('[MemoryStore] API error:', errorData)
        throw new Error(errorData.details || errorData.error || `Failed to create memory (${response.status})`)
      }
      markOnlineIfNeeded()

      const { memory: data } = await response.json()

      // Replace optimistic memory with the server one (preserve the position)
      if (pendingFiles.length > 0 && Array.isArray(previewImageUrls)) {
        previewImageUrls.forEach((url) => {
          if (url.startsWith('blob:')) URL.revokeObjectURL(url)
        })
      }
      set((state) => ({
        memories: Array.isArray(state.memories)
          ? state.memories.map((m) => (m.id === tempId ? data : m))
          : [data],
        lastFetched: Date.now(),
      }))

      logger.debug('[MemoryStore] Memory created successfully:', data.id)
      // Its true thing is being found behind the save: watch for the dot.
      waitForFind()

      // A voice note keeps its recording (never blocks the save).
      attachHeldAudio(data?.id, input.body)

      // Non-blocking: poll for extraction summary
      pollProcessing(data.id).catch(() => {})

      return data
    } catch (error) {
      if (error instanceof NetworkError) {
        logger.debug('[MemoryStore] Save unreachable, queuing memory offline')
        useOfflineStore.getState().setOnlineStatus(false)
        // Any photos already uploaded keep their real URLs — only the text
        // row itself needs to queue.
        return queueOffline(finalImageUrls.length > 0 ? finalImageUrls : null, [])
      }
      logger.error('[MemoryStore] Create memory failed:', error)
      if (pendingFiles.length > 0 && Array.isArray(previewImageUrls)) {
        previewImageUrls.forEach((url) => {
          if (url.startsWith('blob:')) URL.revokeObjectURL(url)
        })
      }
      // Roll back the optimistic memory so the user knows it failed
      set((state) => ({
        memories: Array.isArray(state.memories)
          ? state.memories.filter((m) => m.id !== tempId)
          : state.memories,
      }))
      throw error instanceof Error ? error : new Error('Failed to create memory')
    }
  },

  updateMemory: async (id: string, input: CreateMemoryInput): Promise<Memory> => {
    clearThoughtOfTheDayCache()
    // Optimistic update - update UI immediately
    const previousMemories: Memory[] = get().memories
    const memoryToUpdate: Memory | undefined = previousMemories.find((m: Memory) => m.id === id)

    if (memoryToUpdate) {
      set((state) => ({
        memories: Array.isArray(state.memories)
          ? state.memories.map((m): Memory =>
            m.id === id
              ? {
                ...m,
                title: input.title ?? m.title,
                body: input.body ?? m.body,
                tags: input.tags || [],
                memory_type: input.memory_type || null,
                image_urls: input.image_urls || m.image_urls,
                processed: false,
              }
              : m
          )
          : [],
      }))
    }

    const queueMemoryUpdate = async (): Promise<Memory> => {
      const updateData = {
        id,
        title: input.title,
        body: input.body,
        tags: input.tags || [],
        memory_type: input.memory_type || null,
        image_urls: input.image_urls,
        processed: false,
      }

      const { db } = await import('../lib/db')
      await db.memories.update(id, {
        title: input.title ?? memoryToUpdate?.title ?? '',
        body: input.body ?? memoryToUpdate?.body ?? '',
        tags: input.tags || [],
        image_urls: input.image_urls || memoryToUpdate?.image_urls || undefined,
      }).catch(() => {})

      await queueOperation('update_memory', updateData)
      await useOfflineStore.getState().updateQueueSize()

      logger.debug('[MemoryStore] Memory update queued for offline sync')
      return get().memories.find((m: Memory) => m.id === id) ?? memoryToUpdate!
    }

    const { isOnline } = useOfflineStore.getState()

    // If offline, queue operation
    if (!isOnline) {
      return await queueMemoryUpdate()
    }

    // Online flow
    try {
      const { memory: data } = await api.patch(`memories?id=${id}`, {
        title: input.title,
        body: input.body,
        tags: input.tags || [],
        memory_type: input.memory_type || null,
        image_urls: input.image_urls,
      }) as { memory: Memory }
      markOnlineIfNeeded()

      // Replace with server data
      set((state) => ({
        memories: Array.isArray(state.memories)
          ? state.memories.map((m) => (m.id === id ? data : m))
          : [data],
      }))

      return data
    } catch (error) {
      if (error instanceof TypeError || (error instanceof ApiError && error.status === 408)) {
        useOfflineStore.getState().setOnlineStatus(false)
        return await queueMemoryUpdate()
      }
      // Rollback on error
      set({ memories: previousMemories })
      throw error instanceof Error ? error : new Error('Failed to update memory')
    }
  },

  updateChecklistItems: async (id: string, items: ChecklistItem[]) => {
    // Optimistic update
    set((state) => ({
      memories: Array.isArray(state.memories)
        ? state.memories.map((m) => m.id === id ? { ...m, checklist_items: items } : m)
        : state.memories,
    }))

    try {
      const response = await fetch(`/api/memories?id=${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ checklist_items: items })
      })
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || `Failed to update checklist (${response.status})`)
      }
      markOnlineIfNeeded()
    } catch (error) {
      logger.error('[MemoryStore] updateChecklistItems failed:', error)
      // Silently fail — optimistic state is good enough for checklists
    }
  },

  // Helper to load from offline DB
  loadFromOfflineDB: async () => {
    logger.debug('[MemoryStore] Loading memories from offline DB...')
    try {
      const { db } = await import('../lib/db')
      const { getPendingOperations } = await import('../lib/offlineQueue')

      const cached = await db.getCachedMemories()
      const pendingOps = await getPendingOperations()
      const pendingCaptures = await db.getPendingCaptures()

      // Map cached memories (Dexie) to Memory type (Supabase)
      const mappedMemories: Memory[] = cached.map(c => ({
        id: c.id,
        title: c.title,
        body: c.body,
        tags: c.tags,
        themes: c.themes,
        created_at: c.created_at,
        audiopen_created_at: c.created_at,
        audiopen_id: c.id,
        orig_transcript: c.body,
        processed: true,
        memory_type: null,
        image_urls: c.image_urls || null,
        entities: null,
        emotional_tone: null,
        embedding: null,
        processed_at: null,
        error: null,
        last_reviewed_at: null,
        review_count: 0,
        source_reference: null,
        triage: null
      }))

      // Map pending operations (create_memory)
      const queuedMemories: Memory[] = pendingOps
        .filter(op => op.type === 'create_memory')
        .map(op => ({
          id: op.data.tempId || `offline_op_${op.timestamp}`,
          title: op.data.title || 'Saving thought...',
          body: op.data.body || '',
          tags: op.data.tags || [],
          created_at: new Date(op.timestamp).toISOString(),
          audiopen_created_at: new Date(op.timestamp).toISOString(),
          processed: false,
          memory_type: op.data.memory_type || null,
          image_urls: op.data.image_urls || null,
          review_count: 0,
          id_in_queue: op.id
        } as any))

      // Map pending voice captures
      const queuedCaptures: Memory[] = pendingCaptures.map(pc => ({
        id: `offline_cap_${pc.timestamp}`,
        title: 'Saved offline — will sync soon',
        body: pc.transcript || 'Audio note captured while offline.',
        tags: ['offline-pending'],
        created_at: new Date(pc.timestamp).toISOString(),
        audiopen_created_at: new Date(pc.timestamp).toISOString(),
        processed: false,
        memory_type: null,
        review_count: 0,
        id_in_queue: pc.id
      } as any))

      // Preserve optimistic memories from current session (if any)
      const currentMemories = get().memories
      const sessionOptimistic = currentMemories.filter(m =>
        m.id.startsWith('temp_') && !queuedMemories.some(q => q.body === m.body) && !queuedCaptures.some(q => q.body === m.body)
      )

      const allMemories = [...sessionOptimistic, ...queuedMemories, ...queuedCaptures, ...mappedMemories]

      const sorted = allMemories.sort((a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )

      set({
        memories: sorted,
        loading: false,
        lastFetched: Date.now(),
        error: null
      })
      return true
    } catch (err) {
      logger.error('[MemoryStore] Failed to load offline memories:', err)
      return false
    }
  },

  deleteMemory: async (id: string) => {
    clearThoughtOfTheDayCache()
    // Optimistic delete - remove from UI immediately
    const previousMemories = useMemoryStore.getState().memories
    const targetMemory = previousMemories.find((m) => m.id === id)
    if (Array.isArray(targetMemory?.image_urls)) {
      targetMemory.image_urls.forEach((url) => {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url)
      })
    }

    set((state) => ({
      memories: Array.isArray(state.memories)
        ? state.memories.filter((m) => m.id !== id)
        : [],
    }))

    // If it's a local/offline ID, we must remove it from the local queue as well
    // otherwise it will reappear in the UI on the next refresh/sync
    try {
      if (id.startsWith('offline_cap_')) {
        const { db } = await import('../lib/db')
        const timestamp = parseInt(id.replace('offline_cap_', ''))
        const pending = await db.getPendingCaptures()
        const match = pending.find(p => p.timestamp === timestamp)
        if (match?.id) {
          await db.deletePendingCapture(match.id)
          logger.debug('[MemoryStore] Removed voice capture from local DB')
        }
      } else if (id.startsWith('offline_op_') || id.startsWith('temp_')) {
        const { removeOperation, getPendingOperations } = await import('../lib/offlineQueue')
        const pending = await getPendingOperations()
        const match = id.startsWith('offline_op_')
          ? pending.find(p => p.timestamp === parseInt(id.replace('offline_op_', '')))
          : pending.find(p => p.data?.tempId === id)
        if (match?.id) {
          await removeOperation(match.id)
          await useOfflineStore.getState().updateQueueSize()
          logger.debug('[MemoryStore] Removed operation from local queue')
        }
      }
    } catch (localError) {
      logger.warn('[MemoryStore] Failed to cleanup local queue during delete:', localError)
    }

    const { isOnline } = useOfflineStore.getState()
    if (id.startsWith('offline_')) {
      await useOfflineStore.getState().updateQueueSize()
    }

    // If offline or it's a completely local ID, we're done (optimistic UI already updated)
    if (!isOnline || id.startsWith('offline_') || id.startsWith('temp_')) {
      if (!isOnline && !id.startsWith('temp_') && !id.startsWith('offline_')) {
        const { db } = await import('../lib/db')
        await db.memories.delete(id).catch(() => {})
        await queueOperation('delete_memory', { id })
        await useOfflineStore.getState().updateQueueSize()
        logger.debug('[MemoryStore] Memory deletion queued for offline sync')
      }
      return
    }

    // Online flow
    try {
      logger.debug('[MemoryStore] Deleting memory via API:', id)

      const response = await fetchWithTimeout(`/api/memories?id=${id}`, {
        method: 'DELETE',
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || `Failed to delete memory (${response.status})`)
      }
      markOnlineIfNeeded()

      logger.debug('[MemoryStore] Memory deleted successfully via API')

    } catch (error) {
      if (error instanceof NetworkError) {
        logger.debug('[MemoryStore] Delete unreachable, queuing deletion offline')
        useOfflineStore.getState().setOnlineStatus(false)
        const { db } = await import('../lib/db')
        await db.memories.delete(id).catch(() => {})
        await queueOperation('delete_memory', { id })
        await useOfflineStore.getState().updateQueueSize()
        return
      }
      logger.error('[MemoryStore] Delete failed:', error)
      // Rollback on error
      set({ memories: previousMemories })
      throw error instanceof Error ? error : new Error('Failed to delete memory')
    }
  },

  addOptimisticMemory: (transcript: string) => {
    const tempId = `temp_${Date.now()}`
    const now = new Date().toISOString()

    const optimisticMemory = {
      id: tempId,
      created_at: now,
      audiopen_id: tempId,
      title: 'Transcribing…',
      body: transcript,
      orig_transcript: transcript,
      tags: [],
      audiopen_created_at: now,
      memory_type: null,
      image_urls: null,
      entities: null,
      themes: null,
      emotional_tone: null,
      embedding: null,
      processed: false,
      processed_at: null,
      error: null,
      last_reviewed_at: null,
      review_count: 0,
      source_reference: null,
      triage: null
    } as Memory

    // Add to top of list immediately and update cache timestamp
    set((state) => ({
      memories: [optimisticMemory, ...(Array.isArray(state.memories) ? state.memories : [])],
      lastFetched: Date.now(),
    }))

    return tempId
  },

  replaceOptimisticMemory: (tempId: string, realMemory: Memory) => {
    set((state) => ({
      memories: Array.isArray(state.memories)
        ? state.memories.map((m) => (m.id === tempId ? realMemory : m))
        : [realMemory],
      lastFetched: Date.now(),
    }))
  },

  removeOptimisticMemory: (tempId: string) => {
    set((state) => ({
      memories: Array.isArray(state.memories)
        ? state.memories.filter((m) => m.id !== tempId)
        : [],
    }))
  },

  pinMemory: async (id: string) => {
    // Optimistic update
    set((state) => ({
      memories: state.memories.map((m) =>
        m.id === id ? { ...m, is_pinned: true } : m
      ),
    }))

    try {
      const res = await fetch(`/api/memories?id=${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, is_pinned: true }),
      })
      if (!res.ok) throw new Error(`Pin failed (${res.status})`)
    } catch (error) {
      // Revert on failure
      set((state) => ({
        memories: state.memories.map((m) =>
          m.id === id ? { ...m, is_pinned: false } : m
        ),
      }))
      logger.error('[MemoryStore] Pin failed:', error)
    }
  },

  unpinMemory: async (id: string) => {
    // Optimistic update
    set((state) => ({
      memories: state.memories.map((m) =>
        m.id === id ? { ...m, is_pinned: false } : m
      ),
    }))

    try {
      const res = await fetch(`/api/memories?id=${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, is_pinned: false }),
      })
      if (!res.ok) throw new Error(`Unpin failed (${res.status})`)
    } catch (error) {
      // Revert on failure
      set((state) => ({
        memories: state.memories.map((m) =>
          m.id === id ? { ...m, is_pinned: true } : m
        ),
      }))
      logger.error('[MemoryStore] Unpin failed:', error)
    }
  },
}))

// A note's recording finishes uploading after the note is on screen; patch
// it in so the play button appears without a refetch.
if (typeof window !== 'undefined') {
  window.addEventListener(NOTE_AUDIO_EVENT, (e) => {
    const { id, path } = (e as CustomEvent<{ id: string; path: string }>).detail
    useMemoryStore.setState((state) => ({
      memories: Array.isArray(state.memories)
        ? state.memories.map((m) => (m.id === id ? { ...m, audio_path: path } : m))
        : state.memories,
    }))
  })
}
