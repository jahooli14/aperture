/** What the empty Search page offers: a few questions to ask, and recent searches. */
import { haptic } from '../../utils/haptics'

function Rows({ items, onPick }: { items: string[]; onPick: (q: string) => void }) {
  return (
    <ul style={{ borderTop: '1px solid var(--edge)' }}>
      {items.map(q => (
        <li key={q} style={{ borderBottom: '1px solid var(--edge)' }}>
          <button
            type="button"
            className="w-full text-left py-3 min-h-[48px] text-[15px] font-bold"
            style={{ color: 'var(--txt)' }}
            onClick={() => { haptic.light(); onPick(q) }}
          >
            {q}
          </button>
        </li>
      ))}
    </ul>
  )
}

export function SearchStarter({ questions, recent, onPick, onClearRecent }: {
  questions: string[]
  recent: string[]
  onPick: (q: string) => void
  onClearRecent: () => void
}) {
  return (
    <div className="pt-4 space-y-8">
      <section>
        <h2 className="text-[13px] mb-1" style={{ color: 'var(--brand-text-muted)' }}>Ask your notes</h2>
        <Rows items={questions} onPick={onPick} />
      </section>
      {recent.length > 0 && (
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>Recent</h2>
            <button type="button" className="text-[13px] min-h-[44px] px-1" style={{ color: 'var(--brand-text-muted)' }} onClick={onClearRecent}>
              Clear
            </button>
          </div>
          <Rows items={recent} onPick={onPick} />
        </section>
      )}
    </div>
  )
}
