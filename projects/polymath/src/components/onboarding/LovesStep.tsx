/**
 * Onboarding screen 3: a few things you love. A film, a book, a podcast, a
 * record, a place. They go straight into the matching Taste list, and they
 * shape what you get to think about. Books search Google Books so a title
 * comes with its author; the rest are added as typed.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { Plus, Loader2 } from 'lucide-react'
import { useListStore } from '../../stores/useListStore'
import type { BookSearchResult, ListType } from '../../types'

type Kind = 'film' | 'book' | 'podcast' | 'music' | 'place'

const KINDS: { id: Kind; chip: string; label: string; list: string; type: ListType; placeholder?: string }[] = [
  { id: 'film', chip: 'Films', label: 'Film', list: 'Films', type: 'film' },
  { id: 'book', chip: 'Books', label: 'Book', list: 'Books', type: 'book', placeholder: 'Search for a book' },
  { id: 'podcast', chip: 'Podcasts', label: 'Podcast', list: 'Podcasts', type: 'generic', placeholder: 'e.g. Heavyweight, Desert Island Discs' },
  { id: 'music', chip: 'Records', label: 'Record', list: 'Music', type: 'music' },
  { id: 'place', chip: 'Places', label: 'Place', list: 'Places', type: 'place' },
]

interface Added { name: string; kind: Kind }

export function LovesStep({ onAdded, dryRun = false }: { onAdded: (count: number) => void; dryRun?: boolean }) {
  const { lists, fetchLists, createList, addListItem } = useListStore()
  const [kind, setKind] = useState<Kind>('book')
  const [text, setText] = useState('')
  const [added, setAdded] = useState<Added[]>([])
  const [results, setResults] = useState<BookSearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)
  const meta = KINDS.find(k => k.id === kind)!

  const searchAbortRef = useRef<AbortController | null>(null)
  useEffect(() => () => {
    if (debounce.current) clearTimeout(debounce.current)
    searchAbortRef.current?.abort()
  }, [])

  useEffect(() => {
    if (!dryRun && lists.length === 0) {
      void fetchLists().catch(() => {})
    }
  }, [dryRun, lists.length, fetchLists])

  const search = useCallback(async (q: string) => {
    searchAbortRef.current?.abort()
    if (q.trim().length < 2) { setResults([]); setSearching(false); return }
    const ctrl = new AbortController()
    searchAbortRef.current = ctrl
    setSearching(true)
    try {
      const res = await fetch(`/api/utilities?resource=book-search&q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
      const data = res.ok ? await res.json() : { results: [] }
      if (!ctrl.signal.aborted) setResults((data.results as BookSearchResult[] | undefined) ?? [])
    } catch {
      if (!ctrl.signal.aborted) setResults([])
    } finally {
      if (!ctrl.signal.aborted) setSearching(false)
    }
  }, [])

  const onText = (v: string) => {
    setText(v)
    if (debounce.current) clearTimeout(debounce.current)
    searchAbortRef.current?.abort()
    if (kind === 'book') debounce.current = setTimeout(() => void search(v), 300)
    else setResults([])
  }

  const pickKind = (k: Kind) => {
    searchAbortRef.current?.abort()
    setKind(k)
    setResults([])
    if (k === 'book' && text) void search(text)
  }

  const save = async (name: string) => {
    const clean = name.trim()
    if (!clean || saving) return
    if (dryRun) {
      const next = [...added, { name: clean, kind }]
      setAdded(next)
      onAdded(next.length)
      setText('')
      setResults([])
      return
    }
    setSaving(true)
    setFailed(false)
    try {
      let listId = meta.type === 'generic'
        ? lists.find(l => l.type === 'generic' && l.title.trim().toLowerCase() === meta.list.toLowerCase())?.id
        : lists.find(l => l.type === meta.type)?.id
      if (!listId) listId = await createList({ title: meta.list, type: meta.type })
      await addListItem({ list_id: listId, content: clean, status: 'completed' })
      const next = [...added, { name: clean, kind }]
      setAdded(next)
      onAdded(next.length)
      setText('')
      setResults([])
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      {added.map((a, i) => (
        <div key={`${a.name}-${i}`} className="on-pastel rounded-2xl px-5 py-4 mb-3" style={{ background: 'var(--mint)' }}>
          <p className="eyebrow">Added</p>
          <p className="text-[22px] leading-tight mt-1" style={{ fontFamily: 'var(--brand-font-display)', fontWeight: 600 }}>{a.name}</p>
          <p className="text-[14px] mt-0.5">{KINDS.find(k => k.id === a.kind)?.label}</p>
        </div>
      ))}

      {added.length > 0 && <p className="text-[13px] mb-2 mt-5" style={{ color: 'var(--brand-text-muted)' }}>Add another</p>}
      <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label="What kind of thing">
        {KINDS.map(k => (
          <button
            key={k.id}
            type="button"
            className="quiet-pill min-h-[44px] px-5 font-medium"
            data-on={kind === k.id}
            aria-pressed={kind === k.id}
            onClick={() => pickKind(k.id)}
            style={kind === k.id ? { background: 'var(--peach)', color: 'var(--ink)', borderColor: 'var(--peach)' } : undefined}
          >
            {k.chip}
          </button>
        ))}
      </div>

      <form onSubmit={e => { e.preventDefault(); void save(text) }} className="flex items-center gap-2">
        <input
          value={text}
          onChange={e => onText(e.target.value)}
          placeholder={meta.placeholder ?? `Add a ${meta.label.toLowerCase()}`}
          aria-label={`Add a ${meta.label.toLowerCase()}`}
          autoComplete="off"
          className="field flex-1 min-h-[52px] px-4 rounded-2xl text-[16px]"
        />
        <button
          type="submit"
          disabled={!text.trim() || saving}
          aria-label="Add"
          className="min-h-[52px] min-w-[52px] rounded-2xl flex items-center justify-center"
          style={text.trim() && !saving
            ? { background: 'var(--peach)', color: 'var(--ink)' }
            : { background: 'var(--raised-2)', color: 'var(--mut)', border: '1px solid var(--edge)' }}
        >
          {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}
        </button>
      </form>
      {failed && <p role="alert" className="text-[13px] mt-2" style={{ color: 'rgb(var(--color-error-rgb))' }}>Could not save that one. Try again.</p>}

      {kind === 'book' && (searching || results.length > 0) && (
        <ul className="mt-3 space-y-2" aria-label="Book results">
          {searching && results.length === 0 && <li className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>Searching…</li>}
          {results.slice(0, 5).map(b => (
            <li key={`${b.title}-${b.author}`}>
              <button
                type="button"
                onClick={() => void save(`${b.title} — ${b.author}`)}
                className="w-full min-h-[56px] flex items-center gap-3 text-left rounded-2xl px-3 py-2 border"
                style={{ background: 'var(--raised)', borderColor: 'var(--edge)' }}
              >
                {b.thumbnail
                  ? <img src={b.thumbnail} alt="" className="h-10 w-7 rounded object-cover flex-shrink-0" />
                  : <span className="h-10 w-7 rounded flex-shrink-0" style={{ background: 'var(--raised-2)' }} aria-hidden />}
                <span className="min-w-0">
                  <span className="block text-[15px] font-medium truncate">{b.title}</span>
                  <span className="block text-[13px] truncate" style={{ color: 'var(--brand-text-muted)' }}>{b.author}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
