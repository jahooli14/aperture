/**
 * Resolves a project's cover image: prefers an attached note thumbnail,
 * otherwise fetches or generates an AI Risograph cover illustration via
 * `POST /api/utilities?resource=project-cover` at most once per project per
 * session using a module-level cache and in-flight set.
 */

import { useEffect, useState } from 'react'
import { api } from '../lib/apiClient'

const coverCache = new Map<string, string>()
const inFlight = new Set<string>()
const attempted = new Set<string>()
const listeners = new Map<string, Set<(url: string) => void>>()

function notifyListeners(projectId: string, url: string) {
  const subs = listeners.get(projectId)
  if (!subs) return
  for (const cb of subs) {
    cb(url)
  }
}

export async function regenerateProjectCover(projectId: string): Promise<string | null> {
  inFlight.add(projectId)
  attempted.add(projectId)
  try {
    const res = (await api.post(
      'utilities?resource=project-cover',
      { project_id: projectId, force: true },
      { timeout: 60_000 },
    )) as { url?: string | null }
    if (typeof res?.url === 'string' && res.url) {
      coverCache.set(projectId, res.url)
      notifyListeners(projectId, res.url)
      return res.url
    }
    return null
  } finally {
    inFlight.delete(projectId)
  }
}

export function useProjectCover(
  project: { id: string } | null | undefined,
  noteThumb?: string | null,
): string | null {
  const projectId = project?.id
  const [signedCoverUrl, setSignedCoverUrl] = useState<string | null>(() =>
    projectId ? coverCache.get(projectId) ?? null : null,
  )

  useEffect(() => {
    if (!projectId) {
      setSignedCoverUrl(null)
      return
    }

    setSignedCoverUrl(coverCache.get(projectId) ?? null)

    let subs = listeners.get(projectId)
    if (!subs) {
      subs = new Set()
      listeners.set(projectId, subs)
    }
    const handleUpdate = (url: string) => setSignedCoverUrl(url)
    subs.add(handleUpdate)

    if (!noteThumb && !coverCache.has(projectId) && !attempted.has(projectId) && !inFlight.has(projectId)) {
      attempted.add(projectId)
      inFlight.add(projectId)
      void api
        .post('utilities?resource=project-cover', { project_id: projectId }, { timeout: 60_000 })
        .then(res => {
          const url = (res as { url?: string | null } | null)?.url
          if (typeof url === 'string' && url) {
            coverCache.set(projectId, url)
            notifyListeners(projectId, url)
          }
        })
        .catch(() => {
          // Fallback SVG motif remains visible if generation fails
        })
        .finally(() => {
          inFlight.delete(projectId)
        })
    }

    return () => {
      subs?.delete(handleUpdate)
      if (subs && subs.size === 0) {
        listeners.delete(projectId)
      }
    }
  }, [projectId, noteThumb])

  return noteThumb || signedCoverUrl || null
}
