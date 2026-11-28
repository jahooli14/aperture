/**
 * Memories Page
 * Browse all memories, view resurfacing queue, see connections
 */

import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { motion } from 'framer-motion'
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { useAuthContext } from '../contexts/AuthContext'
import { SignInNudge } from '../components/SignInNudge'
import { useMemoryStore } from '../stores/useMemoryStore'
import { useOnboardingStore } from '../stores/useOnboardingStore'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { MemoryCard } from '../components/MemoryCard'
import { CreateMemoryDialog } from '../components/memories/CreateMemoryDialog'
import { SuggestedPrompts } from '../components/onboarding/SuggestedPrompts'
import { Button } from '../components/ui/button'
import { useToast } from '../components/ui/toast'
import { PremiumTabs } from '../components/ui/premium-tabs'
import { SkeletonCard } from '../components/ui/skeleton-card'
import { Brain, Mic, Zap, Search, X } from 'lucide-react'
import { SubtleBackground } from '../components/SubtleBackground'
import type { Memory } from '../types'
import { MemoryDetailModal } from '../components/memories/MemoryDetailModal' // Import MemoryDetailModal


// Helper for Google Keep style masonry (Across then Down)
function MasonryGrid({
  memories,
  onEdit,
  onDelete,
  renderExtra
}: {
  memories: Memory[],
  onEdit: (m: Memory) => void,
  onDelete: (m: Memory) => void,
  renderExtra?: (m: Memory) => React.ReactNode
}) {
  const columns = 2

  // Column membership is sticky per memory id, not recomputed from array
  // position. Recomputing by `i % columns` every render meant removing one
  // card (e.g. tapping "Reviewed") reshuffled every card after it into a
  // different column — the card that had been sitting in the other column
  // would slide into the just-vacated slot mid-exit-animation, which read
  // as "I pressed the left button and the right card reacted." Assigning
  // once, on first sight of an id, and reusing that assignment on every
  // later render (round-robin for new ids only) keeps every other card
  // exactly where it already was.
  const columnAssignments = useRef<Map<string, number>>(new Map())
  const nextColumn = useRef(0)
  const distributedColumns = useMemo(() => {
    const cols: Memory[][] = Array.from({ length: columns }, () => [])
    const assignments = columnAssignments.current
    const liveIds = new Set(memories.map(m => m.id).filter(Boolean))
    for (const id of assignments.keys()) {
      if (!liveIds.has(id)) assignments.delete(id)
    }
    memories.forEach((memory, i) => {
      const key = memory.id
      let col = key ? assignments.get(key) : undefined
      if (col === undefined) {
        col = nextColumn.current % columns
        nextColumn.current += 1
        if (key) assignments.set(key, col)
      }
      cols[col ?? i % columns].push(memory)
    })
    return cols
  }, [memories, columns])

  return (
    <div className="flex gap-3 items-start w-full">
      {distributedColumns.map((colMemories, colIndex) => (
        <div key={colIndex} className="flex-1 flex flex-col gap-3 min-w-0">
          {colMemories.map((memory, index) => (
            <motion.div
              key={memory.id || `memory-${colIndex}-${index}`}
              className="w-full"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.18, delay: index * 0.03 }}
              layout
            >
              <MemoryCard
                memory={memory}
                onEdit={onEdit}
                onDelete={onDelete}

              />
              {renderExtra && renderExtra(memory)}
            </motion.div>
          ))}
        </div>
      ))}
    </div>
  )
}

export function MemoriesPage() {
  // Thin auth gate — keeps rules-of-hooks happy by fully short-circuiting
  // BEFORE the inner component (and all its hooks) ever mounts. The inner
  // component then runs without conditional hook calls.
  const { isAuthenticated, loading: authLoading } = useAuthContext()
  if (!authLoading && !isAuthenticated) {
    return (
      <div style={{ backgroundColor: 'var(--brand-bg)' }} className="min-h-screen pt-12">
        <SignInNudge variant="thoughts" />
      </div>
    )
  }
  return <MemoriesPageInner />
}

function MemoriesPageInner() {
  const navigate = useNavigate()
  const location = useLocation()
  const { memories, fetchMemories, loading, error, deleteMemory, clearError } = useMemoryStore()
  const { fetchPrompts: fetchOnboardingPrompts } = useOnboardingStore()
  const { addToast } = useToast()
  const { isOnline } = useOnlineStatus()
  const [resurfacing, setResurfacing] = useState<Memory[]>([])
  const [view, setView] = useState<'recent' | 'resurfacing'>('recent')
  const [loadingResurfacing, setLoadingResurfacing] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()
  const [selectedMemoryForModal, setSelectedMemoryForModal] = useState<Memory | null>(null) // State for the detail modal
  const [showDetailModal, setShowDetailModal] = useState(false) // State to open/close the detail modal

  // Progressive scroll-load. Render the first PAGE_SIZE thoughts; as the
  // user scrolls near the bottom, grow the visible window. Avoids the
  // hit of rendering hundreds of memory cards up-front.
  const PAGE_SIZE = 30
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)

  // Always pass a live copy from the store so pin/unpin state stays fresh in the modal
  const liveSelectedMemory = useMemo(
    () => selectedMemoryForModal
      ? (memories.find(m => m.id === selectedMemoryForModal.id) ?? selectedMemoryForModal)
      : null,
    [memories, selectedMemoryForModal]
  )

  // Search state (tag filtering has been removed from this page)
  const [searchQuery, setSearchQuery] = useState('')


  // Effect to handle deep linking via ID
  useEffect(() => {
    const memoryId = searchParams.get('id')

    // If no ID or already showing this memory, skip
    if (!memoryId || selectedMemoryForModal?.id === memoryId) return

    // 1. Try to find in loaded memories
    const memory = memories.find(m => m.id === memoryId) || resurfacing.find(m => m.id === memoryId)

    if (memory) {
      setSelectedMemoryForModal(memory)
      setShowDetailModal(true)
    } else {
      // 2. If not locally available, fetch from API
      console.log(`[MemoriesPage] Memory ${memoryId} not in list, fetching...`)
      fetch(`/api/memories?id=${memoryId}`)
        .then(res => {
          if (!res.ok) throw new Error('Memory not found')
          return res.json()
        })
        .then(data => {
          if (data.memory) {
            setSelectedMemoryForModal(data.memory)
            setShowDetailModal(true)
          }
        })
        .catch(err => {
          console.error('[MemoriesPage] Failed to load deep-linked memory:', err)
          addToast({
            title: 'Thought not found',
            description: 'Could not load the requested thought.',
            variant: 'destructive'
          })
        })
    }
  }, [searchParams, memories, resurfacing])

  // Clear URL param when modal closes
  const handleCloseModal = () => {
    setShowDetailModal(false)
    setSelectedMemoryForModal(null)
    setSearchParams(params => {
      params.delete('id')
      return params
    })
  }
  // Use store's fetchMemories directly - it has built-in caching!
  const loadMemories = useCallback(async (force = false) => {
    try {
      await fetchMemories(force)
    } catch (error) {
      console.error('Failed to load memories:', error)
    }
  }, [fetchMemories])

  const fetchResurfacing = useCallback(async () => {
    setLoadingResurfacing(true)
    try {
      const response = await fetch('/api/memories?resurfacing=true')
      const data = await response.json()
      setResurfacing(data.memories || [])
    } catch (err) {
      console.error('Failed to fetch resurfacing memories:', err)
    } finally {
      setLoadingResurfacing(false)
    }
  }, [])

  // Fetch data on mount and when navigating back to this page (like HomePage).
  // Force-refresh on mount: the 5-min in-memory cache + Dexie offline cache
  // were keeping stale snapshots alive (a 25-row cap from a prior backend
  // limit was sticking around). The thoughts page is the canonical view of
  // the corpus, so always fetch fresh on entry.
  useEffect(() => {
    const loadData = async () => {
      clearError()

      if (view === 'resurfacing') {
        await fetchResurfacing()
      } else {
        await loadMemories(true)
        fetchOnboardingPrompts() // Load suggested follow-up prompts
        // Always fetch the resurface queue on page entry so the tab
        // label shows a real count instead of "(0)" until the user
        // switches over. Previously the count only ever updated when
        // you actively visited the Resurface tab, which felt like a
        // bug — you'd land here with five things to revisit and not
        // know it.
        fetchResurfacing()
      }
    }
    loadData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key, view]) // Re-run when navigating to page OR when view changes

  // Memoize unprocessed count to avoid unnecessary re-renders
  const unprocessedCount = useMemo(() => {
    return memories.filter(m => !m.processed).length
  }, [memories])

  // Track if we're currently polling to prevent duplicate fetches
  const isPollingRef = useRef(false)

  // Poll for updates when there are unprocessed memories
  // Use normal fetch (not forced) so store's smart state updates prevent unnecessary re-renders
  useEffect(() => {
    if (unprocessedCount === 0) {
      isPollingRef.current = false
      return
    }

    if (!isPollingRef.current) {
      isPollingRef.current = true
    }

    const pollInterval = setInterval(async () => {
      try {
        // Don't force refresh - let store's smart state updates handle it
        // This prevents flickering by skipping updates when data hasn't changed
        await loadMemories(false)
      } catch (error) {
        console.error('Polling error:', error)
      }
    }, 10000) // Poll every 10 seconds

    return () => {
      clearInterval(pollInterval)
      isPollingRef.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unprocessedCount]) // Only re-run when unprocessed count changes

  const handleReview = async (memoryId: string) => {
    try {
      const res = await fetch(`/api/memories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: memoryId })
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setResurfacing(prev => prev.filter(m => m.id !== memoryId))
    } catch (err) {
      console.error('Failed to mark as reviewed:', err)
      addToast({ title: "Couldn't mark as reviewed", description: 'Try again in a moment.', variant: 'destructive' })
    }
  }

  // useCallback so the memoized MemoryCard inside MasonryGrid actually skips
  // re-renders when unrelated state on this page changes.
  const handleOpenDetail = useCallback((memory: Memory) => {
    setSelectedMemoryForModal(memory)
    setShowDetailModal(true)
  }, [])

  // Called after MemoryCard has already confirmed and deleted the memory.
  // No need for another confirm dialog  just refresh the list.
  const handleDelete = useCallback(async (_memory: Memory) => {
    await loadMemories(true)
  }, [loadMemories])

  // The tag strip + top-of-page resurface block have been removed from
  // this page. Tags are still editable on a single thought (see the
  // detail modal); themes are the canonical organising axis now.
  // Resurfacing lives on the home page as "Thought of the day".

  // Reset the progressive window when filters change.
  useEffect(() => {
    setVisibleCount(PAGE_SIZE)
  }, [view, searchQuery])

  // Window-scroll-based progressive loading. Capacitor / Android WebView
  // had IntersectionObserver inconsistencies (sometimes the sentinel
  // never reported as intersecting), so we just listen for scroll on
  // the document and grow the window when we're near the bottom. Works
  // identically across desktop, mobile, and Capacitor.
  const visibleCountRef = useRef(visibleCount)
  visibleCountRef.current = visibleCount
  const totalCountRef = useRef(0)
  useEffect(() => {
    // The bottom-of-page check reads layout (document.body.offsetHeight),
    // which forces the browser to flush any pending layout work first —
    // doing that on every raw scroll event (they can fire dozens of times
    // a second) is the layout-thrashing kind of jank. rAF-gating it caps
    // the read to once per rendered frame, which is all it can ever act on
    // anyway.
    let ticking = false
    const checkAndLoad = () => {
      if (visibleCountRef.current >= totalCountRef.current) return
      const nearBottom =
        window.innerHeight + window.scrollY >= document.body.offsetHeight - 800
      if (nearBottom) {
        setVisibleCount(c => c + PAGE_SIZE)
      }
    }
    const onScrollOrResize = () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(() => {
        checkAndLoad()
        ticking = false
      })
    }
    window.addEventListener('scroll', onScrollOrResize, { passive: true })
    window.addEventListener('resize', onScrollOrResize)
    // Initial check — if the page is short enough that the bottom is
    // already in view, load more immediately.
    checkAndLoad()
    return () => {
      window.removeEventListener('scroll', onScrollOrResize)
      window.removeEventListener('resize', onScrollOrResize)
    }
  }, [])

  // Memoize displayMemories to prevent recalculation on every render
  const baseMemories = useMemo(() => {
    return view === 'resurfacing' ? resurfacing : memories
  }, [view, memories, resurfacing])

  // Apply search filter (tag filtering has moved off this page).
  const displayMemories = useMemo(() => {
    let filtered = baseMemories
    const q = searchQuery.trim().toLowerCase()
    if (q) {
      filtered = filtered.filter(m => {
        const inTitle = m.title?.toLowerCase().includes(q)
        const inBody = m.body?.toLowerCase().includes(q)
        const inTags = m.tags?.some(t => t.toLowerCase().includes(q))
        return inTitle || inBody || inTags
      })
    }
    return filtered.slice().sort((a, b) => {
      const dateA = new Date(a.audiopen_created_at || a.created_at).getTime()
      const dateB = new Date(b.audiopen_created_at || b.created_at).getTime()
      return dateB - dateA
    })
  }, [baseMemories, searchQuery])

  // Keep the scroll listener's notion of total in sync without forcing
  // it to depend on displayMemories (would re-create the listener every
  // time the list changed). Set on every render — cheap.
  totalCountRef.current = displayMemories.length

  const isFiltered = searchQuery.trim().length > 0

  const isLoading = view === 'resurfacing' ? loadingResurfacing : loading

  return (
    <>
      <SubtleBackground />
      {/* Editorial header — Day One language. Serif title, hairline rule,
          quiet count. Tools sit beside the title, not above it.
          Same .page-masthead spacing as every other tab so the title
          y-position is locked across tab switches. */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col gap-3">
          <header className="page-masthead">
            <div className="page-masthead-text">
              <h1 className="page-hero">Your thoughts.</h1>
              <div className="page-eyebrow">{memories.length} captured</div>
            </div>
            <div className="page-masthead-actions">
              {view !== 'resurfacing' && <CreateMemoryDialog />}
              <button
                onClick={() => navigate('/search')}
                className="masthead-action press-spring"
                aria-label="Search everything"
                title="Search everything"
              >
                <Search className="h-5 w-5" />
              </button>
            </div>
          </header>

          <div className="flex items-center gap-3 [&>*]:flex-1 [&>*]:min-w-0">
            {/* View Toggle */}
            <PremiumTabs
              tabs={[
                { id: 'recent', label: `Thoughts (${memories.length})` },
                { id: 'resurfacing', label: `Old ones (${resurfacing.length})` },
              ]}
              activeTab={view}
              onChange={(tabId) => setView(tabId as typeof view)}
              className="flex-nowrap [&>button]:flex-1 [&>button]:justify-center"
            />
          </div>
        </div>

      <div className="page-bottom relative z-10" style={{ isolation: 'isolate' }}>
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pb-6 pt-2">
          {/* Open spread — no nested shadow box. Memories breathe on the
              page background. Day One scrapbook feel, not "premium card." */}
          <div className="mb-6 w-full max-w-full">

            {/* The in-page search bar + tag strip have been removed.
                The masthead's top-right search icon opens the full
                global search; tag-as-filter has moved off this page in
                favour of the Themes tab. */}

            {/* Inner Content */}
            <div>
              {/* On This Day — Day One-style resurfacing eyebrow */}
              {view === 'resurfacing' && resurfacing.length > 0 && (
                <div className="mb-8">
                  <div className="page-eyebrow mt-0 mb-2">Worth a second look</div>
                  <p className="meta-serif">
                    Older thoughts, brought back. Mark each one when you've had another look.
                  </p>
                </div>
              )}

              {/* Error Banner */}
              {error && (
                <div className="mb-6 rounded-lg p-4 sm:p-5" style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', boxShadow: '0 0 20px rgba(239,68,68,0.1)' }}>
                  <p className="text-sm text-brand-text-secondary">{error}</p>
                </div>
              )}

              {/* Follow-up suggestions from onboarding analysis */}

              {/* Recent Memories Tab */}
              {view === 'recent' && (
                <>
                  <SuggestedPrompts />

                  {/* Loading State - Show skeleton loaders like HomePage */}
                  {isLoading && memories.length === 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      <SkeletonCard variant="grid" count={6} />
                    </div>
                  )}
                </>
              )}

              {/* Resurfacing Tab Loading - Show skeleton loaders */}
              {view === 'resurfacing' && isLoading && resurfacing.length === 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  <SkeletonCard variant="grid" count={3} />
                </div>
              )}

              {/* Empty State */}
              {!isLoading && displayMemories.length === 0 && (
                <div className="mb-8 py-16 px-6 text-center">
                  {view === 'recent' && isFiltered ? (
                    /* Search returned no results */
                    <div className="max-w-xs mx-auto space-y-4">
                      <div className="inline-flex items-center justify-center w-14 h-14 rounded-full"
                        style={{ background: 'rgba(var(--brand-primary-rgb),0.08)', border: '1px solid rgba(var(--brand-primary-rgb),0.2)' }}>
                        <Search className="h-6 w-6 text-brand-primary opacity-75" />
                      </div>
                      <h3 className="page-hero-sm mb-2">Nothing matches.</h3>
                      <p className="text-sm text-[var(--brand-text-muted)] leading-relaxed">
                        {searchQuery ? `No thoughts containing "${searchQuery}"` : 'Nothing to show with the current filter.'}
                      </p>
                      <button
                        onClick={() => { setSearchQuery('') }}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium transition-all active:scale-95"
                        style={{ background: 'rgba(var(--brand-primary-rgb),0.1)', border: '1px solid rgba(var(--brand-primary-rgb),0.25)', color: 'var(--brand-primary)' }}
                      >
                        <X className="h-3.5 w-3.5" />
                        Clear search
                      </button>
                    </div>
                  ) : view === 'recent' ? (
                    /* No memories at all — rich inspirational state */
                    <div className="max-w-sm mx-auto">
                      {/* Decorative orb */}
                      <div className="relative mx-auto w-28 h-28 mb-8">
                        <div className="absolute inset-0 rounded-full opacity-20 blur-2xl" style={{ background: 'radial-gradient(circle, var(--brand-primary), transparent)' }} />
                        <div className="relative flex items-center justify-center w-28 h-28 rounded-full"
                          style={{ background: 'radial-gradient(circle at 35% 35%, rgba(var(--brand-primary-rgb),0.15), rgba(var(--brand-primary-rgb),0.08))', border: '1px solid rgba(var(--brand-primary-rgb),0.2)' }}>
                          <Brain className="h-10 w-10 text-brand-primary opacity-80" />
                        </div>
                      </div>

                      <h3 className="page-hero-sm mb-3">Every great idea starts here.</h3>
                      <p className="meta-serif mb-8">
                        Tap one to start talking, or say anything that's on your mind.
                      </p>

                      {/* Three gentle prompts */}
                      <div className="space-y-2 mb-8 text-left">
                        {[
                          'Something you noticed today',
                          'An idea you keep coming back to',
                          'A question you can\'t stop asking',
                        ].map((prompt) => (
                          <button key={prompt} type="button"
                            onClick={() => window.dispatchEvent(new Event('openVoiceCapture'))}
                            className="w-full flex items-center gap-3 px-4 py-3 min-h-[48px] rounded-xl text-left press-spring"
                            style={{ background: 'rgba(var(--brand-primary-rgb),0.05)', border: '1px solid rgba(var(--brand-primary-rgb),0.1)' }}>
                            <Mic className="h-4 w-4 flex-shrink-0 text-brand-primary" />
                            <span className="text-sm text-[var(--brand-text-secondary)] italic">{prompt}</span>
                          </button>
                        ))}
                      </div>

                      <CreateMemoryDialog />
                    </div>
                  ) : (
                    /* Nothing to resurface */
                    <div className="max-w-xs mx-auto space-y-4">
                      <div className="inline-flex items-center justify-center w-14 h-14 rounded-full"
                        style={{ background: 'rgba(var(--brand-primary-rgb),0.08)', border: '1px solid rgba(var(--brand-primary-rgb),0.2)' }}>
                        <Zap className="h-6 w-6 text-brand-primary opacity-75" />
                      </div>
                      <h3 className="page-hero-sm mb-2">All caught up.</h3>
                      <p className="text-sm text-[var(--brand-text-muted)] leading-relaxed">
                        Nothing to revisit right now. Keep capturing thoughts and they'll resurface when the time is right.
                      </p>
                      <button
                        type="button"
                        onClick={() => window.dispatchEvent(new Event('openVoiceCapture'))}
                        className="quiet-pill min-h-[44px] px-5 mx-auto"
                      >
                        Say something now
                      </button>
                    </div>
                  )}
                </div>
              )}


              {/* Recent memories view - Google Keep Style Masonry (Across then Down) */}
              {view === 'recent' && !isLoading && memories.length > 0 && (
                <>
                  {/* The "thought from N days ago" resurface block has been
                      removed — the home page's "thought of the day" surface
                      is now the single place we resurface an old memory. */}


                  <MasonryGrid memories={displayMemories.slice(0, visibleCount)} onEdit={handleOpenDetail} onDelete={handleDelete} />
                  {visibleCount < displayMemories.length && (
                    <div className="flex flex-col items-center justify-center gap-2 py-6">
                      <span className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>
                        showing {visibleCount} of {displayMemories.length}
                      </span>
                      {/* Manual button fallback. The window-scroll listener
                          handles auto-loading; this is for users who'd rather
                          tap, or for cases where the scroll listener somehow
                          doesn't fire. */}
                      <button
                        type="button"
                        onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
                        className="quiet-pill min-h-[44px] px-5 text-[13px]"
                      >
                        load more
                      </button>
                    </div>
                  )}
                </>
              )}

              {/* Resurfacing Memories Grid - Google Keep Style Masonry */}
              {view === 'resurfacing' && !isLoading && resurfacing.length > 0 && (
                <MasonryGrid
                  memories={resurfacing}
                  onEdit={handleOpenDetail}
                  onDelete={handleDelete}
                  renderExtra={(memory) => (
                    <Button
                      onClick={() => handleReview(memory.id)}
                      variant="default"
                      className="quiet-pill w-full justify-center mt-3 min-h-[44px] text-[13px]"
                    >
                      Reviewed
                    </Button>
                  )}
                />
              )}
            </div>
          </div>
        </div>



      </div>

      {/* Detail Modal for Deep Linking or Edit */}
      {liveSelectedMemory && (
        <MemoryDetailModal
          memory={liveSelectedMemory}
          isOpen={showDetailModal}
          onClose={handleCloseModal}
        />
      )}

    </>
  )
}
