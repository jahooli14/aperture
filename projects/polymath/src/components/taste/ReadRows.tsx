/** Articles as quiet rows: title, then where it is from and how long. Tap to read. */

import { Link } from 'react-router-dom'
import type { Article } from '../../types/reading'
import { readMeta } from '../../lib/savedReads'

export function ReadRows({ articles, empty }: { articles: Article[]; empty?: string }) {
  if (articles.length === 0) {
    return empty ? <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>{empty}</p> : null
  }
  return (
    <div className="glass-card px-4">
      {articles.map((a, i) => (
        <Link
          key={a.id}
          to={`/reading/${a.id}`}
          className="block py-3.5 min-h-[44px]"
          style={i > 0 ? { borderTop: '1px solid var(--edge)' } : undefined}
        >
          <p className="type-lead line-clamp-2" style={{ color: 'var(--txt)' }}>{a.title || a.url}</p>
          <p className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>{readMeta(a)}</p>
        </Link>
      ))}
    </div>
  )
}
