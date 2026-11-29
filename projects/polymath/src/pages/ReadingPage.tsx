/**
 * All your saved reading: Saved to read, Good, and Archived. Reached from
 * Taste. Also where a link shared in from another app lands, and where a
 * saved article's text is fetched in the background.
 */

import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Loader2, BookOpen } from 'lucide-react'
import { useReadingStore } from '../stores/useReadingStore'
import { useArticleIntake } from '../hooks/useArticleIntake'
import { ArticleCard } from '../components/reading/ArticleCard'
import { PasteLink } from '../components/taste/PasteLink'
import { EmptyState } from '../components/ui/empty-state'
import { SkeletonCard } from '../components/ui/skeleton-card'
import { PullToRefresh } from '../components/PullToRefresh'
import { hostOf, isGood, savedToRead } from '../lib/savedReads'

type Tab = 'saved' | 'good' | 'archived'
const TABS: { id: Tab; label: string }[] = [
  { id: 'saved', label: 'Saved' },
  { id: 'good', label: 'Good' },
  { id: 'archived', label: 'Archived' },
]
const EMPTY: Record<Tab, { title: string; description: string }> = {
  saved: { title: 'Nothing saved.', description: 'Paste a link above, or find one on Taste.' },
  good: { title: 'Nothing marked good yet.', description: 'Tap "This was good" at the end of an article and it lands here.' },
  archived: { title: 'Archive is empty.', description: 'Articles you archive live here.' },
}
const PAGE = 20

export function ReadingPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { articles, loading, fetchArticles, fetchShelf } = useReadingStore()
  const { saveLink, saving, processing, cancel } = useArticleIntake()
  const [visible, setVisible] = useState(PAGE)

  const tab: Tab = params.get('tab') === 'good' ? 'good' : params.get('tab') === 'archived' ? 'archived' : 'saved'
  const setTab = (t: Tab) => setParams(p => { if (t === 'saved') p.delete('tab'); else p.set('tab', t); return p }, { replace: true })

  useEffect(() => { void fetchArticles(undefined, true) }, [fetchArticles])
  // The good and archived shelves sit outside the default window, so ask for them by name.
  useEffect(() => {
    if (tab === 'good') void fetchShelf('good')
    if (tab === 'archived') void fetchShelf('archived')
    setVisible(PAGE)
  }, [tab, fetchShelf])

  const list = useMemo(() => {
    if (tab === 'good') return articles.filter(isGood)
    if (tab === 'archived') return articles.filter(a => a.status === 'archived')
    return savedToRead(articles)
  }, [articles, tab])

  return (
    <PullToRefresh onRefresh={() => fetchArticles(undefined, true)} className="min-h-screen page-bottom">
      <div className="max-w-2xl mx-auto px-[18px] pt-3 space-y-5">
        <PasteLink onSave={saveLink} saving={saving} />

        <div role="tablist" aria-label="Reading" className="flex gap-1 p-1 rounded-2xl" style={{ background: 'var(--raised)', border: '1px solid var(--edge)' }}>
          {TABS.map(t => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className="flex-1 min-h-[44px] rounded-xl text-[15px] font-semibold"
              style={tab === t.id ? { background: 'var(--peach)', color: 'var(--ink)' } : { color: 'var(--brand-text-muted)' }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {[...processing.entries()].map(([id, { status, url }]) => (
          <div key={id} className="glass-card p-4 flex items-center gap-3">
            <Loader2 className="h-5 w-5 animate-spin flex-shrink-0" aria-hidden />
            <div className="flex-1 min-w-0">
              <p className="text-[15px] font-semibold">{status === 'retrying' ? 'Trying again…' : 'Getting the text…'}</p>
              <p className="text-[13px] truncate" style={{ color: 'var(--brand-text-muted)' }}>{hostOf(url)}</p>
            </div>
            <button type="button" className="quiet-pill min-h-[44px] px-4" onClick={() => cancel(id)}>Cancel</button>
          </div>
        ))}

        {loading && articles.length === 0 ? (
          <SkeletonCard variant="default" count={4} />
        ) : list.length === 0 ? (
          <EmptyState icon={BookOpen} title={EMPTY[tab].title} description={EMPTY[tab].description} />
        ) : (
          <div className="space-y-4">
            {list.slice(0, visible).map(a => (
              <ArticleCard key={a.id} article={a} onClick={() => navigate(`/reading/${a.id}`)} />
            ))}
            {visible < list.length && (
              <div className="flex justify-center">
                <button type="button" className="quiet-pill min-h-[44px] px-5" onClick={() => setVisible(v => v + PAGE)}>Show more</button>
              </div>
            )}
          </div>
        )}
      </div>
    </PullToRefresh>
  )
}
