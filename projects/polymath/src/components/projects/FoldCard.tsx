/**
 * A section tucked behind one line: title, an optional hint ("12"), a
 * chevron. A project page has three areas that are always out (the name, the
 * Update box, where it stands); everything else sits behind one of these so
 * the page stays short and each area reads as its own thing.
 */

import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

export function FoldCard({ title, hint, defaultOpen = false, children }: {
  title: string
  hint?: string | null
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section aria-label={title} className="rounded-2xl" style={{ background: 'var(--raised)', border: '1px solid var(--edge-bold)' }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="w-full min-h-[56px] px-4 flex items-center justify-between gap-3 text-left"
      >
        <span className="text-[16px] font-semibold" style={{ color: 'var(--txt)' }}>{title}</span>
        <span className="flex items-center gap-2 text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>
          {hint}
          <ChevronDown className="h-4 w-4 transition-transform duration-200" style={{ transform: open ? 'rotate(180deg)' : undefined }} aria-hidden="true" />
        </span>
      </button>
      {open && <div className="px-4 pb-4">{children}</div>}
    </section>
  )
}
