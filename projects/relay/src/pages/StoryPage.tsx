import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/useAuth'
import { LineList } from '../components/LineList'
import { CalendarView } from '../components/CalendarView'
import { Composer } from '../components/Composer'
import { InviteSheet } from '../components/InviteSheet'
import { StoryStats } from '../components/StoryStats'
import { IndexSheet } from '../components/IndexSheet'
import { StoryToolbar, type StoryViewMode } from '../components/StoryToolbar'
import { TurnActions } from '../components/TurnActions'
import { persistUnsealedIds, readUnsealedIds, type SeasonThemeId, type StoryMonth } from '../lib/calendar'
import { buildCallbacks } from '../lib/callbacks'
import { queueLine } from '../lib/outbox'
import { useOutbox, useReadPosition, useTimezoneSync } from '../lib/story-hooks'
import type { IndexEntry, Line, StoryDetail, StoryIndexResponse } from '../lib/types'

const VIEW_MODE_KEY = 'relay:view-mode-v2'
type Sheet = 'none' | 'writers' | 'stats' | 'index'

export default function StoryPage() {
  const { id } = useParams<{ id: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const { session } = useAuth()
  const userId = session?.user?.id ?? ''

  const [detail, setDetail] = useState<StoryDetail | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [storyMonths, setStoryMonths] = useState<StoryMonth[]>([])
  const [monthsStorageReady, setMonthsStorageReady] = useState(true)
  const [unsealedIds, setUnsealedIds] = useState<Set<string>>(() => (id ? readUnsealedIds(id) : new Set()))
  const [error, setError] = useState<string | null>(null)
  const [sheet, setSheet] = useState<Sheet>('none')
  const [landedOn, setLandedOn] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [storyIndex, setStoryIndex] = useState<StoryIndexResponse | null>(null)
  const [openTodayDoor, setOpenTodayDoor] = useState(() => searchParams.get('open') === 'today')
  const [mode, setMode] = useState<StoryViewMode>(() => {
    const requested = searchParams.get('view')
    if (requested === 'doors' || requested === 'thread' || requested === 'read') return requested
    if (searchParams.get('open') === 'today') return 'doors'
    const stored = localStorage.getItem(VIEW_MODE_KEY)
    return stored === 'thread' || stored === 'read' || stored === 'doors' ? stored : 'doors'
  })

  const endRef = useRef<HTMLDivElement>(null)
  const hasScrolled = useRef(false)

  const load = useCallback(async () => {
    if (!id) return
    try {
      const [storyDetail, { lines: loaded }] = await Promise.all([api.getStory(id), api.listLines(id)])
      setDetail(storyDetail)
      setLines(loaded)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load that story')
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  // Names and loose threads the index already knows, so they can be tapped in
  // prose or surfaced as writing callbacks without leaving the page.
  useEffect(() => {
    if (!id) return
    api
      .getIndex(id)
      .then(setStoryIndex)
      .catch(() => setStoryIndex(null))
  }, [id])

  const indexNames: IndexEntry[] = useMemo(
    () => (storyIndex?.index ? [...storyIndex.index.people, ...storyIndex.index.places] : []),
    [storyIndex]
  )

  const callbacks = useMemo(
    () =>
      buildCallbacks({
        index: storyIndex?.index,
        quietAfter: storyIndex?.quiet_after,
        lines,
      }),
    [storyIndex, lines]
  )

  // Custom monthly titles & seasonal overrides for the Doors calendar.
  useEffect(() => {
    if (!id) return
    setUnsealedIds(readUnsealedIds(id))
    api
      .listStoryMonths(id)
      .then(({ months, storage_ready }) => {
        setStoryMonths(months)
        setMonthsStorageReady(storage_ready)
      })
      .catch(() => {
        setStoryMonths([])
        setMonthsStorageReady(false)
      })
  }, [id])

  // Realtime is a nudge, not a source of truth: a new row means "go and look",
  // and the API stays the only thing that decides what you're allowed to see.
  useEffect(() => {
    if (!id) return
    const channel = supabase
      .channel(`story-${id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'relay', table: 'lines', filter: `story_id=eq.${id}` },
        () => void load()
      )
      .subscribe()
    return () => {
      void supabase.removeChannel(channel)
    }
  }, [id, load])

  useEffect(() => {
    localStorage.setItem(VIEW_MODE_KEY, mode)
  }, [mode])

  useEffect(() => {
    const requested = searchParams.get('view')
    if (requested === 'doors' || requested === 'thread' || requested === 'read') {
      setMode(requested)
    }
    if (searchParams.get('open') === 'today') {
      setMode('doors')
      setOpenTodayDoor(true)
    }
  }, [searchParams])

  const [queued, setQueued] = useOutbox(id, load)

  const readPosition = detail?.members.find((m) => m.user_id === userId)?.last_read_position ?? 0

  const latestSealedLine = useMemo(() => {
    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i]
      if (l.author_id !== userId && l.position > readPosition && !unsealedIds.has(l.id)) return l
    }
    return null
  }, [lines, userId, readPosition, unsealedIds])

  const hasSealedDoor = latestSealedLine !== null

  useReadPosition(id, lines, readPosition, mode === 'doors' && hasSealedDoor)
  useTimezoneSync(id)

  // Where this visit's new lines start, fixed on arrival so the marker stays
  // put while you read even after the server records you've caught up.
  const [newFrom, setNewFrom] = useState<number | null>(null)

  // Open on what's new, so it reads in order and ends at the composer. With
  // nothing new, open at the end as before.
  useEffect(() => {
    if (lines.length === 0 || !detail || hasScrolled.current) return
    hasScrolled.current = true
    const newest = lines[lines.length - 1]
    const from =
      readPosition > 0 && newest.position > readPosition && newest.author_id !== userId
        ? readPosition + 1
        : null
    setNewFrom(from)
    requestAnimationFrame(() => {
      const marker = from ? document.getElementById('new-since') : null
      if (marker) marker.scrollIntoView({ block: 'start' })
      else endRef.current?.scrollIntoView()
    })
  }, [lines, detail, readPosition, userId])

  const visibleLines = useMemo(() => {
    const needle = search.trim().toLowerCase()
    if (needle.length < 2) return lines
    return lines.filter((line) => line.body.toLowerCase().includes(needle))
  }, [lines, search])

  /**
   * The line appears the moment you send it and the turn moves with it. If the
   * send fails the placeholder is pulled back out; if it failed because there
   * was no connection, the line is kept and goes out when there is one.
   */
  async function addLine(body: string, chapterTitle?: string) {
    if (!id) return

    const placeholderId = `pending-${Date.now()}`
    const optimistic: Line = {
      id: placeholderId,
      author_id: userId,
      body,
      position: (lines[lines.length - 1]?.position ?? 0) + 1,
      created_at: new Date().toISOString(),
      chapter_title: chapterTitle ?? null,
      display_name: 'You',
      pending: true,
    }

    setLines((current) => [...current, optimistic])
    setDetail((current) => (current ? { ...current, can_write: false } : current))
    requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }))

    try {
      const { line } = await api.addLine(id, body, chapterTitle)
      setLines((current) => current.map((item) => (item.id === placeholderId ? line : item)))
      setQueued(null)
    } catch (e) {
      setLines((current) => current.filter((item) => item.id !== placeholderId))
      setDetail((current) => (current ? { ...current, can_write: true } : current))
      if (!navigator.onLine) {
        queueLine({ storyId: id, body, chapterTitle })
        setQueued(body)
        return
      }
      throw e
    } finally {
      void load()
    }
  }

  async function mark(line: Line) {
    if (!id) return
    setLines((current) =>
      current.map((item) =>
        item.id === line.id
          ? {
              ...item,
              marked_by_me: !item.marked_by_me,
              marks: (item.marks ?? 0) + (item.marked_by_me ? -1 : 1),
            }
          : item
      )
    )
    await api.markLine(id, line.id).catch(() => void load())
  }

  async function edit(line: Line) {
    if (!id) return
    const next = window.prompt('Fix your line', line.body)
    if (next === null || !next.trim() || next === line.body) return
    try {
      const { line: updated } = await api.editLine(id, line.id, next.trim())
      setLines((current) => current.map((item) => (item.id === line.id ? { ...item, ...updated } : item)))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not edit that line')
    }
  }

  function jumpToLine(position: number) {
    setSheet('none')
    setSearch('')
    if (mode === 'doors') setMode('thread')
    setLandedOn(position)
    requestAnimationFrame(() => {
      document.getElementById(`line-${position}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
    setTimeout(() => setLandedOn(null), 2600)
  }

  const handleUnseal = useCallback(
    (lineIds: string[]) => {
      if (!id || lineIds.length === 0) return
      setUnsealedIds((prev) => {
        const next = new Set(prev)
        for (const lid of lineIds) next.add(lid)
        persistUnsealedIds(id, next)
        return next
      })
      const unsealedPositions = lines
        .filter((l) => lineIds.includes(l.id))
        .map((l) => l.position)
      const highest = Math.max(0, ...unsealedPositions)
      if (highest > readPosition) {
        void api.setReadPosition(id, highest).catch(() => {})
      }
    },
    [id, lines, readPosition]
  )

  const handleSaveMonth = useCallback(
    async (input: { month_key: string; title: string | null; theme: SeasonThemeId | null }) => {
      if (!id) return
      const { month } = await api.saveStoryMonth(id, input)
      setStoryMonths((prev) => {
        const filtered = prev.filter((m) => m.month_key !== month.month_key)
        return month.title || month.theme ? [...filtered, month] : filtered
      })
    },
    [id]
  )

  const clearInitialOpen = useCallback(() => {
    setOpenTodayDoor(false)
    if (searchParams.has('open') || searchParams.has('view')) {
      const next = new URLSearchParams(searchParams)
      next.delete('open')
      next.delete('view')
      setSearchParams(next, { replace: true })
    }
  }, [searchParams, setSearchParams])

  if (error && !detail) return <Shell title="Story"><p className="px-4 py-10 text-sm text-red-700 dark:text-red-400">{error}</p></Shell>
  if (!detail) return <Shell title="Story"><p className="px-4 py-10 text-sm text-muted">Loading…</p></Shell>

  const { story, members, stats, whose_turn, can_write } = detail
  const upNext = members.find((m) => m.user_id === whose_turn)
  const waitingOn = can_write ? null : upNext ? upNext.display_name : null
  const isOwner = members.find((m) => m.user_id === userId)?.role === 'owner'
  const lastLine = lines[lines.length - 1] ?? null
  const sealedDoorDay = latestSealedLine ? new Date(latestSealedLine.created_at).getDate() : new Date().getDate()
  const currentMonthTheme = new Date().getMonth() === 11 ? 'advent' : 'classic'

  return (
    <div className="flex min-h-dvh flex-col">
      <StoryToolbar
        title={story.title}
        canWrite={can_write}
        waitingOn={waitingOn}
        mode={mode}
        onModeChange={setMode}
        hasSealedDoor={hasSealedDoor}
        search={search}
        onSearchChange={setSearch}
        matchCount={search.trim().length >= 2 ? visibleLines.length : null}
        onOpenSheet={setSheet}
      />

      {error && <p className="mx-auto max-w-reading px-4 pt-3 text-sm text-red-700 dark:text-red-400">{error}</p>}

      <main className="mx-auto w-full max-w-reading flex-1 px-4 pb-4">
        {mode !== 'doors' && hasSealedDoor && latestSealedLine && !search.trim() && (
          <div className={`cal-theme-${currentMonthTheme} pt-4`}>
            <button
              type="button"
              onClick={() => {
                setMode('doors')
                setOpenTodayDoor(true)
              }}
              className="door-tile-sealed flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left"
            >
              <div className="flex items-center gap-3">
                <span className="wax-seal wax-seal-pulse h-9 w-9 shrink-0 text-sm">
                  {(latestSealedLine.display_name.trim()[0] ?? '✦').toUpperCase()}
                </span>
                <div>
                  <p className="text-sm font-semibold">
                    {latestSealedLine.display_name} sealed Door {sealedDoorDay}
                  </p>
                  <p className="text-xs opacity-85">
                    Tap to open the door &amp; read today&apos;s bit
                  </p>
                </div>
              </div>
              <span className="shrink-0 text-xs font-semibold uppercase tracking-wider opacity-90">
                Open →
              </span>
            </button>
          </div>
        )}
        {mode === 'doors' && !search.trim() ? (
          <CalendarView
            storyId={story.id}
            lines={lines}
            members={members}
            currentUserId={userId}
            readPosition={readPosition}
            unsealedLineIds={unsealedIds}
            canWrite={can_write}
            waitingOn={waitingOn}
            streak={stats.streak}
            callbacks={callbacks}
            storyMonths={storyMonths}
            monthsStorageReady={monthsStorageReady}
            initialOpenToday={openTodayDoor}
            onClearInitialOpen={clearInitialOpen}
            onUnseal={handleUnseal}
            onSubmitLine={addLine}
            onMark={mark}
            onSaveMonth={handleSaveMonth}
            onJumpToThread={jumpToLine}
            onOpenIndex={() => setSheet('index')}
          />
        ) : (
          <LineList
            lines={visibleLines}
            members={members}
            mode={mode === 'read' ? 'read' : 'thread'}
            currentUserId={userId}
            landedOn={landedOn}
            newFrom={search ? null : newFrom}
            highlight={search}
            indexNames={indexNames}
            onMark={mark}
            onEdit={edit}
            onOpenName={() => setSheet('index')}
          />
        )}
        <div ref={endRef} className="h-2" />
      </main>

      <div className="sticky bottom-0 border-t border-rule bg-paper/95 backdrop-blur">
        <div className="mx-auto max-w-reading">
          {mode !== 'doors' && (
            <Composer
              storyId={story.id}
              canWrite={can_write}
              waitingOn={waitingOn}
              queuedBody={queued}
              previousLine={lastLine ? { body: lastLine.body, display_name: lastLine.display_name } : null}
              callbacks={callbacks}
              onJumpToLine={jumpToLine}
              onOpenIndex={() => setSheet('index')}
              onSubmit={addLine}
            />
          )}
          <TurnActions
            storyId={story.id}
            canWrite={can_write}
            canNudge={detail.can_nudge}
            canSkip={!can_write && story.turn_mode === 'rotation'}
            waitingOn={waitingOn}
            onChanged={load}
          />
        </div>
      </div>

      {sheet === 'writers' && (
        <InviteSheet story={story} members={members} isOwner={isOwner} onClose={() => setSheet('none')} />
      )}
      {sheet === 'stats' && (
        <StoryStats
          stats={stats}
          members={members}
          lines={lines}
          printHref={`/story/${story.id}/print`}
          onJumpToLine={jumpToLine}
          onClose={() => setSheet('none')}
        />
      )}
      {sheet === 'index' && id && (
        <IndexSheet
          storyId={id}
          onJumpToLine={jumpToLine}
          onChaptersChanged={() => void load()}
          onClose={() => setSheet('none')}
        />
      )}
    </div>
  )
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-rule bg-paper/92 backdrop-blur">
        <div className="mx-auto flex max-w-reading items-center gap-3 px-4 py-3">
          <Link to="/" aria-label="Back" className="-ml-1 p-1 text-muted hover:text-ink">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
          <h1 className="display text-lg font-semibold">{title}</h1>
        </div>
      </header>
      <main className="mx-auto max-w-reading">{children}</main>
    </div>
  )
}
