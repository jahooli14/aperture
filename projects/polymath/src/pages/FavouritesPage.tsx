import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Star } from 'lucide-react'
import { OptimizedImage } from '../components/ui/optimized-image'
import { ListIcon } from '../lib/listTheme'
import { fetchWithTimeout } from '../lib/network'
import type { ListItem, ListType } from '../types'

type FavouriteItem = ListItem & {
    list: { id: string; title: string; type: ListType }
}

const TYPE_LABEL: Record<string, string> = {
    film: 'Films',
    movie: 'Films',
    show: 'Shows',
    tv: 'Shows',
    book: 'Books',
    article: 'Articles',
    music: 'Music',
    game: 'Games',
    place: 'Places',
    quote: 'Quotes',
    event: 'Events',
    software: 'Software',
    tech: 'Tech',
    generic: 'Other',
}

const isPosterType = (type: string) =>
    type === 'book' || type === 'film' || type === 'movie' || type === 'show' || type === 'tv'

function FavouriteCard({ item, onClick }: { item: FavouriteItem; onClick: () => void }) {
    const poster = isPosterType(item.list.type)
    const meta = item.metadata as any
    const img: string | undefined = meta?.image || meta?.cover_url || meta?.poster_url

    return (
        <button
            onClick={onClick}
            className="group relative overflow-hidden rounded-xl text-left hover:scale-[1.02] transition-all duration-300 break-inside-avoid"
            style={{
                background: img ? '#11152a' : 'var(--raised)',
                border: '1.5px solid var(--edge-bold)',
                boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.25)',
            }}
        >
            {img ? (
                <div className={`relative ${poster ? 'aspect-[2/3]' : 'aspect-square'} overflow-hidden`}>
                    <OptimizedImage
                        src={img}
                        alt={item.content}
                        className="w-full h-full"
                        aspectRatio={poster ? '2/3' : '1/1'}
                        priority={false}
                        sizes="(max-width: 768px) 50vw, 33vw"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#11152a]/95 via-[#11152a]/55 to-transparent" />
                </div>
            ) : (
                <div className="relative aspect-square overflow-hidden">
                    <div className="absolute top-3 left-3 w-9 h-9 rounded-lg flex items-center justify-center"
                        style={{
                            background: '#11152a',
                            color: '#f7f3ea',
                            border: '1.5px solid #11152a',
                        }}
                    >
                        <ListIcon type={item.list.type} className="h-4 w-4" />
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center opacity-[0.06]">
                        <ListIcon type={item.list.type} className="h-24 w-24" style={{ color: 'var(--txt)' }} />
                    </div>
                </div>
            )}

            <div className="absolute inset-0 p-3 flex flex-col justify-end">
                {/* Sentence case, matching the list cards these mirror —
                    a title in caps loses the proper-noun shape that makes
                    it scannable. */}
                <h3
                    className="font-semibold leading-snug text-[14px] mb-1 line-clamp-2"
                    style={{
                        color: img ? '#f7f3ea' : 'var(--txt)',
                        textShadow: img ? '0 1px 4px rgba(17, 21, 42, 0.95)' : undefined,
                    }}
                >
                    {item.content}
                </h3>
                <p
                    className="text-[11px] uppercase tracking-widest mb-1.5 truncate font-semibold"
                    style={{
                        color: img ? 'rgba(247, 243, 234, 0.78)' : 'var(--brand-text-muted)',
                        textShadow: img ? '0 1px 3px rgba(17, 21, 42, 0.9)' : undefined,
                    }}
                >
                    {item.list.title}
                </p>
                <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map(s => {
                        const filled = (item.user_rating ?? 0) >= s
                        return (
                            <Star
                                key={s}
                                className="h-3.5 w-3.5"
                                style={{
                                    fill: filled ? '#f6e3a0' : 'transparent',
                                    color: filled
                                        ? (img ? '#f6e3a0' : 'var(--txt)')
                                        : (img ? 'rgba(247, 243, 234, 0.35)' : 'var(--edge-bold)'),
                                }}
                            />
                        )
                    })}
                </div>
            </div>
        </button>
    )
}

function MasonryGroup({ items, onItemClick }: { items: FavouriteItem[]; onItemClick: (i: FavouriteItem) => void }) {
    const [columns, setColumns] = useState(2)

    useEffect(() => {
        const update = () => {
            const w = window.innerWidth
            if (w < 640) setColumns(2)
            else if (w < 1024) setColumns(3)
            else setColumns(4)
        }
        update()
        window.addEventListener('resize', update)
        return () => window.removeEventListener('resize', update)
    }, [])

    const distributed = useMemo(() => {
        const cols: FavouriteItem[][] = Array.from({ length: columns }, () => [])
        items.forEach((item, i) => cols[i % columns].push(item))
        return cols
    }, [items, columns])

    return (
        <div className="flex gap-3 items-start w-full">
            {distributed.map((col, i) => (
                <div key={i} className="flex-1 flex flex-col gap-3 min-w-0">
                    {col.map(item => (
                        <FavouriteCard key={item.id} item={item} onClick={() => onItemClick(item)} />
                    ))}
                </div>
            ))}
        </div>
    )
}

export default function FavouritesPage() {
    const navigate = useNavigate()
    const [items, setItems] = useState<FavouriteItem[] | null>(null)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        let cancelled = false
        setError(null)
        fetchWithTimeout('/api/lists?scope=items&resource=favourites')
            .then(async r => {
                if (!r.ok) throw new Error(`Failed (${r.status})`)
                return r.json()
            })
            .then(data => { if (!cancelled) setItems(data as FavouriteItem[]) })
            .catch(async (e) => {
                if (cancelled) return
                // Offline or unreachable — rebuild favourites from the Dexie
                // cache instead of leaving the page on a spinner or an error.
                try {
                    const { readingDb } = await import('../lib/db')
                    const [cachedItems, cachedLists] = await Promise.all([
                        readingDb.getAllCachedListItems(),
                        readingDb.getCachedLists(),
                    ])
                    const listsById = new Map(cachedLists.map((l) => [l.id, l]))
                    const favourites = cachedItems
                        .filter((i: any) => (i.user_rating ?? 0) >= 4)
                        .map((i: any) => {
                            const list = listsById.get(i.list_id)
                            return list ? { ...i, list: { id: list.id, title: list.title, type: list.type as ListType } } : null
                        })
                        .filter((i): i is FavouriteItem => i !== null)
                    if (!cancelled && favourites.length > 0) {
                        setItems(favourites)
                        return
                    }
                } catch {
                    // Fall through to the error state below.
                }
                if (!cancelled) setError(e.message)
            })
        return () => { cancelled = true }
    }, [])

    // Group items by a canonical type bucket (films/shows unified visually by the label map).
    const grouped = useMemo(() => {
        if (!items) return []
        const map = new Map<string, FavouriteItem[]>()
        items.forEach(item => {
            const bucket = TYPE_LABEL[item.list.type] ?? 'Other'
            const arr = map.get(bucket) ?? []
            arr.push(item)
            map.set(bucket, arr)
        })
        return Array.from(map.entries())
    }, [items])

    return (
        <div className="min-h-screen page-bottom">
            <div className="px-4 sm:px-6 lg:px-8 pb-4 max-w-7xl mx-auto">
              <header className="page-masthead">
                <div className="page-masthead-text">
                <button
                    onClick={() => navigate('/lists')}
                    className="back-link"
                >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    All lists
                </button>

                <div className="flex items-center gap-3 mb-3">
                    <div
                        className="on-pastel flex items-center gap-2 px-3 py-1.5 rounded-full"
                        style={{
                            backgroundColor: 'var(--butter)',
                            color: '#11152a',
                            border: '1.5px solid #11152a',
                            boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.25)',
                        }}
                    >
                        <Star className="h-3.5 w-3.5 fill-current" />
                        <span className="text-[11px] font-black uppercase tracking-widest">
                            Favourites
                        </span>
                    </div>
                    {items && (
                        <div
                            className="px-3 py-1.5 rounded-full text-xs font-mono"
                            style={{
                                background: 'var(--raised)',
                                border: '1.5px solid var(--edge-bold)',
                                color: 'var(--brand-text-muted)',
                            }}
                        >
                            {items.length} {items.length === 1 ? 'item' : 'items'}
                        </div>
                    )}
                </div>

                <h1 className="page-hero">Your top-rated.</h1>
                <div className="page-eyebrow">Four stars &amp; up, across every collection</div>
                </div>
              </header>
            </div>

            <div className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
                {error ? (
                    <div className="py-16 text-center text-brand-text-muted text-sm">{error}</div>
                ) : items === null ? (
                    <div className="flex flex-wrap gap-3">
                        {[1, 2, 3, 4].map(i => (
                            <div
                                key={i}
                                className="shimmer h-48 rounded-2xl"
                                style={{ width: 'calc(50% - 6px)' }}
                            />
                        ))}
                    </div>
                ) : items.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-32 text-center">
                        <Star className="h-10 w-10 text-[var(--brand-text-muted)] mb-4 mx-auto" />
                        <p className="text-brand-text-muted font-medium text-lg mb-1">
                            No favourites yet.
                        </p>
                        <p className="text-sm text-brand-text-muted opacity-80 max-w-sm">
                            Rate items four stars or higher in any collection and they'll show up here.
                        </p>
                    </div>
                ) : (
                    <div className="flex flex-col gap-10">
                        {grouped.map(([label, groupItems]) => (
                            <section key={label}>
                                <div className="flex items-center gap-2 mb-3">
                                    <span className="text-[11px] font-black uppercase tracking-widest text-brand-text-muted">
                                        {label}
                                    </span>
                                    <span className="text-[11px] font-bold text-[var(--brand-text-muted)]">{groupItems.length}</span>
                                    <div className="flex-1 h-px" style={{ background: 'var(--edge)' }} />
                                </div>
                                <MasonryGroup
                                    items={groupItems}
                                    onItemClick={(item) => navigate(`/lists/${item.list.id}`)}
                                />
                            </section>
                        ))}
                    </div>
                )}
            </div>
        </div>
    )
}
