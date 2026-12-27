/**
 * Resolves a project's cover image: prefers an attached note thumbnail,
 * otherwise fetches or generates an AI Risograph cover illustration via
 * `POST /api/utilities?resource=project-cover` at most once per project per
 * session using a module-level cache and in-flight set.
 */

import { useEffect, useState } from 'react'
import { api } from '../lib/apiClient'
import { rememberSignedUrl, signedUrlLive, stableSignedUrl } from '../lib/signedUrlCache'

const COVER_CACHE_TTL_MS = 50 * 60 * 1000
const coverCache = new Map<string, { url: string; timestamp: number }>()
const inFlight = new Set<string>()
const attempted = new Set<string>()
const coverGen = new Map<string, number>()
const listeners = new Map<string, Set<(url: string) => void>>()
const projectQueue: string[] = []
let projectActiveCount = 0
const MAX_CONCURRENT_PROJECT_COVERS = 4

// Covers survive closing the app: on the next open the card shows the cover
// it had at once (same URL, so the browser's cache answers), and the server
// is asked again behind it. Before, every open waited on one API call per
// project, two at a time, before any cover appeared.
const PERSIST_KEY = 'cover-urls:v1'
function readPersisted(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(PERSIST_KEY) ?? '{}') as Record<string, string> } catch { return {} }
}
function persistCover(projectId: string, url: string) {
  try { localStorage.setItem(PERSIST_KEY, JSON.stringify({ ...readPersisted(), [projectId]: url })) } catch { /* private window */ }
}

function evictSwImage(url: string | null | undefined) {
  if (!url) return
  try {
    if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'evict-image', url })
    }
    if (typeof caches !== 'undefined') {
      const u = new URL(url)
      const key = /\/storage\/v1\/object\/(?:sign|public)\//.test(u.pathname) ? `${u.origin}${u.pathname}` : u.href
      void caches.open('theseus-img-v1').then(c => c.delete(key)).catch(() => {})
    }
  } catch { /* ignore */ }
}

function storeCover(projectId: string, url: string, changed = false) {
  if (changed) {
    evictSwImage(coverCache.get(projectId)?.url ?? readPersisted()[projectId])
    evictSwImage(url)
    rememberSignedUrl(url)
  }
  const shown = changed ? url : stableSignedUrl(url)
  coverCache.set(projectId, { url: shown, timestamp: Date.now() })
  persistCover(projectId, shown)
  notifyListeners(projectId, shown)
  return shown
}

function bumpCoverGen(projectId: string): number {
  const next = (coverGen.get(projectId) ?? 0) + 1
  coverGen.set(projectId, next)
  return next
}

function getCachedCover(projectId: string): string | null {
  const entry = coverCache.get(projectId)
  if (!entry) {
    const persisted = readPersisted()[projectId]
    if (persisted && signedUrlLive(persisted)) {
      // Hydrate in-memory cache so cold starts don't re-POST project-cover for every card.
      coverCache.set(projectId, { url: persisted, timestamp: Date.now() })
      return persisted
    }
    return null
  }
  if (Date.now() - entry.timestamp >= COVER_CACHE_TTL_MS || !signedUrlLive(entry.url)) {
    coverCache.delete(projectId)
    attempted.delete(projectId)
    return null
  }
  return entry.url
}

function notifyListeners(projectId: string, url: string) {
  const subs = listeners.get(projectId)
  if (!subs) return
  for (const cb of subs) {
    cb(url)
  }
}

function drainProjectCoverQueue() {
  while (projectActiveCount < MAX_CONCURRENT_PROJECT_COVERS && projectQueue.length > 0) {
    const projectId = projectQueue.shift()!
    if (coverCache.has(projectId) || inFlight.has(projectId)) continue
    const gen = bumpCoverGen(projectId)
    inFlight.add(projectId)
    projectActiveCount++
    void api
      .post('utilities?resource=project-cover', { project_id: projectId }, { timeout: 60_000, invalidateCache: false })
      .then(res => {
        if ((coverGen.get(projectId) ?? 0) !== gen) return
        const url = (res as { url?: string | null } | null)?.url
        if (typeof url === 'string' && url) storeCover(projectId, url)
      })
      .catch(() => {
        // Allow retry on transient failure
        if ((coverGen.get(projectId) ?? 0) === gen) attempted.delete(projectId)
      })
      .finally(() => {
        if ((coverGen.get(projectId) ?? 0) === gen) inFlight.delete(projectId)
        projectActiveCount--
        drainProjectCoverQueue()
      })
  }
}

export async function regenerateProjectCover(projectId: string): Promise<string | null> {
  const gen = bumpCoverGen(projectId)
  inFlight.add(projectId)
  attempted.add(projectId)
  try {
    const res = (await api.post(
      'utilities?resource=project-cover',
      { project_id: projectId, force: true },
      { timeout: 60_000 },
    )) as { url?: string | null }
    if ((coverGen.get(projectId) ?? 0) !== gen) return null
    if (typeof res?.url === 'string' && res.url) return storeCover(projectId, res.url, true)
    return null
  } finally {
    if ((coverGen.get(projectId) ?? 0) === gen) inFlight.delete(projectId)
  }
}

export async function setProjectCoverFromOutput(projectId: string, outputId: string): Promise<string | null> {
  const gen = bumpCoverGen(projectId)
  inFlight.add(projectId)
  attempted.add(projectId)
  try {
    const res = (await api.post(
      'utilities?resource=project-cover',
      { project_id: projectId, action: 'use-output', output_id: outputId },
      { timeout: 30_000 },
    )) as { url?: string | null }
    if ((coverGen.get(projectId) ?? 0) !== gen) return null
    if (typeof res?.url === 'string' && res.url) return storeCover(projectId, res.url, true)
    return null
  } finally {
    if ((coverGen.get(projectId) ?? 0) === gen) inFlight.delete(projectId)
  }
}

export async function resetProjectCoverToAI(projectId: string): Promise<string | null> {
  const gen = bumpCoverGen(projectId)
  inFlight.add(projectId)
  attempted.add(projectId)
  try {
    const res = (await api.post(
      'utilities?resource=project-cover',
      { project_id: projectId, action: 'use-ai' },
      { timeout: 60_000 },
    )) as { url?: string | null }
    if ((coverGen.get(projectId) ?? 0) !== gen) return null
    if (typeof res?.url === 'string' && res.url) return storeCover(projectId, res.url, true)
    return null
  } finally {
    if ((coverGen.get(projectId) ?? 0) === gen) inFlight.delete(projectId)
  }
}

export function useProjectCover(
  project: { id: string; metadata?: Record<string, unknown> | null } | null | undefined,
  noteThumb?: string | null,
): string | null {
  const projectId = project?.id
  const coverSource = (project?.metadata as { cover_source?: string } | null | undefined)?.cover_source
  const preferServerCover = coverSource === 'output' || coverSource === 'ai'
  const [signedCoverUrl, setSignedCoverUrl] = useState<string | null>(() =>
    projectId ? getCachedCover(projectId) : null,
  )

  useEffect(() => {
    if (!projectId) {
      setSignedCoverUrl(null)
      return
    }

    setSignedCoverUrl(getCachedCover(projectId))

    let subs = listeners.get(projectId)
    if (!subs) {
      subs = new Set()
      listeners.set(projectId, subs)
    }
    const handleUpdate = (url: string) => setSignedCoverUrl(url)
    subs.add(handleUpdate)

    const wantsServer = !noteThumb || preferServerCover
    if (wantsServer && !coverCache.has(projectId) && !attempted.has(projectId) && !inFlight.has(projectId)) {
      attempted.add(projectId)
      projectQueue.push(projectId)
      drainProjectCoverQueue()
    }

    return () => {
      subs?.delete(handleUpdate)
      if (subs && subs.size === 0) {
        listeners.delete(projectId)
      }
    }
  }, [projectId, noteThumb, preferServerCover])

  if (preferServerCover) {
    return signedCoverUrl || noteThumb || null
  }
  return noteThumb || signedCoverUrl || null
}

// Generated shelf covers are remembered between opens like project covers are,
// so the Likes page shows them at once and asks the server behind them.
const LIST_PERSIST_KEY = 'list-cover-urls:v1'
function readListPersisted(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(LIST_PERSIST_KEY) ?? '{}') as Record<string, string> } catch { return {} }
}
function persistListCover(listId: string, url: string) {
  try { localStorage.setItem(LIST_PERSIST_KEY, JSON.stringify({ ...readListPersisted(), [listId]: url })) } catch { /* private window */ }
}
function heldListCover(listId: string): string | null {
  const url = listCoverCache.get(listId) ?? readListPersisted()[listId] ?? null
  return url && signedUrlLive(url) ? url : null
}
const listCoverCache = new Map<string, string>()
const listInFlight = new Set<string>()
const listAttempted = new Set<string>()
const listListeners = new Map<string, Set<(url: string) => void>>()
const listQueue: string[] = []
let listActiveCount = 0
const MAX_CONCURRENT_LIST_COVERS = 2

function notifyListListeners(listId: string, url: string) {
  const subs = listListeners.get(listId)
  if (!subs) return
  for (const cb of subs) {
    cb(url)
  }
}

function drainListCoverQueue() {
  while (listActiveCount < MAX_CONCURRENT_LIST_COVERS && listQueue.length > 0) {
    const listId = listQueue.shift()!
    if (listCoverCache.has(listId) || listInFlight.has(listId)) continue
    listInFlight.add(listId)
    listActiveCount++
    void api
      .post('utilities?resource=list-cover', { list_id: listId }, { timeout: 60_000, invalidateCache: false })
      .then(res => {
        const url = (res as { url?: string | null } | null)?.url
        if (typeof url === 'string' && url) {
          const shown = stableSignedUrl(url)
          listCoverCache.set(listId, shown)
          persistListCover(listId, shown)
          notifyListListeners(listId, shown)
        }
      })
      .catch(() => {
        // Fallback placeholder remains visible if generation fails
      })
      .finally(() => {
        listInFlight.delete(listId)
        listActiveCount--
        drainListCoverQueue()
      })
  }
}

export function useListCover(
  list: { id: string } | null | undefined,
  needsCover: boolean,
): string | null {
  const listId = list?.id
  const [signedCoverUrl, setSignedCoverUrl] = useState<string | null>(() =>
    listId ? heldListCover(listId) : null,
  )

  useEffect(() => {
    if (!listId || !needsCover) {
      setSignedCoverUrl(listId ? heldListCover(listId) : null)
      return
    }

    setSignedCoverUrl(heldListCover(listId))

    let subs = listListeners.get(listId)
    if (!subs) {
      subs = new Set()
      listListeners.set(listId, subs)
    }
    const handleUpdate = (url: string) => setSignedCoverUrl(url)
    subs.add(handleUpdate)

    if (!heldListCover(listId) && !listAttempted.has(listId) && !listInFlight.has(listId)) {
      listAttempted.add(listId)
      listQueue.push(listId)
      drainListCoverQueue()
    }

    return () => {
      subs?.delete(handleUpdate)
      if (subs && subs.size === 0) {
        listListeners.delete(listId)
      }
    }
  }, [listId, needsCover])

  return signedCoverUrl
}
