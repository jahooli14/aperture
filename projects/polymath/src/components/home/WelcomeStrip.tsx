import { X, Compass, Mic, Layers } from 'lucide-react'
import { useBreadcrumbHint } from '../../lib/breadcrumbs'

/**
 * Lightweight, non-blocking "Quick look around" paper strip shown on Today
 * until the user dismisses it (or reset from Settings).
 */
export function WelcomeStrip() {
  const [visible, dismiss] = useBreadcrumbHint('welcome_strip')

  if (!visible) return null

  return (
    <section
      aria-label="Quick look around"
      className="rounded-[16px] p-4 border-[1.5px] border-[var(--edge-bold)] relative"
      style={{
        background: 'var(--raised)',
        boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.18)',
      }}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--mut)]">
          how this works
        </p>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss quick guide"
          className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 rounded-full flex items-center justify-center text-[var(--mut)] hover:text-[var(--txt)] hover:bg-[var(--raised-2)] transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div
          className="rounded-xl p-3 border-[1.5px] border-[#11152a]/20"
          style={{ background: 'var(--butter)' }}
        >
          <div className="flex items-center gap-1.5 text-[#11152a] font-semibold text-[13px]">
            <Compass className="h-3.5 w-3.5 shrink-0" />
            <span>1. Carry a question</span>
          </div>
          <p className="text-[12px] text-[#343a63] mt-1 leading-snug">
            One small question from your notes to mull over on a walk.
          </p>
        </div>

        <div
          className="rounded-xl p-3 border-[1.5px] border-[#11152a]/20"
          style={{ background: 'var(--mint)' }}
        >
          <div className="flex items-center gap-1.5 text-[#11152a] font-semibold text-[13px]">
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span>2. Update when you stop</span>
          </div>
          <p className="text-[12px] text-[#343a63] mt-1 leading-snug">
            Say where you got to — your next small move updates from it.
          </p>
        </div>

        <div
          className="rounded-xl p-3 border-[1.5px] border-[#11152a]/20"
          style={{ background: 'var(--peach)' }}
        >
          <div className="flex items-center gap-1.5 text-[#11152a] font-semibold text-[13px]">
            <Mic className="h-3.5 w-3.5 shrink-0" />
            <span>3. Drop a note anytime</span>
          </div>
          <p className="text-[12px] text-[#343a63] mt-1 leading-snug">
            Tap + below (or hold it to talk) to add a thought, project, read, or shelf item.
          </p>
        </div>
      </div>
    </section>
  )
}
