/**
 * Your year's opener: what your ideas became. Each project something was
 * made on in the last twelve months, the words it started as, and a few of
 * the pieces. No counts and no ranking (owner, 13 Dec 2026: inspire, don't
 * make people boastful). Hidden when nothing was made.
 */

import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { listOutputs, type ProjectOutput } from '../../lib/projectOutputs'
import { whereItStarted } from '../../lib/whereItStarted'
import { MadeTile } from '../made/MadeTile'
import { StartedAs } from '../made/StartedAs'
import type { Memory, Project } from '../../types'

const YEAR_MS = 365 * 86_400_000
const SHOW = 3

export function WhatGrew({ notes, projects }: { notes: Memory[]; projects: Project[] }) {
  const navigate = useNavigate()
  const [items, setItems] = useState<ProjectOutput[]>([])

  useEffect(() => {
    let cancelled = false
    listOutputs().then(r => { if (!cancelled) setItems(r.items) }).catch(() => {})
    return () => { cancelled = true }
  }, [])

  const groups = useMemo(() => {
    const cutoff = new Date(Date.now() - YEAR_MS).toISOString().slice(0, 10)
    const by = new Map<string, ProjectOutput[]>()
    for (const i of items) {
      if (i.made_on < cutoff) continue
      by.set(i.project_id, [...(by.get(i.project_id) ?? []), i])
    }
    return [...by.entries()]
      .map(([id, list]) => ({ project: projects.find(p => p.id === id), list }))
      .filter((g): g is { project: Project; list: ProjectOutput[] } => !!g.project)
      .sort((a, b) => b.list[0].made_on.localeCompare(a.list[0].made_on))
  }, [items, projects])

  if (!groups.length) return null

  return (
    <section aria-label="What your ideas became" className="space-y-5">
      <h2 className="eyebrow" style={{ color: 'var(--brand-text-muted)' }}>What your ideas became</h2>
      {groups.map(({ project, list }) => (
        <div key={project.id} className="space-y-2">
          <button type="button" className="type-lead text-left" onClick={() => navigate(`/projects/${project.id}`)}>
            {project.title}
          </button>
          <StartedAs start={whereItStarted(project, notes)} />
          <div className="grid grid-cols-3 gap-2">
            {list.slice(0, SHOW).map(item => (
              <MadeTile key={item.id} item={item} showNumber={false} onOpen={() => navigate(`/projects/${project.id}`)} />
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}
