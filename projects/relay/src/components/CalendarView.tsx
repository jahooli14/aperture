import { useEffect, useMemo, useState } from 'react'
import {
  buildMonthDays,
  findMostRecentSealedDay,
  formatMonthHeading,
  monthProgress,
  resolveMonthTheme,
  SEASON_THEMES,
  shiftMonth,
  THEME_OPTIONS,
  toLocalDateKey,
  type CalendarDay,
  type SeasonThemeId,
  type StoryMonth,
} from '../lib/calendar'
import { authorColour } from '../lib/format'
import type { Line, Member } from '../lib/types'
import { DoorStage } from './DoorStage'
import { SeasonMotif } from './SeasonMotif'

/**
 * The story as a calendar of doors — Advent in December, seasonal themes
 * year-round, with an optional custom title & theme per month.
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
  storyMonths,
  monthsStorageReady,
  initialOpenToday,
  onClearInitialOpen,
  onUnseal,
  onSubmitLine,
  onMark,
  onSaveMonth,
  onJumpToThread,
}: {
  storyId: string
  lines: Line[]
  members: Member[]
  currentUserId: string
  readPosition: number
  unsealedLineIds: ReadonlySet<string>
  canWrite: boolean
  waitingOn: string | null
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

  const sealedDay = useMemo(() => findMostRecentSealedDay(days), [days])
  const progress = useMemo(() => monthProgress(days, theme.id), [days, theme.id])
  const { monthName, year } = formatMonthHeading(monthKey)

  // Sync theme editor inputs when switching months or opening the editor.
  useEffect(() => {
    setDraftTitle(monthConfig?.title ?? '')
    setDraftTheme(monthConfig?.theme ?? '')
    setThemeError(null)
  }, [monthKey, monthConfig, editingTheme])

  // If the user arrived via a notification deep-link (?open=today), open the
  // sealed door (or today's door) right away.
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
  const lastLine = lines[lines.length - 1] ?? null

  const mainDays = theme.id === 'advent' && days.some((d) => d.isAfterAdvent)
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

  return (
    <div className={`cal-theme-${theme.id} py-5`}>
      {/* Month header */}
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span
              className="inline-flex h-7 w-7 items-center justify-center rounded-full"
              style={{ background: 'var(--door-badge-bg)', color: 'var(--door-badge-ink)' }}
            >
              <SeasonMotif motif={theme.motif} size={15} />
            </span>
            <h2 className="display text-2xl font-semibold leading-tight">
              {monthName} <span className="font-normal text-muted">{year}</span>
            </h2>
          </div>
          <p className="mt-1 text-xs text-muted">
            {monthConfig?.title ? (
              <span className="font-medium text-ink">{monthConfig.title}</span>
            ) : (
              theme.subtitle
            )}
            <span className="mx-1.5 text-faint">·</span>
            <span className="tabular-nums">{progress.label}</span>
          </p>
        </div>

        <div className="flex items-center gap-1 pt-0.5">
          {monthKey !== currentMonthKey && (
            <button
              type="button"
              onClick={() => setMonthKey(currentMonthKey)}
              className="rounded-md border border-rule px-2 py-1 text-xs font-medium text-muted hover:text-ink"
            >
              Today
            </button>
          )}
          <button
            type="button"
            onClick={() => setMonthKey((k) => shiftMonth(k, -1))}
            aria-label="Previous month"
            className="rounded-md border border-rule p-1.5 text-muted hover:bg-sunk hover:text-ink"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => setMonthKey((k) => shiftMonth(k, 1))}
            aria-label="Next month"
            className="rounded-md border border-rule p-1.5 text-muted hover:bg-sunk hover:text-ink"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => setEditingTheme((v) => !v)}
            aria-expanded={editingTheme}
            className="ml-0.5 rounded-md border border-rule px-2 py-1 text-xs font-medium text-muted hover:bg-sunk hover:text-ink"
          >
            Theme
          </button>
        </div>
      </div>

      {/* Optional custom monthly title & theme drawer */}
      {editingTheme && (
        <div className="surface mb-4 space-y-3 p-4">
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

      {/* Hero banner when a sealed door is waiting to be opened */}
      {sealedDay && (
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
              <p className="text-xs opacity-80">Tap to break the seal and read today&apos;s bit</p>
            </div>
          </div>
          <span className="shrink-0 text-xs font-semibold uppercase tracking-wider opacity-90">
            Open →
          </span>
        </button>
      )}

      {/* Quiet whisper when tapping a locked future door */}
      {lockedHint && (
        <p className="mb-3 rounded-lg border border-rule bg-sunk px-3 py-2 text-center text-xs text-muted">
          {lockedHint.label}
        </p>
      )}

      {/* Main calendar door grid */}
      <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
        {mainDays.map((day) => (
          <DoorTile
            key={day.dateKey}
            day={day}
            theme={theme}
            orderByUser={orderByUser}
            canWrite={canWrite}
            shaking={lockedHint?.day === day.day}
            onClick={() => handleDoorClick(day)}
          />
        ))}
      </div>

      {/* Dec 26–31 tucked quietly beneath the 25 Advent doors */}
      {afterAdventDays.length > 0 && (
        <div className="mt-5">
          <p className="mb-2.5 text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-faint">
            Between the years
          </p>
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
            {afterAdventDays.map((day) => (
              <DoorTile
                key={day.dateKey}
                day={day}
                theme={theme}
                orderByUser={orderByUser}
                canWrite={canWrite}
                shaking={lockedHint?.day === day.day}
                onClick={() => handleDoorClick(day)}
              />
            ))}
          </div>
        </div>
      )}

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
          previousLine={lastLine ? { body: lastLine.body, display_name: lastLine.display_name } : null}
          onUnseal={onUnseal}
          onSubmitLine={onSubmitLine}
          onMark={onMark}
          onJumpToThread={(pos) => {
            setActiveDayKey(null)
            onJumpToThread(pos)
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
          style={isSealed ? { color: 'var(--door-ink)' } : undefined}
        >
          {day.day}
        </span>

        {isSealed ? (
          <span className="wax-seal wax-seal-pulse h-6 w-6 text-[0.7rem]">{sealInitial}</span>
        ) : isFuture ? (
          <span className="text-[0.65rem] text-faint" aria-hidden="true">
            {day.isAdventFinale ? <SeasonMotif motif={theme.motif} size={13} /> : '·'}
          </span>
        ) : day.state === 'today' ? (
          <span
            className="rounded-full px-1.5 py-0.5 text-[0.58rem] font-bold uppercase tracking-wider"
            style={{ background: 'var(--door-badge-bg)', color: 'var(--door-badge-ink)' }}
          >
            Today
          </span>
        ) : (
          <span className="text-[0.62rem] text-faint">{day.weekday}</span>
        )}
      </div>

      <div className="mt-2 w-full">
        {isSealed ? (
          <p className="truncate text-[0.68rem] font-medium opacity-90">
            From {day.sealedBy?.display_name ?? 'friend'}
          </p>
        ) : isOpen && firstLine ? (
          <>
            <p className="prose-story line-clamp-2 text-[0.74rem] leading-snug text-body">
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
                <span className="ml-0.5 text-[0.6rem] tabular-nums text-faint">
                  {day.lines.length}
                </span>
              )}
            </div>
          </>
        ) : isTodayEmpty ? (
          <p className="text-[0.7rem] font-medium text-muted">
            {canWrite ? 'Open & write →' : 'Waiting…'}
          </p>
        ) : isFuture ? (
          <p className="text-[0.65rem] text-faint">
            {day.isAdventFinale ? 'Christmas Day' : day.weekday}
          </p>
        ) : (
          <p className="text-[0.64rem] text-faint">—</p>
        )}
      </div>
    </button>
  )
}
