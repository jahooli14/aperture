/**
 * Standalone public "audience of one" piece proof card at `/piece/:token`.
 * No login required, no app chrome. Fetches only public-safe piece fields
 * via `/api/utilities?resource=public-piece&token=...`.
 */

import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ExternalLink, Headphones } from 'lucide-react'

interface PublicLinkMeta {
  title?: string
  image?: string
  site?: string
}

interface PublicPiece {
  id: string
  title: string | null
  note: string | null
  kind: 'image' | 'audio' | 'link' | string
  made_on: string | null
  link: string | null
  link_meta: PublicLinkMeta | null
  project_title: string | null
  url: string | null
}

function formatMadeOn(raw: string | null): string {
  if (!raw) return ''
  const d = new Date(raw.length === 10 ? `${raw}T12:00:00Z` : raw)
  if (Number.isNaN(d.getTime())) return raw
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

function hostnameOf(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, '')
  } catch {
    return link
  }
}

export function SharedPiecePage() {
  const { token } = useParams<{ token: string }>()
  const [piece, setPiece] = useState<PublicPiece | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) {
      setError('This link is not valid.')
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)

    fetch(`/api/utilities?resource=public-piece&token=${encodeURIComponent(token)}`)
      .then(async res => {
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.piece) {
          throw new Error(typeof data?.error === 'string' ? data.error : 'This link is not valid.')
        }
        return data.piece as PublicPiece
      })
      .then(p => {
        if (cancelled) return
        setPiece(p)
        const displayTitle = p.title || p.link_meta?.title || p.project_title || 'A piece'
        document.title = `${displayTitle} · Theseus`
      })
      .catch(err => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Could not load this piece.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [token])

  const displayTitle = piece?.title || piece?.link_meta?.title || 'Untitled piece'
  const dateLabel = formatMadeOn(piece?.made_on ?? null)

  return (
    <div
      className="min-h-[100dvh] px-4 py-8 sm:py-12 flex flex-col items-center justify-center"
      style={{ background: 'var(--brand-bg)', color: 'var(--txt)' }}
    >
      <div className="w-full max-w-lg space-y-5">
        {/* Wordmark */}
        <header className="flex items-center justify-between gap-2 px-1">
          <span
            className="font-mono text-[11px] uppercase tracking-[0.14em] font-semibold"
            style={{ color: 'var(--mut)' }}
          >
            Theseus · Proof
          </span>
          {dateLabel && (
            <span
              className="font-mono text-[11px] uppercase tracking-[0.1em]"
              style={{ color: 'var(--mut)' }}
            >
              {dateLabel}
            </span>
          )}
        </header>

        {loading ? (
          <div
            className="rounded-[18px] p-6 space-y-4"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--edge-bold)',
              boxShadow: 'var(--shadow-offset)',
            }}
          >
            <div className="h-56 w-full rounded-[12px]" style={{ background: 'var(--raised-2)' }} />
            <div className="h-6 w-2/3 rounded-md" style={{ background: 'var(--raised-2)' }} />
            <div className="h-4 w-full rounded-md" style={{ background: 'var(--raised-2)' }} />
          </div>
        ) : error || !piece ? (
          <div
            className="rounded-[18px] p-6 space-y-3"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--edge-bold)',
              boxShadow: 'var(--shadow-offset)',
            }}
          >
            <p
              className="font-mono text-[11px] uppercase tracking-[0.12em]"
              style={{ color: 'var(--mut)' }}
            >
              Private link
            </p>
            <h1 className="font-display text-[22px] font-bold leading-snug" style={{ color: 'var(--txt)' }}>
              {error ?? 'This piece is no longer available.'}
            </h1>
            <p className="text-[14px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
              Ask the person who sent it for a fresh link.
            </p>
          </div>
        ) : (
          <article
            className="rounded-[18px] overflow-hidden"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--edge-bold)',
              boxShadow: 'var(--shadow-offset)',
            }}
          >
            {/* Media proof plate */}
            {piece.kind === 'image' && piece.url && (
              <div
                className="p-3 sm:p-4 border-b"
                style={{ background: 'var(--raised-2)', borderColor: 'var(--edge-bold)' }}
              >
                <a
                  href={piece.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block rounded-[12px] overflow-hidden"
                  style={{ border: '1.5px solid var(--edge-bold)' }}
                >
                  <img
                    src={piece.url}
                    alt={displayTitle}
                    className="w-full max-h-[62vh] object-contain block"
                    style={{ background: 'var(--brand-bg)' }}
                  />
                </a>
              </div>
            )}

            {piece.kind === 'audio' && (
              <div
                className="p-4 sm:p-5 border-b space-y-3"
                style={{ background: 'var(--raised-2)', borderColor: 'var(--edge-bold)' }}
              >
                <div
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em]"
                  style={{ color: 'var(--mut)' }}
                >
                  <Headphones size={13} aria-hidden />
                  <span>Audio recording</span>
                </div>
                {piece.url ? (
                  <audio controls preload="metadata" src={piece.url} className="w-full" />
                ) : (
                  <p className="text-[13px]" style={{ color: 'var(--mut)' }}>
                    Audio file unavailable.
                  </p>
                )}
              </div>
            )}

            {piece.kind === 'link' && piece.link && (
              <div
                className="p-4 sm:p-5 border-b"
                style={{ background: 'var(--raised-2)', borderColor: 'var(--edge-bold)' }}
              >
                <a
                  href={piece.link}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-3.5 p-3.5 rounded-[14px] transition-transform active:scale-[0.99]"
                  style={{
                    background: 'var(--raised)',
                    border: '1.5px solid var(--edge-bold)',
                    boxShadow: 'var(--shadow-offset)',
                  }}
                >
                  {piece.link_meta?.image && (
                    <img
                      src={piece.link_meta.image}
                      alt=""
                      decoding="async"
                      onError={e => { e.currentTarget.style.display = 'none' }}
                      className="h-16 w-16 rounded-[10px] object-cover flex-shrink-0"
                      style={{ border: '1.5px solid var(--edge-bold)' }}
                    />
                  )}
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span
                      className="block text-[15px] font-semibold truncate"
                      style={{ color: 'var(--txt)' }}
                    >
                      {piece.link_meta?.title ?? piece.link}
                    </span>
                    <span
                      className="block font-mono text-[11px] truncate"
                      style={{ color: 'var(--mut)' }}
                    >
                      {piece.link_meta?.site ?? hostnameOf(piece.link)}
                    </span>
                  </span>
                  <span
                    className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0"
                    style={{
                      background: 'var(--peach)',
                      color: 'var(--ink)',
                      border: '1.5px solid var(--ink)',
                    }}
                  >
                    <ExternalLink size={15} aria-hidden />
                  </span>
                </a>
              </div>
            )}

            {/* Proof caption block */}
            <div className="p-5 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {piece.project_title && (
                  <span
                    className="inline-flex items-center px-2.5 py-1 rounded-full font-mono text-[11px] font-semibold uppercase tracking-[0.1em]"
                    style={{
                      background: 'var(--mint)',
                      color: 'var(--ink)',
                      border: '1.5px solid var(--ink)',
                    }}
                  >
                    {piece.project_title}
                  </span>
                )}
                {dateLabel && (
                  <span
                    className="font-mono text-[11px] uppercase tracking-[0.1em]"
                    style={{ color: 'var(--mut)' }}
                  >
                    Made {dateLabel}
                  </span>
                )}
              </div>

              <h1
                className="font-display text-[24px] sm:text-[26px] font-bold leading-snug"
                style={{ color: 'var(--txt)' }}
              >
                {displayTitle}
              </h1>

              {piece.note && (
                <p
                  className="font-serif text-[15px] leading-relaxed whitespace-pre-wrap"
                  style={{ color: 'var(--brand-text-secondary)' }}
                >
                  {piece.note}
                </p>
              )}
            </div>
          </article>
        )}
      </div>
    </div>
  )
}

export default SharedPiecePage
