/**
 * Articles as tactile print rows: cover thumbnail when available, title,
 * Literata excerpt snippet, source/read-time metadata, and a clear `→`
 * affordance. Tap to read.
 */

import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import type { Article } from '../../types/reading'
import { readMeta } from '../../lib/savedReads'

export function ReadRows({ articles, empty }: { articles: Article[]; empty?: string }) {
  if (articles.length === 0) {
    return empty ? <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>{empty}</p> : null
  }
  return (
    <div
      className="rounded-[14px] overflow-hidden divide-y"
      style={{
        background: 'var(--raised)',
        border: '1.5px solid var(--edge-bold)',
        boxShadow: '3px 3px 0 rgba(0, 0, 0, 0.3)',
      }}
    >
      {articles.map(a => (
        <Link
          key={a.id}
          to={`/reading/${a.id}`}
          className="flex items-center gap-3.5 px-4 py-3.5 min-h-[44px] transition-colors hover:bg-white/[0.03] group"
          style={{ borderColor: 'var(--edge)' }}
        >
          {a.thumbnail_url && (
            <img
              src={a.thumbnail_url}
              alt=""
              loading="lazy"
              className="w-16 h-16 rounded-[10px] object-cover flex-shrink-0 border"
              style={{ borderColor: 'var(--edge-bold)' }}
            />
          )}
          <div className="flex-1 min-w-0">
            <p className="card-title text-[16px] leading-snug line-clamp-2" style={{ color: 'var(--txt)' }}>
              {a.title || a.url}
            </p>
            {a.excerpt && (
              <p
                className="text-[13.5px] leading-snug mt-1 line-clamp-1"
                style={{
                  fontFamily: 'var(--brand-font-reading, Literata, Georgia, serif)',
                  color: 'var(--brand-text-secondary)',
                }}
              >
                {a.excerpt}
              </p>
            )}
            <p
              className="text-[12px] mt-1"
              style={{
                fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)',
                color: 'var(--brand-text-muted)',
              }}
            >
              {readMeta(a)}
            </p>
          </div>
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 transition-transform group-hover:translate-x-0.5"
            style={{
              background: 'var(--raised-2)',
              color: 'var(--txt)',
              border: '1px solid var(--edge-bold)',
            }}
            aria-hidden="true"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </Link>
      ))}
    </div>
  )
}
