/**
 * The steps of a pulled thread, numbered on one rail, so it's plain that
 * "go further" was pressed and each press showed a new part. Earlier steps
 * are quiet and short; the current one is the big line. A long trail
 * folds its middle until tapped.
 */
import { useState, type ReactNode } from 'react'
import { trailView } from '../../lib/threadTrail'

function Dot({ n, now }: { n: number; now?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`relative z-10 shrink-0 w-[22px] h-[22px] rounded-full border-[1.5px] border-[#11152a] flex items-center justify-center text-[11px] font-bold ${now ? 'bg-[#11152a] text-[#f6e3a0]' : 'bg-[var(--butter)] text-[#11152a]'}`}
    >
      {n}
    </span>
  )
}

export function ThreadTrail({ earlier, children }: { earlier: string[]; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const view = trailView(earlier, open)
  const nowN = earlier.length + 1
  return (
    <ol className="relative mt-1" aria-label={`A thread, step ${nowN} of ${nowN}`}>
      {view.map(item => item.kind === 'step' ? (
        <li key={`s${item.n}`} className="relative flex gap-2.5 pb-2.5">
          <span aria-hidden="true" className="absolute left-[10px] top-[11px] bottom-[-11px] w-[1.5px] bg-[#11152a]/30" />
          <Dot n={item.n} />
          <button
            type="button"
            onClick={() => setOpen(o => !o)}
            className={`text-left text-[13px] leading-snug text-[#343a63] pt-[2px] ${open ? '' : 'line-clamp-2'}`}
          >
            {item.text}
          </button>
        </li>
      ) : (
        <li key="more" className="relative flex gap-2.5 pb-2.5">
          <span aria-hidden="true" className="absolute left-[10px] top-[11px] bottom-[-11px] w-[1.5px] bg-[#11152a]/30" />
          <span aria-hidden="true" className="relative z-10 shrink-0 w-[22px] flex justify-center text-[#11152a] text-[13px] leading-[22px] bg-[var(--butter)]">⋮</span>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="text-left text-[13px] font-semibold underline underline-offset-2 text-[#11152a] pt-[2px]"
          >
            {item.hidden} more step{item.hidden === 1 ? '' : 's'}
          </button>
        </li>
      ))}
      <li className="relative flex gap-2.5">
        <Dot n={nowN} now />
        <div className="min-w-0 flex-1">{children}</div>
      </li>
    </ol>
  )
}
