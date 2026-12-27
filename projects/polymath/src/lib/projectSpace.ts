/**
 * A project's space, client side: read everything on it in one call
 * (`projects?resource=material`, api/_lib/project-space.ts), and add to it.
 *
 * Everything added here is an ordinary note filed under the project
 * (source_reference {type:'project', id}), so it also counts everywhere a
 * project's notes are read: the takes, "what it is now", the days touched.
 * Photos go through the usual note path (useMemoryStore.createMemory), which
 * uploads them and queues the note offline if the connection drops.
 */

import { api } from './apiClient'
import { stableSignedUrlsIn } from './signedUrlCache'
import { useMemoryStore } from '../stores/useMemoryStore'
import { PHOTO_ONLY_BODY, type SpaceData, type SpaceNote } from './projectSpaceOps'
import type { Memory } from '../types'

const SPACE_CACHE_KEY = 'project-space:v1'
const spaceMemCache = new Map<string, SpaceData>()

export function readCachedSpace(projectId: string): SpaceData | null {
  const hit = spaceMemCache.get(projectId)
  if (hit) return hit
  try {
    const raw = localStorage.getItem(`${SPACE_CACHE_KEY}:${projectId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SpaceData>
    const entry: SpaceData = {
      notes: Array.isArray(parsed.notes) ? stableSignedUrlsIn(parsed.notes) : [],
      made: Array.isArray(parsed.made) ? stableSignedUrlsIn(parsed.made) : [],
      made_available: !!parsed.made_available,
    }
    spaceMemCache.set(projectId, entry)
    return entry
  } catch {
    return null
  }
}

function writeCachedSpace(projectId: string, data: SpaceData) {
  spaceMemCache.set(projectId, data)
  try {
    localStorage.setItem(`${SPACE_CACHE_KEY}:${projectId}`, JSON.stringify(data))
  } catch { /* quota or private window */ }
}

export async function loadSpace(projectId: string, fresh = false): Promise<SpaceData> {
  // Same URL as last time for the same photo, so the browser's cache answers.
  const r = stableSignedUrlsIn(await api.get(`projects?resource=material&id=${encodeURIComponent(projectId)}${fresh ? `&t=${Date.now()}` : ''}`) as Partial<SpaceData>)
  const data: SpaceData = {
    notes: Array.isArray(r.notes) ? r.notes : [],
    made: Array.isArray(r.made) ? r.made : [],
    made_available: !!r.made_available,
  }
  writeCachedSpace(projectId, data)
  return data
}

/** The link cleaned and its page title, if the page gives one. Never throws. */
async function readLink(url: string): Promise<{ link: string; title?: string }> {
  try {
    const r = await api.post('projects?resource=material', { action: 'link-meta', url }, { timeout: 8000 }) as { link?: string; meta?: { title?: string } | null }
    return { link: r.link ?? url, title: r.meta?.title }
  } catch {
    return { link: url }
  }
}

/** What the page shows for a note it has just saved, before the server is asked again. */
function asSpaceNote(m: Memory, links: SpaceNote['links'] = []): SpaceNote {
  const body = (m.body ?? '').trim()
  return {
    id: m.id,
    text: body === PHOTO_ONLY_BODY ? '' : body.replace(/https?:\/\/\S+/g, '').trim(),
    at: m.created_at,
    images: m.image_urls ?? [],
    links,
    voice: false,
  }
}

const ref = (projectId: string) => ({ type: 'project' as const, id: projectId })

export async function addPhotos(projectId: string, files: File[], words: string): Promise<SpaceNote> {
  const m = await useMemoryStore.getState().createMemory({
    body: words.trim() || PHOTO_ONLY_BODY,
    image_files: files,
    source_reference: ref(projectId),
  })
  return asSpaceNote(m)
}

/** Returns null when the text isn't a full https:// link. */
export async function addLink(projectId: string, rawUrl: string, words: string): Promise<SpaceNote | null> {
  const typed = rawUrl.trim()
  const url = /^https:\/\//i.test(typed) ? typed : /^[\w-]+(\.[\w-]+)+(\/|$)/.test(typed) ? `https://${typed}` : ''
  if (!url) return null
  const { link, title } = await readLink(url)
  // The link goes in the body so it stays with the note wherever it's read;
  // the page's title rides in source_reference, which processing never rewrites.
  const m = await useMemoryStore.getState().createMemory({
    body: words.trim() ? `${words.trim()}\n${link}` : link,
    source_reference: { ...ref(projectId), url: link, ...(title ? { title } : {}) },
  })
  let domain = ''
  try { domain = new URL(link).hostname.replace(/^www\./, '') } catch { /* keep it blank */ }
  return asSpaceNote(m, [{ url: link, domain, ...(title ? { title } : {}) }])
}

/** Saves only what changed (words, photos); tags and filing are left alone. */
export async function editSpaceNote(id: string, change: { body: string; image_urls?: string[] }): Promise<void> {
  const res = await fetch(`/api/memories?id=${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(change),
  })
  if (!res.ok) throw new Error(`edit failed (${res.status})`)
}

export async function deleteSpaceNote(id: string): Promise<void> {
  await useMemoryStore.getState().deleteMemory(id)
}
