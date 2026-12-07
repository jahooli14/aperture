/**
 * Taste: what you're into. Two clean views — Shelves (what's on now, your
 * shelves, favourites) and Reading (paste a link, Saved / Good / Archived
 * articles, and something found for you to read).
 */

import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Plus, Star, BookmarkMinus, Loader2 } from 'lucide-react'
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
import { PutDownModal } from '../components/taste/PutDownModal'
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

const TYPE_WORD: Record<string, string> = {
  film: 'Film', book: 'Book', music: 'Record', place: 'Place', game: 'Game', tech: 'Tech', event: 'Event', quote: 'Phrase',
}

function ShelfCover({ list }: { list: List }) {
  const [imgFailed, setImgFailed] = useState(false)
  const primaryBroken = !list.cover_image || imgFailed
  const cartoonUrl = useListCover(list, primaryBroken)
  const src = !primaryBroken ? list.cover_image! : cartoonUrl

  if (src) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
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
      className="w-full aspect-[16/9] border-b flex items-center justify-center relative overflow-hidden"
      style={{
        background: '#f7f3ea',
        borderColor: 'rgba(17, 21, 42, 0.18)',
        color: '#11152a',
      }}
      aria-hidden="true"
    >
      <ListIcon type={list.type} className="w-8 h-8 opacity-45" />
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
  const putDownListItem = useListStore(s => s.putDownListItem)
  const [createOpen, setCreateOpen] = useState(false)
  const [active, setActive] = useState<ActiveItem[]>([])
  const [putDownItem, setPutDownItem] = useState<ActiveItem | null>(null)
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
    fetch('/api/lists?scope=items&resource=active-items&limit=3')
      .then(r => (r.ok ? r.json() : []))
      .then((rows: ActiveItem[]) => setActive(Array.isArray(rows) ? rows : []))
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
    <div className="max-w-2xl mx-auto px-[18px] pt-3 page-bottom space-y-6">

      <div
        role="tablist"
        aria-label="Taste"
        className="flex gap-1.5 p-1.5 rounded-2xl"
        style={{
          background: 'var(--raised)',
          border: '1.5px solid var(--edge-bold)',
          boxShadow: 'var(--shadow-offset)',
        }}
      >
        {TASTE_TABS.map(t => {
          const selected = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setTab(t.id)}
              className="flex-1 min-h-[44px] rounded-xl text-[15px] font-semibold transition-colors"
              style={
                selected
                  ? { background: 'var(--butter)', color: 'var(--ink)', border: '1.5px solid var(--ink)' }
                  : { color: 'var(--mut)', border: '1.5px solid transparent' }
              }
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
                            <ListIcon type={listType} className="w-4 h-4" />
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
                      <button
                        type="button"
                        onClick={() => setPutDownItem(item)}
                        aria-label={`Put down ${item.content}`}
                        className="relative z-20 pointer-events-auto min-h-[38px] px-2.5 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-[0.06em] inline-flex items-center gap-1 shrink-0 transition-colors hover:bg-black/10"
                        style={{
                          background: 'rgba(247, 243, 234, 0.72)',
                          color: '#11152a',
                          border: '1.5px solid #11152a',
                        }}
                      >
                        <BookmarkMinus className="w-3.5 h-3.5" aria-hidden />
                        <span className="hidden sm:inline">Put down</span>
                      </button>
                      <span
                        className="relative z-10 pointer-events-none w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
                        style={{ background: '#11152a', color: '#f7f3ea' }}
                        aria-hidden="true"
                      >
                        <ArrowRight className="w-4 h-4" />
                      </span>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          <section>
            <h2 className="eyebrow mb-2">Shelves</h2>
            {shelves.length === 0 ? (
              <p className="text-[15px] mb-3" style={{ color: 'var(--brand-text-secondary)' }}>
                Films, books, records, places. Whatever you're into goes on a shelf.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {shelves.map(list => {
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
                      <ShelfCover list={list} />
                      <div className="p-3.5 w-full flex-1 flex flex-col justify-end">
                        <div className="flex items-start justify-between gap-2">
                          <span className="card-title leading-snug line-clamp-2" style={{ fontSize: 19 }}>{list.title}</span>
                          <span
                            className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5"
                            style={{ background: 'rgba(17, 21, 42, 0.14)', color: 'var(--ink)' }}
                            aria-hidden="true"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </span>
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
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <button type="button" className="quiet-pill min-h-[44px] px-4 inline-flex items-center gap-1.5" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden /> New shelf
              </button>
              <Link
                to="/favourites"
                className="on-pastel min-h-[44px] px-4 rounded-full inline-flex items-center gap-2 text-[14px] font-semibold transition-transform active:translate-x-[1px] active:translate-y-[1px]"
                style={{
                  background: 'var(--butter)',
                  color: 'var(--ink)',
                  border: '1.5px solid var(--ink)',
                  boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.28)',
                }}
              >
                <Star className="h-4 w-4 fill-current" aria-hidden />
                <span>Favourites</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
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
                    className="min-h-[38px] px-4 rounded-full text-[13px] font-semibold transition-colors"
                    style={
                      selected
                        ? {
                            background: 'var(--peach)',
                            color: 'var(--ink)',
                            border: '1.5px solid var(--ink)',
                            boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.24)',
                          }
                        : {
                            background: 'var(--raised)',
                            color: 'var(--mut)',
                            border: '1.5px solid var(--edge-bold)',
                          }
                    }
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
      {putDownItem && (
        <PutDownModal
          open={!!putDownItem}
          onOpenChange={(open) => { if (!open) setPutDownItem(null) }}
          itemTitle={putDownItem.content}
          listType={putDownItem.list?.type as ListType | undefined}
          onConfirm={async ({ return_likelihood, stopped_reason, stopped_note, nextStatus }) => {
            const target = putDownItem
            await putDownListItem(target.id, {
              status: nextStatus,
              metadata: {
                ...(target.metadata || {}),
                return_likelihood,
                ...(stopped_reason ? { stopped_reason } : {}),
                ...(stopped_note ? { stopped_note } : {}),
                stopped_at: new Date().toISOString(),
              },
            })
            setActive(prev => prev.filter(a => a.id !== target.id))
            fetch('/api/lists?scope=items&resource=active-items&limit=3')
              .then(r => (r.ok ? r.json() : []))
              .then((rows: ActiveItem[]) => setActive(Array.isArray(rows) ? rows : []))
              .catch(() => {})
          }}
        />
      )}
    </div>
  )
}
