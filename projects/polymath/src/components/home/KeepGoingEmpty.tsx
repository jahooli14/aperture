/**
 * KeepGoingEmpty — empty state for the "today's answer" slot on home
 * (TodaysAnswerCard) when there's no project to build an answer from yet.
 *
 * The hero-card rendering that used to live here (KeepGoingCard) has moved
 * into TodaysAnswerCard.tsx, merged with the redirect/steer mechanism —
 * see that file. This one export survives because the empty state didn't
 * need to change.
 */

import { useNavigate } from 'react-router-dom'
import { Zap } from 'lucide-react'

export function formatRelativeTime(dateStr?: string): string {
  if (!dateStr) return 'not started yet'
  const ms = Date.now() - new Date(dateStr).getTime()
  const days = Math.floor(ms / (1000 * 60 * 60 * 24))
  if (days === 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  if (days < 30) return `${Math.floor(days / 7)}w ago`
  return `${Math.floor(days / 30)}mo ago`
}

/** Empty state used by the priority slot when nothing is starred and by the
 *  recent slot when there are no active projects. Pulled out so the same
 *  visual sits in both holes. */
export function KeepGoingEmpty({
  message,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
  secondaryDisabled,
}: {
  message?: string
  actionLabel?: string
  onAction?: () => void
  secondaryLabel?: string
  onSecondaryAction?: () => void
  secondaryDisabled?: boolean
}) {
  const navigate = useNavigate()
  const handleAction = onAction ?? (() => navigate('/projects'))
  return (
    <div
      className="rounded-2xl p-6 flex flex-col items-center justify-center text-center"
      style={{
        background: 'var(--raised)',
        border: '1.5px solid var(--edge-bold)',
        boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.16)',
        minHeight: '180px',
      }}
    >
      <Zap className="h-7 w-7 text-[var(--brand-primary)] opacity-70 mb-3" />
      <p className="text-[15px] font-medium text-[var(--txt)] max-w-sm">
        {message ?? 'No active projects yet'}
      </p>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={handleAction}
          className="px-4 py-2 rounded-xl text-[13px] font-bold border-[1.5px] border-[#11152a] transition-transform active:scale-[0.98]"
          style={{ background: 'var(--peach)', color: '#11152a' }}
        >
          {actionLabel ?? 'Open projects'}
        </button>
        {secondaryLabel && onSecondaryAction && (
          <button
            type="button"
            disabled={secondaryDisabled}
            onClick={onSecondaryAction}
            className="px-3 py-2 text-[13px] font-medium text-[var(--brand-text-secondary)] hover:text-[var(--txt)] underline underline-offset-2 disabled:opacity-60"
          >
            {secondaryLabel}
          </button>
        )}
      </div>
    </div>
  )
}
