import { useEffect, useMemo, useState } from 'react'
import {
  buildMonthDays,
  findMostRecentSealedDay,
  formatMonthHeading,
  linesBeforeDay,
  monthProgress,
  recentReadableLines,
  resolveMonthTheme,
  SEASON_THEMES,
  shiftMonth,
  THEME_OPTIONS,
  toLocalDateKey,
  type CalendarDay,
  type SeasonThemeId,
  type StoryMonth,
} from '../lib/calendar'
import { authorColour, timeAgo } from '../lib/format'
import { typesetInline } from '../lib/typeset'
import type { StoryCallback } from '../lib/callbacks'
import type { Line, Member, Streak } from '../lib/types'
import { DoorStage } from './DoorStage'
import { SeasonMotif } from './SeasonMotif'
import { SeasonScene } from './SeasonScene'

/**
 * The story as an illustrated Advent & seasonal calendar board, with a visible
 * story thread entering from earlier lines, weaving through every door, and
 * continuing into the next month.
 */
export function CalendarView({
  storyId,
  lines,
  members,
  currentUserId,
  readPosition,
  unsealedLineIds,
  canWrite,
  waitingOn,
  streak,
  callbacks,
  storyMonths,
  monthsStorageReady,
  initialOpenToday,
  onClearInitialOpen,
  onUnseal,
  onSubmitLine,
  onMark,
  onSaveMonth,
  onJumpToThread,
  onOpenIndex,
}: {
  storyId: string
  lines: Line[]
  members: Member[]
  currentUserId: string
  readPosition: number
  unsealedLineIds: ReadonlySet<string>
  canWrite: boolean
  waitingOn: string | null
  streak: Streak
  callbacks: StoryCallback[]
  storyMonths: StoryMonth[]
  monthsStorageReady: boolean
  /** True when arriving from a notification deep-link (?open=today). */
  initialOpenToday: boolean
  onClearInitialOpen: () => void
  onUnseal: (lineIds: string[]) => void
  onSubmitLine: (body: string, chapterTitle?: string) => Promise<void>
  onMark: (line: Line) => void
  onSaveMonth: (input: { month_key: string; title: string | null; theme: SeasonThemeId | null }) => Promise<void>
  onJumpToThread: (position: number) => void
  onOpenIndex: () => void
}) {
  const todayKey = toLocalDateKey(new Date())
  const currentMonthKey = todayKey.slice(0, 7)

  const [monthKey, setMonthKey] = useState(currentMonthKey)
  const [activeDayKey, setActiveDayKey] = useState<string | null>(null)
  const [lockedHint, setLockedHint] = useState<{ day: number; label: string } | null>(null)
  const [editingTheme, setEditingTheme] = useState(false)
  const [draftTitle, setDraftTitle] = useState('')
  const [draftTheme, setDraftTheme] = useState<SeasonThemeId | ''>('')
  const [savingTheme, setSavingTheme] = useState(false)
  const [themeError, setThemeError] = useState<string | null>(null)

  const orderByUser = useMemo(
    () => new Map(members.map((m) => [m.user_id, m.turn_order])),
    [members]
  )

  const monthConfig = useMemo(
    () => storyMonths.find((m) => m.month_key === monthKey) ?? null,
    [storyMonths, monthKey]
  )

  const theme = useMemo(
    () => resolveMonthTheme(monthKey, monthConfig?.theme ?? null),
    [monthKey, monthConfig]
  )

  const days = useMemo(
    () =>
      buildMonthDays({
        monthKey,
        lines,
        currentUserId,
        readPosition,
        unsealedLineIds,
        todayKey,
        theme: theme.id,
      }),
    [monthKey, lines, currentUserId, readPosition, unsealedLineIds, todayKey, theme.id]
  )

  const storySoFar = useMemo(
    () =>
      recentReadableLines({
        lines,
        currentUserId,
        readPosition,
        unsealedLineIds,
        count: 2,
      }),
    [lines, currentUserId, readPosition, unsealedLineIds]
  )

  const sealedDay = useMemo(() => findMostRecentSealedDay(days), [days])
  const todayDay = useMemo(() => days.find((d) => d.state === 'today') ?? null, [days])
  const progress = useMemo(() => monthProgress(days, theme.id), [days, theme.id])
  const { monthName, year } = formatMonthHeading(monthKey)
  const nextMonthName = formatMonthHeading(shiftMonth(monthKey, 1)).monthName

  useEffect(() => {
    setDraftTitle(monthConfig?.title ?? '')
    setDraftTheme(monthConfig?.theme ?? '')
    setThemeError(null)
  }, [monthKey, monthConfig, editingTheme])

  useEffect(() => {
    if (!initialOpenToday || days.length === 0) return
    const target = findMostRecentSealedDay(days) ?? days.find((d) => d.state === 'today') ?? null
    if (target) {
      setMonthKey(currentMonthKey)
      setActiveDayKey(target.dateKey)
    }
    onClearInitialOpen()
  }, [initialOpenToday, days, currentMonthKey, onClearInitialOpen])

  const activeDay = activeDayKey ? days.find((d) => d.dateKey === activeDayKey) ?? null : null
  const activePreceding = useMemo(
    () => (activeDay ? linesBeforeDay(lines, activeDay, 2) : []),
    [lines, activeDay]
  )

  const mainDays =
    theme.id === 'advent' && days.some((d) => d.isAfterAdvent)
      ? days.filter((d) => !d.isAfterAdvent)
      : days
  const afterAdventDays = theme.id === 'advent' ? days.filter((d) => d.isAfterAdvent) : []

  function handleDoorClick(day: CalendarDay) {
    if (day.state === 'future') {
      setLockedHint({ day: day.day, label: `Door ${day.day} opens on ${day.day} ${monthName.slice(0, 3)}` })
      window.setTimeout(() => {
        setLockedHint((prev) => (prev?.day === day.day ? null : prev))
      }, 2200)
      return
    }
    setActiveDayKey(day.dateKey)
  }

  async function saveMonthTheme() {
    setSavingTheme(true)
    setThemeError(null)
    try {
      await onSaveMonth({
        month_key: monthKey,
        title: draftTitle.trim() || null,
        theme: draftTheme || null,
      })
      setEditingTheme(false)
    } catch (e) {
      setThemeError(e instanceof Error ? e.message : 'Could not save month theme')
    } finally {
      setSavingTheme(false)
    }
  }

  const isAdventDec = theme.id === 'advent' && days.some((d) => d.isAdventFinale)

  return (
    <div className={`cal-theme-${theme.id} py-4`}>
      {/* 1. Story so far: what came before, so you never open a door blind */}
      {storySoFar.length > 0 && (
        <section className="surface p-4" aria-label="Where the story left off">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[0.66rem] font-semibold uppercase tracking-[0.12em] text-muted">
              Where the story left off
            </span>
            <button
              type="button"
              onClick={() => onJumpToThread(storySoFar[storySoFar.length - 1].position)}
              className="text-xs font-medium text-muted hover:text-ink"
            >
              Read full thread →
            </button>
          </div>
          <div className="space-y-2.5">
            {storySoFar.map((line) => {
              const colour = authorColour(orderByUser.get(line.author_id) ?? 0)
              return (
                <div
                  key={line.id}
                  className="border-l-2 pl-3"
                  style={{ borderColor: colour }}
                >
                  <p className="prose-story line-clamp-3 text-[0.95rem] leading-relaxed">
                    {typesetInline(line.body)}
                  </p>
                  <p className="mt-0.5 text-[0.68rem] font-medium text-faint">
                    {line.display_name} · {timeAgo(line.created_at)}
                  </p>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* Visual story thread entering this month's calendar board */}
      <div className="story-thread-stem py-1" aria-hidden="true">
        <span className="story-thread-line" />
        <span className="text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-faint">
          {isAdventDec ? 'Story thread · December Advent' : `Story thread · ${monthName}`}
        </span>
        <span className="story-thread-line" />
      </div>

      {/* 2. The Illustrated Advent / Seasonal Storyboard */}
      <section className="advent-board">
        <SeasonScene theme={theme.id} />
        <div className="relative z-10">
        {/* Board crest & month controls */}
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-white/15 pb-3.5">
          <div>
            <div className="flex items-center gap-2">
              <span
                className="inline-flex h-7 w-7 items-center justify-center rounded-full"
                style={{ background: 'var(--door-badge-bg)', color: 'var(--door-badge-ink)' }}
              >
                <SeasonMotif motif={theme.motif} size={15} />
              </span>
              <h2 className="display text-2xl font-semibold leading-tight" style={{ color: 'var(--door-ink)' }}>
                {isAdventDec ? 'Advent Calendar' : monthName}{' '}
                <span className="font-normal opacity-75">
                  {isAdventDec ? `· Dec ${year}` : year}
                </span>
              </h2>
            </div>
            <p className="mt-1 text-xs opacity-80">
              {monthConfig?.title ? (
                <span className="font-semibold">{monthConfig.title}</span>
              ) : (
                theme.subtitle
              )}
              <span className="mx-1.5 opacity-50">·</span>
              <span className="tabular-nums">{progress.label}</span>
              {streak.current > 0 && (
                <>
                  <span className="mx-1.5 opacity-50">·</span>
                  <span className="tabular-nums font-medium">
                    {streak.current}d streak {streak.activeToday ? '✓ today covered' : '· needs a line today'}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-1">
            {monthKey !== currentMonthKey && (
              <button
                type="button"
                onClick={() => setMonthKey(currentMonthKey)}
                className="rounded-md border border-white/20 bg-white/10 px-2 py-1 text-xs font-medium hover:bg-white/20"
              >
                Today
              </button>
            )}
            <button
              type="button"
              onClick={() => setMonthKey((k) => shiftMonth(k, -1))}
              aria-label="Previous month"
              className="rounded-md border border-white/20 bg-white/5 p-1.5 hover:bg-white/15"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setMonthKey((k) => shiftMonth(k, 1))}
              aria-label="Next month"
              className="rounded-md border border-white/20 bg-white/5 p-1.5 hover:bg-white/15"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setEditingTheme((v) => !v)}
              aria-expanded={editingTheme}
              className="ml-0.5 rounded-md border border-white/20 bg-white/5 px-2.5 py-1 text-xs font-medium hover:bg-white/15"
            >
              Theme
            </button>
          </div>
        </div>

        {/* Optional custom monthly title & theme drawer */}
        {editingTheme && (
          <div className="surface mb-4 space-y-3 p-4 text-ink">
            <div className="flex items-center justify-between">
              <p className="label mb-0">
                {monthName} {year} theme
              </p>
              <button
                type="button"
                onClick={() => setEditingTheme(false)}
                className="text-xs text-muted hover:text-ink"
              >
                Done
              </button>
            </div>
            <div>
              <label htmlFor="month-title" className="mb-1 block text-xs text-muted">
                Custom title for this month <span className="text-faint">(optional)</span>
              </label>
              <input
                id="month-title"
                className="field py-2 text-sm"
                maxLength={80}
                placeholder={theme.subtitle}
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
              />
            </div>
            <div>
              <p className="mb-1.5 text-xs text-muted">Look &amp; season</p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setDraftTheme('')}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                    draftTheme === ''
                      ? 'border-ink bg-ink text-paper'
                      : 'border-rule text-muted hover:text-ink'
                  }`}
                >
                  Auto
                </button>
                {THEME_OPTIONS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDraftTheme(id)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${
                      draftTheme === id
                        ? 'border-ink bg-ink text-paper'
                        : 'border-rule text-muted hover:text-ink'
                    }`}
                  >
                    <SeasonMotif motif={SEASON_THEMES[id].motif} size={12} />
                    {SEASON_THEMES[id].label}
                  </button>
                ))}
              </div>
            </div>
            {!monthsStorageReady && (
              <p className="text-xs text-muted">
                Automatic seasonal themes work right away. Run migration{' '}
                <code className="text-[0.72rem]">0005_month_themes.sql</code> to save custom monthly titles.
              </p>
            )}
            {themeError && <p className="text-xs text-red-700 dark:text-red-400">{themeError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={saveMonthTheme}
                disabled={savingTheme || !monthsStorageReady}
                className="btn-primary min-h-0 px-3.5 py-1.5 text-xs"
              >
                {savingTheme ? 'Saving…' : 'Save theme'}
              </button>
            </div>
          </div>
        )}

        {/* Primary callout: either a sealed door from your friend, or today's open-to-write door */}
        {sealedDay ? (
          <button
            type="button"
            onClick={() => setActiveDayKey(sealedDay.dateKey)}
            className="door-tile-sealed mb-4 flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left"
          >
            <div className="flex items-center gap-3">
              <span className="wax-seal wax-seal-pulse h-9 w-9 shrink-0 text-sm">
                {(sealedDay.sealedBy?.display_name?.trim()[0] ?? '✦').toUpperCase()}
              </span>
              <div>
                <p className="text-sm font-semibold">
                  {sealedDay.sealedBy?.display_name ?? 'Your friend'} sealed Door {sealedDay.day}
                </p>
                <p className="text-xs opacity-85">Tap to break the wax seal &amp; read today&apos;s bit</p>
              </div>
            </div>
            <span className="shrink-0 text-xs font-semibold uppercase tracking-wider">Open →</span>
          </button>
        ) : todayDay && canWrite ? (
          <button
            type="button"
            onClick={() => setActiveDayKey(todayDay.dateKey)}
            className="mb-4 flex w-full items-center justify-between gap-3 rounded-xl border border-white/25 bg-white/10 px-4 py-3 text-left transition-colors hover:bg-white/15"
          >
            <div>
              {todayDay.lines.length > 0 ? (
                <>
                  <p className="text-sm font-semibold">
                    Door {todayDay.day} is already open ({todayDay.lines.length}{' '}
                    {todayDay.lines.length === 1 ? 'line' : 'lines'} today)
                  </p>
                  <p className="text-xs opacity-80">
                    Add another bit to today&apos;s door — extra lines today won&apos;t cover tomorrow&apos;s door
                    for the streak.
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold">
                    Your turn — Door {todayDay.day} is ready
                  </p>
                  <p className="text-xs opacity-80">
                    Open today&apos;s door to continue the story and seal it across
                  </p>
                </>
              )}
            </div>
            <span className="shrink-0 text-xs font-semibold uppercase tracking-wider">
              {todayDay.lines.length > 0 ? 'Add →' : 'Write →'}
            </span>
          </button>
        ) : null}

        {/* Quiet whisper when tapping a locked future door */}
        {lockedHint && (
          <p className="mb-3 rounded-lg border border-white/20 bg-black/25 px-3 py-2 text-center text-xs">
            {lockedHint.label}
          </p>
        )}

        {/* Main Advent / Seasonal door grid with horizontal thread connectors */}
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {mainDays.map((day, idx) => {
            const isLit = day.state !== 'future'
            const isLast = idx === mainDays.length - 1
            return (
              <div
                key={day.dateKey}
                className={`door-slot ${isLast ? 'door-slot-end' : isLit ? 'door-slot-lit' : 'door-slot-dim'} ${
                  day.isAdventFinale ? 'col-span-2' : ''
                }`}
              >
                <DoorTile
                  day={day}
                  theme={theme}
                  orderByUser={orderByUser}
                  canWrite={canWrite}
                  shaking={lockedHint?.day === day.day}
                  onClick={() => handleDoorClick(day)}
                />
              </div>
            )
          })}
        </div>

        {/* Dec 26–31 tucked quietly beneath the 25 Advent doors */}
        {afterAdventDays.length > 0 && (
          <div className="mt-5 border-t border-white/15 pt-4">
            <p className="mb-2.5 text-[0.65rem] font-semibold uppercase tracking-[0.14em] opacity-65">
              Between the years · Dec 26–31
            </p>
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
              {afterAdventDays.map((day, idx) => (
                <div
                  key={day.dateKey}
                  className={`door-slot ${
                    idx === afterAdventDays.length - 1
                      ? 'door-slot-end'
                      : day.state !== 'future'
                        ? 'door-slot-lit'
                        : 'door-slot-dim'
                  }`}
                >
                  <DoorTile
                    day={day}
                    theme={theme}
                    orderByUser={orderByUser}
                    canWrite={canWrite}
                    shaking={lockedHint?.day === day.day}
                    onClick={() => handleDoorClick(day)}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
        </div>
      </section>

      {/* Thread continuing smoothly into the next month / season */}
      <div className="story-thread-stem pt-1">
        <span className="story-thread-line-down" aria-hidden="true" />
        <button
          type="button"
          onClick={() => setMonthKey((k) => shiftMonth(k, 1))}
          className="rounded-full border border-rule bg-card px-3 py-1 text-[0.68rem] font-medium text-muted transition-colors hover:border-ink/30 hover:text-ink"
        >
          Thread continues into {nextMonthName} →
        </button>
      </div>

      {/* The 3D Door Reveal & Seal-and-Send Stage */}
      {activeDay && (
        <DoorStage
          key={activeDay.dateKey}
          storyId={storyId}
          day={activeDay}
          theme={theme}
          members={members}
          currentUserId={currentUserId}
          canWrite={canWrite}
          waitingOn={waitingOn}
          precedingLines={activePreceding}
          callbacks={callbacks}
          onUnseal={onUnseal}
          onSubmitLine={onSubmitLine}
          onMark={onMark}
          onJumpToThread={(pos) => {
            setActiveDayKey(null)
            onJumpToThread(pos)
          }}
          onOpenIndex={() => {
            setActiveDayKey(null)
            onOpenIndex()
          }}
          onClose={() => setActiveDayKey(null)}
        />
      )}
    </div>
  )
}

function DoorTile({
  day,
  theme,
  orderByUser,
  canWrite,
  shaking,
  onClick,
}: {
  day: CalendarDay
  theme: ReturnType<typeof resolveMonthTheme>
  orderByUser: Map<string, number>
  canWrite: boolean
  shaking: boolean
  onClick: () => void
}) {
  const isSealed = day.hasUnread
  const isOpen = !isSealed && day.lines.length > 0
  const isTodayEmpty = !isSealed && day.state === 'today' && day.lines.length === 0
  const isFuture = day.state === 'future'

  const stateClass = isSealed
    ? 'door-tile-sealed'
    : isOpen
      ? 'door-tile-open'
      : isTodayEmpty
        ? 'door-tile-today'
        : isFuture
          ? 'door-tile-future'
          : 'door-tile-empty'

  const firstLine = day.lines[0] ?? null
  const sealInitial = (day.sealedBy?.display_name?.trim()[0] ?? '✦').toUpperCase()

  return (
    <button
      type="button"
      onClick={onClick}
      className={`door-tile ${stateClass} ${day.isAdventFinale ? 'door-tile-finale' : ''} ${
        shaking ? 'door-shake' : ''
      }`}
      aria-label={
        isSealed
          ? `Door ${day.day}, sealed from ${day.sealedBy?.display_name ?? 'your friend'}`
          : isFuture
            ? `Door ${day.day}, locked`
            : `Door ${day.day}${day.lines.length > 0 ? `, ${day.lines.length} lines` : ''}`
      }
    >
      <div className="flex w-full items-start justify-between gap-1">
        <span
          className={`display leading-none font-semibold tabular-nums ${
            day.isAdventFinale ? 'text-2xl' : 'text-xl'
          }`}
          style={{
            color: isOpen ? 'var(--door-window-ink)' : isFuture || isSealed || isTodayEmpty ? 'var(--door-ink)' : undefined,
          }}
        >
          {day.day}
        </span>

        {isSealed ? (
          <span className="wax-seal wax-seal-pulse h-6 w-6 text-[0.7rem]">{sealInitial}</span>
        ) : isFuture ? (
          <span className="opacity-55" aria-hidden="true">
            {day.isAdventFinale ? <SeasonMotif motif={theme.motif} size={14} /> : '✦'}
          </span>
        ) : day.state === 'today' ? (
          <span
            className="rounded-full px-1.5 py-0.5 text-[0.56rem] font-bold uppercase tracking-wider"
            style={{
              background: isOpen ? 'var(--door-face)' : 'var(--door-badge-bg)',
              color: 'var(--door-ink)',
            }}
          >
            Today
          </span>
        ) : (
          <span
            className="text-[0.6rem]"
            style={{ color: isOpen ? 'var(--door-window-muted)' : undefined }}
          >
            {day.weekday}
          </span>
        )}
      </div>

      <div className="mt-2 w-full">
        {isSealed ? (
          <p className="truncate text-[0.68rem] font-medium opacity-90">
            From {day.sealedBy?.display_name ?? 'friend'}
          </p>
        ) : isOpen && firstLine ? (
          <>
            <p
              className="prose-story line-clamp-2 text-[0.74rem] leading-snug"
              style={{ color: 'var(--door-window-ink)' }}
            >
              {firstLine.body}
            </p>
            <div className="mt-1.5 flex items-center gap-1">
              {day.lines.slice(0, 4).map((line) => (
                <span
                  key={line.id}
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: authorColour(orderByUser.get(line.author_id) ?? 0) }}
                />
              ))}
              {day.lines.length > 1 && (
                <span
                  className="ml-0.5 text-[0.6rem] tabular-nums"
                  style={{ color: 'var(--door-window-muted)' }}
                >
                  {day.lines.length}
                </span>
              )}
            </div>
          </>
        ) : isTodayEmpty ? (
          <p className="text-[0.68rem] font-medium opacity-90">
            {canWrite ? 'Open & write →' : 'Waiting…'}
          </p>
        ) : isFuture ? (
          <p className="text-[0.62rem] opacity-65">
            {day.isAdventFinale ? 'Christmas Day' : day.weekday}
          </p>
        ) : (
          <p className="text-[0.62rem] opacity-55">Quiet day</p>
        )}
      </div>
    </button>
  )
}
