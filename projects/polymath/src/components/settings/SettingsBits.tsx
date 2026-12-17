/** Small shared pieces for the Settings page: a fold, a repair row, a time picker. */
import type { ReactNode } from 'react'
import { ChevronDown, RefreshCw } from 'lucide-react'

/** A rarely used group, folded behind one quiet row. */
export function Fold({ id, title, open, onToggle, children }: {
  id: string; title: string; open: boolean; onToggle: () => void; children: ReactNode
}) {
  return (
    <section id={id} className="scroll-mt-4 border-b border-[var(--edge)]">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="row-press w-full flex items-center justify-between text-left min-h-[52px] text-[15px] font-semibold"
        style={{ color: 'var(--txt)' }}
      >
        {title}
        <ChevronDown
          className="h-5 w-5 transition-transform"
          aria-hidden
          style={{ color: 'var(--brand-text-muted)', transform: open ? 'rotate(180deg)' : 'none' }}
        />
      </button>
      {open && <div className="pb-6 pt-1">{children}</div>}
    </section>
  )
}

/** One repair job: a title, one plain line, tap to run. */
export function RepairRow({ title, note, busy, onClick }: {
  title: string; note: string; busy?: boolean; onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="row-press glass-card-subtle w-full min-h-[44px] flex items-center gap-3 px-4 py-3 text-left disabled:opacity-60"
    >
      <span className="flex-1 min-w-0">
        <span className="block text-[15px]" style={{ color: 'var(--txt)' }}>{title}</span>
        <span className="block text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>{note}</span>
      </span>
      {busy && <RefreshCw className="h-4 w-4 animate-spin shrink-0" aria-hidden style={{ color: 'var(--brand-text-muted)' }} />}
    </button>
  )
}

/** A two-digit number picker for an hour or a minute. */
export function TimeSelect({ label, value, options, onChange }: {
  label: string; value: number; options: number[]; onChange: (n: number) => void
}) {
  return (
    <select
      value={value}
      onChange={e => onChange(Number(e.target.value))}
      aria-label={label}
      className="min-h-[44px] rounded-xl px-3 text-[14px] font-medium"
      style={{ background: 'var(--raised-2)', color: 'var(--txt)', border: '1.5px solid var(--edge-bold)' }}
    >
      {options.map(n => (
        <option key={n} value={n} style={{ background: 'var(--brand-bg)' }}>{String(n).padStart(2, '0')}</option>
      ))}
    </select>
  )
}
