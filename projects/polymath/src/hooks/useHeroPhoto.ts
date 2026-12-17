import { useEffect, useState } from 'react'
import { projectPhoto } from './useProjectPastel'
import { loadSpace } from '../lib/projectSpace'
import { photosOf } from '../lib/projectSpaceOps'
import type { Project } from '../types'

export function useHeroPhoto(project?: Project): string | null {
  const own = project ? projectPhoto(project) : null
  const [fromNotes, setFromNotes] = useState<string | null>(null)
  useEffect(() => {
    if (!project) { setFromNotes(null); return }
    let alive = true
    setFromNotes(null)
    if (own) return
    loadSpace(project.id)
      .then(d => {
        const first = photosOf(d).find(p => p.url)
        if (alive && first?.url) setFromNotes(first.url)
      })
      .catch(() => { /* no photo is fine */ })
    return () => { alive = false }
  }, [project?.id, own])
  return own ?? fromNotes
}
