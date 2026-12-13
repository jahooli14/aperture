/**
 * Which morning the weekly pick-up push comes (api/_lib/weekend-nudge.ts).
 * Saturday unless they pick another: shift workers sleep through Saturday
 * mornings (gate, 13 Dec 2026).
 */

import { NUDGE_DAYS } from '../../lib/push'

const ORDER = [1, 2, 3, 4, 5, 6, 0]

export function NudgeDayPicker({ day, onPick, disabled = false }: { day: number; onPick: (d: number) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Which morning">
      {ORDER.map(d => (
        <button
          key={d}
          type="button"
          role="radio"
          aria-checked={d === day}
          aria-label={NUDGE_DAYS[d]}
          data-on={d === day}
          disabled={disabled}
          onClick={() => onPick(d)}
          className="quiet-pill min-h-[40px] min-w-[48px]"
        >
          {NUDGE_DAYS[d].slice(0, 3)}
        </button>
      ))}
    </div>
  )
}
