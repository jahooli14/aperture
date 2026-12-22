/** Search results as dividered rows: kind in small muted text, title, one snippet. */
import { Search } from 'lucide-react'
import { EmptyState } from '../ui/empty-state'
import type { SearchResult } from '../../lib/searchOffline'

const KIND: Record<SearchResult['type'], string> = {
  memory: 'Note',
  project: 'Project',
  article: 'Reading',
  suggestion: 'Taste',
  episode: 'Podcast',
}

export function SearchAnswer({ text }: { text: string }) {
  return (
    <div className="mb-6 p-4 rounded-[14px]" style={{ background: 'var(--butter)', color: '#11152a', border: '1px solid #11152a' }}>
      <p className="text-[13px] font-bold mb-1.5">From your notes</p>
      <p className="text-[15px] leading-relaxed" style={{ fontFamily: 'var(--brand-font-reading)' }}>{text}</p>
    </div>
  )
}

export function SearchResultList({ results, onOpen, empty }: {
  results: SearchResult[]
  onOpen: (r: SearchResult) => void
  empty: { text: string; actionLabel: string; onAction: () => void }
}) {
  if (results.length === 0) {
    return (
      <EmptyState
        icon={Search}
        title="No matches"
        description={empty.text}
        action={<button type="button" className="text-[15px] font-bold underline min-h-[44px]" onClick={empty.onAction}>{empty.actionLabel}</button>}
      />
    )
  }
  return (
    <ul style={{ borderTop: '1px solid var(--edge)' }}>
      {results.map((r, i) => (
        <li key={`${r.type}-${r.id}-${i}`} style={{ borderBottom: '1px solid var(--edge)' }}>
          <button type="button" onClick={() => onOpen(r)} className="w-full text-left py-4 min-h-[56px]">
            <span className="block text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>{KIND[r.type]}</span>
            <span className="block text-[17px] font-bold leading-snug line-clamp-2 mt-0.5" style={{ color: 'var(--txt)' }}>{r.title}</span>
            {(r.body || r.description) && (
              <span
                className="block text-[15px] leading-relaxed line-clamp-2 mt-1"
                style={{ fontFamily: 'var(--brand-font-reading)', color: 'var(--brand-text-secondary)' }}
              >
                {r.body || r.description}
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  )
}

export function SearchSkeleton() {
  return (
    <div aria-label="Searching" className="space-y-0" style={{ borderTop: '1px solid var(--edge)' }}>
      {[0, 1, 2].map(i => (
        <div key={i} className="py-4 space-y-2" style={{ borderBottom: '1px solid var(--edge)' }}>
          <div className="h-3 w-12 rounded" style={{ background: 'var(--edge)' }} />
          <div className="h-5 w-3/5 rounded" style={{ background: 'var(--edge)' }} />
          <div className="h-4 w-4/5 rounded" style={{ background: 'var(--edge)' }} />
        </div>
      ))}
    </div>
  )
}
