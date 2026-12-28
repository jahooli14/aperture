/**
 * Taste: what you're into. Two clean views — Shelves (what's on now, your
 * shelves, favourites) and Reading (paste a link, Saved / Good / Archived
 * articles, and something found for you to read).
 */

import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Star, Loader2 } from 'lucide-react'
import { useAuthContext } from '../contexts/AuthContext'
import { SignInNudge } from '../components/SignInNudge'
import { useListStore } from '../stores/useListStore'
import { useReadingStore } from '../stores/useReadingStore'
import { useShallow } from 'zustand/react/shallow'
import { useArticleIntake } from '../hooks/useArticleIntake'
import { CreateListDialog } from '../components/lists/CreateListDialog'
import { PasteLink } from '../components/taste/PasteLink'
import { FindToRead } from '../components/taste/FindToRead'
import { ReadRows } from '../components/taste/ReadRows'
import { labelPastel } from '../lib/pastel'
import { ListIcon } from '../lib/listTheme'
import { hostOf, isGood, savedToRead } from '../lib/savedReads'
import { useListCover } from '../hooks/useProjectCover'
import type { List, ListType } from '../types'

type TasteTab = 'shelves' | 'reading'
type ReadingFilter = 'saved' | 'good' | 'archived'

const TASTE_TABS: { id: TasteTab; label: string }[] = [
  { id: 'shelves', label: 'Shelves' },
  { id: 'reading', label: 'Reading' },
]

const READING_FILTERS: { id: ReadingFilter; label: string }[] = [
  { id: 'saved', label: 'Saved' },
  { id: 'good', label: 'Good' },
  { id: 'archived', label: 'Archived' },
]

const READING_EMPTY: Record<ReadingFilter, string> = {
  saved: 'Nothing saved yet. Paste a link above, or find one below.',
  good: 'Nothing marked good yet. Tap "This was good" at the end of an article and it lands here.',
  archived: 'Archive is empty. Articles you archive live here.',
}

const READING_PAGE = 20

interface ActiveItem {
  id: string
  list_id: string
  content: string
  metadata?: Record<string, any> | null
  list?: { title?: string; type?: string }
}

let cachedActiveItems: ActiveItem[] = []
let cachedActiveItemsAt = 0

const TYPE_WORD: Record<string, string> = {
  film: 'Film', book: 'Book', music: 'Record', place: 'Place', game: 'Game', tech: 'Tech', event: 'Event', quote: 'Phrase',
}

function ShelfRisographArt({ type, title }: { type?: string; title?: string }) {
  const kind = (type || '').toLowerCase()
  const label = (title || '').toLowerCase()
  const resolved =
    kind === 'film' || /\b(film|movie|cinema|tv|show)\b/.test(label) ? 'film' :
    kind === 'book' || /\b(book|read|novel|essay)\b/.test(label) ? 'book' :
    kind === 'music' || /\b(music|album|record|vinyl|song)\b/.test(label) ? 'music' :
    kind === 'place' || /\b(place|city|walk|travel|cafe|bar)\b/.test(label) ? 'place' :
    kind === 'quote' || /\b(quote|line|phrase|word)\b/.test(label) ? 'quote' :
    'index'

  return (
    <svg
      viewBox="0 0 240 135"
      className="w-full h-full block"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="240" height="135" fill="#f7f3ea" />
      <pattern id={`dots-${resolved}-${title || 'x'}`} width="12" height="12" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r="0.9" fill="#11152a" fillOpacity="0.14" />
      </pattern>
      <rect width="240" height="135" fill={`url(#dots-${resolved}-${title || 'x'})`} />

      {resolved === 'film' && (
        <g transform="translate(36 22)">
          <rect x="6" y="6" width="168" height="90" rx="6" fill="#f3b6a0" />
          <rect x="0" y="0" width="168" height="90" rx="6" fill="#fffdf8" stroke="#11152a" strokeWidth="2.2" />
          <line x1="22" y1="0" x2="22" y2="90" stroke="#11152a" strokeWidth="1.8" />
          <line x1="146" y1="0" x2="146" y2="90" stroke="#11152a" strokeWidth="1.8" />
          {[10, 29, 48, 67].map(y => (
            <g key={y}>
              <rect x="6" y={y} width="10" height="11" rx="2" fill="#11152a" />
              <rect x="152" y={y} width="10" height="11" rx="2" fill="#11152a" />
            </g>
          ))}
          <circle cx="84" cy="45" r="21" fill="#f7dc79" stroke="#11152a" strokeWidth="2" />
          <polygon points="79,36 95,45 79,54" fill="#11152a" />
        </g>
      )}

      {resolved === 'book' && (
        <g transform="translate(42 24)">
          <path d="M8 14 C36 6, 62 8, 82 18 L82 90 C62 80, 36 78, 8 86 Z" fill="#b4dfca" />
          <path d="M156 14 C128 6, 102 8, 82 18 L82 90 C102 80, 128 78, 156 86 Z" fill="#f7dc79" />
          <path d="M4 10 C32 2, 58 4, 78 14 L78 86 C58 76, 32 74, 4 82 Z" fill="#fffdf8" stroke="#11152a" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M152 10 C124 2, 98 4, 78 14 L78 86 C98 76, 124 74, 152 82 Z" fill="#fffdf8" stroke="#11152a" strokeWidth="2.2" strokeLinejoin="round" />
          <line x1="20" y1="30" x2="62" y2="33" stroke="#11152a" strokeWidth="2" strokeLinecap="round" />
          <line x1="20" y1="45" x2="60" y2="48" stroke="#11152a" strokeWidth="2" strokeLinecap="round" />
          <line x1="20" y1="60" x2="50" y2="62" stroke="#11152a" strokeWidth="2" strokeLinecap="round" />
          <line x1="94" y1="33" x2="136" y2="30" stroke="#11152a" strokeWidth="2" strokeLinecap="round" />
          <line x1="94" y1="48" x2="130" y2="45" stroke="#11152a" strokeWidth="2" strokeLinecap="round" />
          <path d="M114 9 L126 9 L126 42 L120 36 L114 42 Z" fill="#f3b6a0" stroke="#11152a" strokeWidth="1.8" strokeLinejoin="round" />
        </g>
      )}

      {resolved === 'music' && (
        <g transform="translate(55 12)">
          <circle cx="70" cy="58" r="46" fill="#d8c8f5" />
          <circle cx="64" cy="54" r="46" fill="#11152a" />
          <circle cx="64" cy="54" r="36" fill="none" stroke="#f7f3ea" strokeWidth="1.2" strokeDasharray="18 6" />
          <circle cx="64" cy="54" r="26" fill="none" stroke="#f7f3ea" strokeWidth="1.2" strokeDasharray="12 8" />
          <circle cx="64" cy="54" r="16" fill="#f7dc79" stroke="#11152a" strokeWidth="1.8" />
          <circle cx="64" cy="54" r="4" fill="#11152a" />
        </g>
      )}

      {resolved === 'place' && (
        <g transform="translate(46 18)">
          <circle cx="78" cy="52" r="40" fill="#bad8f5" />
          <circle cx="72" cy="48" r="40" fill="#fffdf8" stroke="#11152a" strokeWidth="2.2" />
          <polygon points="72,18 81,48 72,78 63,48" fill="#f3b6a0" stroke="#11152a" strokeWidth="1.8" strokeLinejoin="round" />
          <polygon points="72,18 81,48 72,48" fill="#11152a" />
          <circle cx="72" cy="48" r="4.5" fill="#fffdf8" stroke="#11152a" strokeWidth="1.8" />
        </g>
      )}

      {resolved === 'quote' && (
        <g transform="translate(56 28)">
          <text x="8" y="68" fontFamily="Georgia, serif" fontSize="92" fontWeight="700" fill="#f7dc79">“</text>
          <text x="2" y="64" fontFamily="Georgia, serif" fontSize="92" fontWeight="700" fill="#11152a">“</text>
          <line x1="62" y1="34" x2="128" y2="34" stroke="#11152a" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="62" y1="50" x2="114" y2="50" stroke="#11152a" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      )}

      {resolved === 'index' && (
        <g transform="translate(48 24)">
          <rect x="12" y="12" width="136" height="74" rx="8" fill="#d8c8f5" stroke="#11152a" strokeWidth="1.8" />
          <rect x="6" y="6" width="136" height="74" rx="8" fill="#f7dc79" stroke="#11152a" strokeWidth="1.8" />
          <rect x="0" y="0" width="136" height="74" rx="8" fill="#fffdf8" stroke="#11152a" strokeWidth="2.2" />
          <line x1="16" y1="24" x2="96" y2="24" stroke="#11152a" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="16" y1="40" x2="114" y2="40" stroke="#11152a" strokeWidth="2" strokeLinecap="round" />
          <line x1="16" y1="54" x2="78" y2="54" stroke="#11152a" strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
    </svg>
  )
}

function ShelfCover({ list, early }: { list: List; early: boolean }) {
  const [imgFailed, setImgFailed] = useState(false)
  const primaryBroken = !list.cover_image || imgFailed
  const cartoonUrl = useListCover(list, primaryBroken)
  const src = !primaryBroken ? list.cover_image! : cartoonUrl

  if (src) {
    return (
      <img
        src={src}
        alt=""
        // The first shelves are on screen when the page opens: fetch them now, first.
        loading={early ? 'eager' : 'lazy'}
        {...(early ? { fetchpriority: 'high' } : {})}
        decoding="async"
        onError={() => {
          if (!imgFailed && src === list.cover_image) {
            setImgFailed(true)
          }
        }}
        className="w-full aspect-[16/9] object-cover border-b"
        style={{ borderColor: 'rgba(17, 21, 42, 0.18)' }}
      />
    )
  }

  return (
    <div
      className="w-full aspect-[16/9] border-b relative overflow-hidden"
      style={{
        background: '#f7f3ea',
        borderColor: 'rgba(17, 21, 42, 0.22)',
      }}
      aria-hidden="true"
    >
      <ShelfRisographArt type={list.type} title={list.title} />
    </div>
  )
}

export default function ListsPage() {
  // Thin auth gate: the inner component runs all its hooks unconditionally.
  const { isAuthenticated, loading: authLoading } = useAuthContext()
  if (!authLoading && !isAuthenticated) {
    return (
      <div style={{ backgroundColor: 'var(--brand-bg)' }} className="min-h-screen pt-12">
        <SignInNudge variant="lists" />
      </div>
    )
  }
  return <TastePage />
}

function TastePage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { lists, fetchLists } = useListStore(
    useShallow(s => ({ lists: s.lists, fetchLists: s.fetchLists })),
  )
  const { articles, loading: articlesLoading, fetchArticles, fetchShelf } = useReadingStore(
    useShallow(s => ({
      articles: s.articles,
      loading: s.loading,
      fetchArticles: s.fetchArticles,
      fetchShelf: s.fetchShelf,
    })),
  )
  const { saveLink, saving, processing, cancel } = useArticleIntake()
  const [createOpen, setCreateOpen] = useState(false)
  const [active, setActive] = useState<ActiveItem[]>(() => cachedActiveItems)
  const [shelfLoading, setShelfLoading] = useState(false)
  const [readingVisible, setReadingVisible] = useState(READING_PAGE)

  const tab: TasteTab = params.get('tab') === 'reading' ? 'reading' : 'shelves'
  const setTab = (next: TasteTab) => {
    setParams(p => {
      if (next === 'shelves') p.delete('tab')
      else p.set('tab', next)
      return p
    }, { replace: true })
  }

  const rawFilter = params.get('filter')
  const readingFilter: ReadingFilter =
    rawFilter === 'good' || rawFilter === 'archived' ? rawFilter : 'saved'
  const setReadingFilter = (next: ReadingFilter) => {
    setParams(p => {
      if (next === 'saved') p.delete('filter')
      else p.set('filter', next)
      return p
    }, { replace: true })
  }

  useEffect(() => {
    void fetchLists()
    if (Date.now() - cachedActiveItemsAt < 60_000) return
    fetch('/api/lists?scope=items&resource=active-items&limit=3')
      .then(r => (r.ok ? r.json() : []))
      .then((rows: ActiveItem[]) => {
        const next = Array.isArray(rows) ? rows : []
        cachedActiveItems = next
        cachedActiveItemsAt = Date.now()
        setActive(next)
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Fetch articles only when viewing the Reading tab.
  useEffect(() => {
    if (tab === 'reading') {
      void fetchArticles()
    }
  }, [tab, fetchArticles])

  // Fetch good/archived shelves on demand when viewing Reading.
  useEffect(() => {
    if (tab !== 'reading') return
    let cancelled = false
    if (readingFilter === 'good' || readingFilter === 'archived') {
      setShelfLoading(true)
      void fetchShelf(readingFilter).finally(() => { if (!cancelled) setShelfLoading(false) })
    } else {
      setShelfLoading(false)
    }
    setReadingVisible(READING_PAGE)
    return () => { cancelled = true }
  }, [tab, readingFilter, fetchShelf])

  // Articles live under the Reading tab, not as a shelf.
  const shelves = useMemo(() => lists.filter(l => l.type !== 'article'), [lists])
  const filteredReading = useMemo(() => {
    if (readingFilter === 'good') return articles.filter(isGood)
    if (readingFilter === 'archived') return articles.filter(a => a.status === 'archived')
    return savedToRead(articles)
  }, [articles, readingFilter])
  const isReadingLoading = (articlesLoading && articles.length === 0) || (shelfLoading && filteredReading.length === 0)

  return (
    <div className="max-w-2xl mx-auto px-[18px] pt-3 space-y-6">

      <div role="tablist" aria-label="Taste" className="flex gap-6 border-b" style={{ borderColor: 'var(--edge)' }}>
        {TASTE_TABS.map(t => {
          const selected = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTab(t.id)}
              className="min-h-[44px] text-[15px] font-bold -mb-px transition-colors duration-100"
              style={{
                color: selected ? 'var(--txt)' : 'var(--mut)',
                borderBottom: `2px solid ${selected ? 'var(--ink)' : 'transparent'}`,
              }}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      {tab === 'shelves' ? (
        <div className="space-y-8">
          {active.length > 0 && (
            <section>
              <h2 className="eyebrow mb-2">On now</h2>
              <div className="space-y-3">
                {active.map(item => {
                  const meta = item.metadata as any
                  const coverImg: string | undefined = meta?.image || meta?.cover_url || meta?.poster_url
                  const listType = (item.list?.type || 'generic') as ListType
                  return (
                    <div
                      key={item.id}
                      className="relative pastel-panel on-pastel flex items-center justify-between gap-3 transition-transform duration-150"
                      style={{
                        background: 'var(--lilac)',
                        marginBottom: 0,
                        border: '1.5px solid #11152a',
                        boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.32)',
                      }}
                    >
                      <Link
                        to={`/lists/${item.list_id}?item=${item.id}`}
                        aria-label={`Open ${item.content}`}
                        className="absolute inset-0 z-0 rounded-[inherit] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#11152a]"
                      />
                      {coverImg ? (
                        <div
                          className="relative z-10 pointer-events-none w-12 h-16 rounded-lg overflow-hidden flex-shrink-0"
                          style={{
                            border: '1.5px solid #11152a',
                            boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.25)',
                            background: '#f7f3ea',
                          }}
                        >
                          <img
                            src={coverImg}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            onError={e => { e.currentTarget.style.display = 'none' }}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ) : (
                        <div
                          className="relative z-10 pointer-events-none w-12 h-16 rounded-lg flex flex-col items-center justify-center gap-1 flex-shrink-0"
                          style={{
                            background: '#11152a',
                            color: '#f7f3ea',
                            border: '1.5px solid #11152a',
                            boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.25)',
                          }}
                          aria-hidden="true"
                        >
                          <span
                            className="w-7 h-7 rounded-md flex items-center justify-center"
                            style={{ background: 'var(--butter)', color: '#11152a' }}
                          >
                            <ListIcon type={listType} title={item.list?.title} className="w-4 h-4" />
                          </span>
                        </div>
                      )}
                      <div className="relative z-10 pointer-events-none min-w-0 flex-1">
                        <p
                          className="text-[11px] uppercase tracking-[0.12em] mb-1 font-semibold"
                          style={{
                            fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)',
                            color: 'rgba(17, 21, 42, 0.72)',
                          }}
                        >
                          {TYPE_WORD[item.list?.type ?? ''] ?? item.list?.title ?? ''}
                        </p>
                        <p className="card-title leading-tight line-clamp-2" style={{ fontSize: 20, color: '#11152a' }}>
                          {item.content}
                        </p>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          <section>
            {shelves.length === 0 ? (
              <p className="text-[15px] mb-3" style={{ color: 'var(--brand-text-secondary)' }}>
                Films, books, podcasts, records, places. Whatever you're into goes on a shelf.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {shelves.map((list, shelfIndex) => {
                  const colour = labelPastel([], list.type, list.title)
                  return (
                    <button
                      key={list.id}
                      type="button"
                      className="on-pastel text-left rounded-[14px] overflow-hidden flex flex-col justify-between transition-transform duration-150 active:translate-x-[1.5px] active:translate-y-[1.5px]"
                      style={{
                        background: colour.bg,
                        color: colour.ink,
                        minHeight: 118,
                        border: '1.5px solid var(--ink)',
                        boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.28)',
                      }}
                      onClick={() => navigate(`/lists/${list.id}`)}
                    >
                      <ShelfCover list={list} early={shelfIndex < 6} />
                      <div className="p-3.5 w-full flex-1 flex flex-col justify-end">
                        <div className="flex items-start justify-between gap-2">
                          <span className="card-title leading-snug line-clamp-2" style={{ fontSize: 19 }}>{list.title}</span>
                        </div>
                        <span
                          className="text-[12px] font-semibold mt-1"
                          style={{ fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)' }}
                        >
                          {list.item_count ?? 0} {list.item_count === 1 ? 'item' : 'items'}
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-x-6 mt-2">
              <button type="button" className="min-h-[44px] text-[13px] font-semibold inline-flex items-center gap-1.5" style={{ color: 'var(--mut)' }} onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden /> New shelf
              </button>
              <Link to="/favourites" className="min-h-[44px] text-[13px] font-semibold inline-flex items-center gap-1.5" style={{ color: 'var(--mut)' }}>
                <Star className="h-4 w-4" aria-hidden /> Favourites
              </Link>
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          <PasteLink onSave={saveLink} saving={saving} />

          {[...processing.entries()].map(([id, { status, url }]) => (
            <div
              key={id}
              className="p-4 rounded-[14px] flex items-center gap-3"
              style={{
                background: 'var(--raised)',
                border: '1.5px solid var(--edge-bold)',
                boxShadow: 'var(--shadow-offset)',
              }}
            >
              <Loader2 className="h-5 w-5 animate-spin flex-shrink-0" style={{ color: 'var(--txt)' }} aria-hidden />
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-semibold" style={{ color: 'var(--txt)' }}>
                  {status === 'retrying' ? 'Trying again…' : 'Getting the text…'}
                </p>
                <p className="text-[13px] truncate" style={{ color: 'var(--mut)' }}>{hostOf(url)}</p>
              </div>
              <button type="button" className="quiet-pill min-h-[44px] px-4" onClick={() => cancel(id)}>Cancel</button>
            </div>
          ))}

          <section className="space-y-3">
            <div className="flex items-center gap-2 flex-wrap" role="tablist" aria-label="Reading filter">
              {READING_FILTERS.map(f => {
                const selected = readingFilter === f.id
                return (
                  <button
                    key={f.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setReadingFilter(f.id)}
                    data-on={selected ? 'true' : undefined}
                    className="quiet-pill min-h-[38px] px-4"
                  >
                    {f.label}
                  </button>
                )
              })}
            </div>

            {isReadingLoading ? (
              <p className="text-[14px] py-2" style={{ color: 'var(--mut)' }}>Loading…</p>
            ) : (
              <>
                <ReadRows
                  articles={filteredReading.slice(0, readingVisible)}
                  empty={READING_EMPTY[readingFilter]}
                />
                {readingVisible < filteredReading.length && (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      className="quiet-pill min-h-[44px] px-5"
                      onClick={() => setReadingVisible(v => v + READING_PAGE)}
                    >
                      Show more
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          <FindToRead onSave={saveLink} />
        </div>
      )}

      <CreateListDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  )
}
