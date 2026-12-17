/**
 * One project on the Made tab: its name, where it started (or, when the
 * pieces are older than any words, the first piece), how the making went
 * (howItGrew.ts: the first one, the longest quiet stretch and the comeback),
 * the pieces, and the ledger.
 *
 * A shelf with no words gets one button that walks through the pieces
 * without any, newest first, so a few words can go on each in a row.
 */

import { useNavigate } from 'react-router-dom'
import type { ProjectOutput } from '../../lib/projectOutputs'
import { whereItStarted } from '../../lib/whereItStarted'
import { firstMade, howItGrew, saysSomething } from '../../lib/howItGrew'
import { projectStage } from '../../lib/projectStage'
import { MadeTile } from './MadeTile'
import { StartedAs } from './StartedAs'
import { Ledger, type LedgerData } from './Ledger'
import type { Memory, Project } from '../../types'

/** Pieces with nothing said about them yet, in shelf order. */
export function wordless(list: ProjectOutput[], projectTitle: string): ProjectOutput[] {
  return list.filter(i => !saysSomething(i.note, projectTitle) && !saysSomething(i.title || i.link_meta?.title, projectTitle))
}

export function MadeGroup({ projectId, project, list, notes, ledger, bigUnderway, onOpen, onAddWords }: {
  projectId: string
  project: Project | undefined
  list: ProjectOutput[]
  notes: Memory[]
  ledger: LedgerData | undefined
  bigUnderway: boolean
  onOpen: (id: string) => void
  onAddWords: () => void
}) {
  const navigate = useNavigate()
  const title = project?.title ?? 'A project'
  const start = project ? whereItStarted(project, notes, firstMade(list)) : null
  const grew = howItGrew(list, start)
  const bare = wordless(list, title)
  const worded = list.length - bare.length

  return (
    <section className="space-y-3">
      <div className="space-y-1">
        <button className="type-lead text-left" onClick={() => navigate(`/projects/${projectId}`)}>{title}</button>
        <StartedAs start={start} />
        {grew && <p className="text-[13px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>{grew}</p>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {list.map(item => <MadeTile key={item.id} item={item} showNumber={list.length > 1} onOpen={() => onOpen(item.id)} />)}
      </div>
      {!ledger && list.length >= 2 && worded < 2 && bare.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>
            A line on two of these, what you tried or who it was for, and this will say what they show you can do.
          </p>
          <button type="button" className="quiet-pill" onClick={onAddWords}>Add a few words</button>
        </div>
      )}
      {ledger && (
        <Ledger
          projectId={projectId}
          ledger={ledger}
          offerBigger={!bigUnderway || (!!project && projectStage(project) === 'done')}
        />
      )}
    </section>
  )
}
