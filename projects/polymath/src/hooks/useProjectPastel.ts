/**
 * A project's pastel: sampled from its photo once it loads, the
 * label-hashed one until then (and forever if there is no photo).
 */

import { labelPastel, type Pastel } from '../lib/pastel'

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

/** Craft-consistent pastel so projects of the same medium always share one clear colour. */
export function useProjectPastel(project: PastelProject, _photoUrl?: string | null): Pastel {
  return labelPastel(project.metadata?.tags, project.type ?? undefined, project.title)
}
