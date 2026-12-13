/**
 * "What these show" on the project page itself (gate, 13 Dec 2026: a
 * sketcher and a potter both wanted it beside their pieces, not only on the
 * Made tab). Same ledger as the Made tab (api/_lib/ledger.ts); with bare
 * photos it says how to get one, rather than staying silent.
 */

import { useEffect, useState } from 'react'
import { api } from '../../lib/apiClient'
import { Ledger, type LedgerData } from '../made/Ledger'
import { useProjectStore } from '../../stores/useProjectStore'
import { projectStage } from '../../lib/projectStage'
import { projectShape } from '../../lib/projectShape'
import type { Project } from '../../types'
import type { ProjectOutput } from '../../lib/projectOutputsOps'

export function ProjectLedger({ project, made }: { project: Project; made: ProjectOutput[] }) {
  const projects = useProjectStore(s => s.allProjects)
  const [ledger, setLedger] = useState<LedgerData | null>(null)
  const worded = made.filter(m => m.note?.trim() || m.title?.trim()).length
  const enough = made.length >= 2

  useEffect(() => {
    if (!enough || worded < 2) return
    let live = true
    api.get(`utilities?resource=ledger&project_id=${encodeURIComponent(project.id)}`, { timeout: 40_000 })
      .then(r => { if (live) setLedger(((r as { ledgers?: Record<string, LedgerData> }).ledgers ?? {})[project.id] ?? null) })
      .catch(() => {})
    return () => { live = false }
  }, [project.id, enough, worded])

  if (!enough) return null
  if (worded < 2) {
    return (
      <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>
        Add a few words to two pieces and this will say what they show you can do.
      </p>
    )
  }
  if (!ledger) return null
  const bigUnderway = projects.some(p => p.id !== project.id && projectStage(p) === 'active' && projectShape(p) === 'big')
  const offerBigger = projectStage(project) === 'done' || (!bigUnderway && !(projectStage(project) === 'active' && projectShape(project) === 'big'))
  return <Ledger projectId={project.id} ledger={ledger} offerBigger={offerBigger} />
}
