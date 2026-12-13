/**
 * "Started as “…” · 2 March": the first words that led to a made thing
 * (whereItStarted.ts). Shown under a project on the Made tab and in Your
 * year, so the look-back shows how ideas grow, not a tally of wins.
 */

import { startedWhen, type Start } from '../../lib/whereItStarted'

export function StartedAs({ start }: { start: Start | null }) {
  if (!start) return null
  const when = startedWhen(start.at)
  return (
    <p className="text-[13px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
      Started as <span style={{ fontFamily: 'var(--brand-font-reading)', color: 'var(--txt)' }}>“{start.quote}”</span>
      {when && <span style={{ color: 'var(--brand-text-muted)' }}> · {when}</span>}
    </p>
  )
}
