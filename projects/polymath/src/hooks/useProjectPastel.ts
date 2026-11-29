/**
 * A project's pastel: sampled from its photo once it loads, the
 * label-hashed one until then (and forever if there is no photo).
 */

import { useEffect, useState } from 'react'
import { cachedPastel, labelPastel, samplePastel, type Pastel } from '../lib/pastel'

interface PastelProject {
  title: string
  type?: string | null
  metadata?: { tags?: string[]; photos?: unknown } | null
}

/** The project's own photo, if it has one saved on it. */
export function projectPhoto(project: PastelProject | null, fallback?: string | null): string | null {
  const photos = project?.metadata?.photos
  if (Array.isArray(photos) && typeof photos[0] === 'string') return photos[0]
  return fallback ?? null
}

export function useProjectPastel(project: PastelProject, photoUrl?: string | null): Pastel {
  const url = projectPhoto(project, photoUrl)
  const label = labelPastel(project.metadata?.tags, project.type ?? undefined, project.title)
  const [sampled, setSampled] = useState<Pastel | null>(() => (url ? cachedPastel(url) ?? null : null))

  useEffect(() => {
    if (!url) { setSampled(null); return }
    let alive = true
    void samplePastel(url).then(p => { if (alive) setSampled(p) })
    return () => { alive = false }
  }, [url])

  return sampled ?? label
}
