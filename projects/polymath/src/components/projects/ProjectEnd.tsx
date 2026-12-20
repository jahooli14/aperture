/**
 * "An end in mind", only when there is one (never asked for, never an empty
 * field: CLAUDE.md "Never ask what done looks like"). Tap to change it or the
 * target date; clearing the words removes it. Lives on the page, not in a sheet.
 */

import { useProjectStore } from '../../stores/useProjectStore'
import { InlineEdit } from './InlineEdit'
import type { Project } from '../../types'

const muted = { color: 'var(--brand-text-muted)' }

function longDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00`)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function ProjectEnd({ project }: { project: Project }) {
  const update = useProjectStore(s => s.updateProject)
  const goal = (project.metadata?.end_goal as string | undefined)?.trim() ?? ''
  const date = (project.metadata?.target_date as string | undefined) ?? ''
  if (!goal) return null

  const patch = (next: Record<string, unknown>) => update(project.id, { metadata: { ...project.metadata, ...next } })

  return (
    <div className="space-y-1.5">
      <p className="eyebrow">An end in mind</p>
      <InlineEdit
        value={goal}
        label="the end in mind"
        allowEmpty
        display={<span className="text-[15px] leading-snug" style={{ color: 'var(--brand-text-primary)' }}>{goal}</span>}
        onSave={next => patch(next ? { end_goal: next, end_goal_source: 'manual' } : { end_goal: undefined, target_date: undefined })}
      />
      <InlineEdit
        value={date}
        label="target date"
        inputType="date"
        allowEmpty
        display={<span className="text-[13px]" style={muted}>{date ? `Aiming for ${longDay(date)}` : 'Add a target date'}</span>}
        onSave={next => patch({ target_date: next || undefined })}
      />
    </div>
  )
}
