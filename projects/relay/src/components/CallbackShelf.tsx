import { useState } from 'react'
import { typesetInline } from '../lib/typeset'
import type { StoryCallback } from '../lib/callbacks'

const PAGE_SIZE = 3

/**
 * Quiet margin reminders of earlier characters, places, and loose threads from
 * the story index. Tapping a pill peeks at the exact line they last appeared
 * in — making it effortless to loop back without leaving the composer.
 */
export function CallbackShelf({
  callbacks,
  onJumpToLine,
  onOpenIndex,
}: {
  callbacks: StoryCallback[]
  onJumpToLine: (position: number) => void
  onOpenIndex?: () => void
}) {
  const [offset, setOffset] = useState(0)
  const [selectedName, setSelectedName] = useState<string | null>(null)

  if (callbacks.length === 0) return null

  const visible = callbacks.slice(offset, offset + PAGE_SIZE)
  const canCycle = callbacks.length > PAGE_SIZE
  const selected = selectedName
    ? callbacks.find((c) => c.name === selectedName) ?? null
    : null

  function cycle() {
    setSelectedName(null)
    setOffset((prev) => (prev + PAGE_SIZE >= callbacks.length ? 0 : prev + PAGE_SIZE))
  }

  return (
    <div className="mb-3 rounded-lg border border-rule/80 bg-sunk/55 px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[0.62rem] font-semibold uppercase tracking-[0.12em] text-muted">
          Loop back in · Not seen lately
        </span>
        <div className="flex items-center gap-2">
          {canCycle && (
            <button
              type="button"
              onClick={cycle}
              className="text-[0.68rem] font-medium text-muted hover:text-ink"
            >
              Others ↻
            </button>
          )}
          {onOpenIndex && (
            <button
              type="button"
              onClick={onOpenIndex}
              className="text-[0.68rem] font-medium text-muted hover:text-ink"
            >
              Index →
            </button>
          )}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {visible.map((item) => {
          const active = selected?.name === item.name
          return (
            <button
              key={`${item.kind}-${item.name}`}
              type="button"
              aria-expanded={active}
              onClick={() => setSelectedName(active ? null : item.name)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                active
                  ? 'border-accent bg-accent/10 font-medium text-ink'
                  : 'border-rule bg-card text-ink hover:border-ink/35'
              }`}
            >
              <span>{item.name}</span>
              <span className="text-[0.64rem] tabular-nums text-faint">{item.ago} ago</span>
            </button>
          )
        })}
      </div>

      {selected && (
        <div className="mt-2.5 border-t border-rule/75 pt-2.5 text-xs">
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-semibold text-ink">
              {selected.name}{' '}
              <span className="font-normal text-faint">
                · {selected.kind} · last at line {selected.lastPosition}
              </span>
            </p>
            <button
              type="button"
              onClick={() => onJumpToLine(selected.lastPosition)}
              className="shrink-0 font-medium text-accent hover:underline"
            >
              Line {selected.lastPosition} →
            </button>
          </div>
          {selected.note && <p className="mt-1 text-muted">{selected.note}</p>}
          {selected.lastLine && (
            <blockquote
              className="prose-story mt-1.5 border-l-2 pl-2.5 text-[0.84rem] italic text-body"
              style={{ borderColor: 'rgb(var(--rule))' }}
            >
              &ldquo;{typesetInline(selected.lastLine.body)}&rdquo;
              <span className="ml-1.5 not-italic text-[0.68rem] text-faint">
                — {selected.lastLine.display_name}
              </span>
            </blockquote>
          )}
        </div>
      )}
    </div>
  )
}
