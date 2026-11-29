/**
 * Notes: one page, three tabs. Notes (everything you've said or written,
 * newest first, with Play where a recording was kept), Made (what you've
 * made across projects) and Your year (a year ago today, and the year's
 * notes). The header above already has search, so there is none here.
 */

import { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { Mic } from 'lucide-react'
import { useAuthContext } from '../contexts/AuthContext'
import { SignInNudge } from '../components/SignInNudge'
import { useMemoryStore } from '../stores/useMemoryStore'
import { useShallow } from 'zustand/react/shallow'
import { useToast } from '../components/ui/toast'
import { SkeletonCard } from '../components/ui/skeleton-card'
import { CreateMemoryDialog } from '../components/memories/CreateMemoryDialog'
import { MemoryDetailModal } from '../components/memories/MemoryDetailModal'
import { NoteGroups } from '../components/notes/NoteGroups'
import { YourYearView } from '../components/notes/YourYearView'
import { MadeView } from '../components/notes/MadeView'
import { filterNotes, type NoteFilter } from '../lib/notesList'
import type { Memory } from '../types'

type Tab = 'notes' | 'made' | 'year'
const TABS: { id: Tab; label: string }[] = [
  { id: 'notes', label: 'Notes' },
  { id: 'made', label: 'Made' },
  { id: 'year', label: 'Your year' },
]
const FILTERS: { id: NoteFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'spoken', label: 'Spoken' },
  { id: 'written', label: 'Written' },
]
const PAGE_SIZE = 40

export function MemoriesPage() {
  // Thin auth gate: the inner component runs all its hooks unconditionally.
  const { isAuthenticated, loading: authLoading } = useAuthContext()
  if (!authLoading && !isAuthenticated) {
    return (
      <div style={{ backgroundColor: 'var(--brand-bg)' }} className="min-h-screen pt-12">
        <SignInNudge variant="thoughts" />
      </div>
    )
  }
  return <NotesPage />
}

function NotesPage() {
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const { memories, fetchMemories, loading, clearError } = useMemoryStore(
    useShallow(s => ({
      memories: s.memories,
      fetchMemories: s.fetchMemories,
      loading: s.loading,
      clearError: s.clearError,
    })),
  )
  const { addToast } = useToast()
  const [filter, setFilter] = useState<NoteFilter>('all')
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [selected, setSelected] = useState<Memory | null>(null)

  const tabParam = searchParams.get('tab')
  const tab: Tab = tabParam === 'made' || tabParam === 'year' ? tabParam : 'notes'
  const setTab = (t: Tab) => setSearchParams(p => {
    if (t === 'notes') p.delete('tab'); else p.set('tab', t)
    return p
  }, { replace: true })

  // Always fetch fresh on entry: the notes page is the canonical view of the corpus.
  useEffect(() => {
    clearError()
    fetchMemories().catch(e => console.error('Failed to load memories:', e))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key])

  // A note still being processed fills in its title shortly: poll until none are.
  const unprocessed = useMemo(() => memories.filter(m => !m.processed).length, [memories])
  useEffect(() => {
    if (unprocessed === 0) return
    const id = setInterval(() => { fetchMemories(false).catch(() => {}) }, 10_000)
    return () => clearInterval(id)
  }, [unprocessed, fetchMemories])

  // Deep link: /memories?id=<note> opens that note.
  const linkedId = searchParams.get('id')
  const requested = useRef<string | null>(null)
  useEffect(() => {
    if (!linkedId || selected?.id === linkedId) return
    const found = memories.find(m => m.id === linkedId)
    if (found) { setSelected(found); return }
    if (requested.current === linkedId) return
    requested.current = linkedId
    fetch(`/api/memories?id=${linkedId}`)
      .then(res => { if (!res.ok) throw new Error('not found'); return res.json() })
      .then(data => { if (data.memory) setSelected(data.memory) })
      .catch(() => addToast({ title: 'Note not found', description: 'Could not load that note.', variant: 'destructive' }))
  }, [linkedId, memories, selected, addToast])

  const close = () => {
    setSelected(null)
    requested.current = null
    setSearchParams(p => { p.delete('id'); return p }, { replace: true })
  }
  const open = useCallback((m: Memory) => setSelected(m), [])
  const live = selected ? memories.find(m => m.id === selected.id) ?? selected : null

  const shown = useMemo(() => filterNotes(memories, filter), [memories, filter])
  useEffect(() => setVisible(PAGE_SIZE), [filter, tab])

  return (
    <div className="max-w-2xl mx-auto px-[18px] pt-3 page-bottom">
      <div role="tablist" aria-label="Notes" className="flex gap-1 p-1 rounded-2xl mb-5" style={{ background: 'var(--raised)', border: '1px solid var(--edge)' }}>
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

      {tab === 'notes' && (
        <>
          <div className="flex items-center gap-2 mb-5">
            {FILTERS.map(f => (
              <button key={f.id} type="button" className="quiet-pill min-h-[44px] px-4" data-on={filter === f.id} onClick={() => setFilter(f.id)}>
                {f.label}
              </button>
            ))}
            <span className="ml-auto"><CreateMemoryDialog /></span>
          </div>

          {loading && memories.length === 0 && <SkeletonCard variant="default" count={4} />}

          {!loading && memories.length === 0 && (
            <div className="py-12 text-center">
              <p className="type-lead mb-1">Nothing yet.</p>
              <p className="text-[15px] mb-5" style={{ color: 'var(--brand-text-secondary)' }}>Say whatever is on your mind. It lands here.</p>
              <button type="button" className="neon-button min-h-[48px] px-6 inline-flex items-center gap-2" onClick={() => window.dispatchEvent(new Event('openVoiceCapture'))}>
                <Mic className="h-4 w-4" /> Say something
              </button>
            </div>
          )}

          {memories.length > 0 && shown.length === 0 && (
            <p className="text-[15px]" style={{ color: 'var(--brand-text-secondary)' }}>
              {filter === 'spoken' ? 'No spoken notes yet.' : 'No written notes yet.'}
            </p>
          )}

          <NoteGroups notes={shown.slice(0, visible)} onOpen={open} />
          {visible < shown.length && (
            <div className="flex justify-center py-6">
              <button type="button" className="quiet-pill min-h-[44px] px-5" onClick={() => setVisible(v => v + PAGE_SIZE)}>
                Show more
              </button>
            </div>
          )}
        </>
      )}

      {tab === 'made' && <MadeView />}
      {tab === 'year' && <YourYearView notes={memories} onOpen={open} />}

      {live && <MemoryDetailModal memory={live} isOpen onClose={close} />}
    </div>
  )
}
