import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { formatFullDoorDate, type CalendarDay, type MonthThemeConfig } from '../lib/calendar'
import { authorColour, timeAgo } from '../lib/format'
import { clearDraft, readDraft, saveDraft } from '../lib/outbox'
import { typeset, typesetInline } from '../lib/typeset'
import type { StoryCallback } from '../lib/callbacks'
import type { Line, Member } from '../lib/types'
import { CallbackShelf } from './CallbackShelf'
import { SeasonMotif } from './SeasonMotif'

type StagePhase = 'sealed' | 'unsealing' | 'opening' | 'open' | 'sent'

const MOTES = [
  { mx: '-62px', my: '-48px' },
  { mx: '66px', my: '-42px' },
  { mx: '-74px', my: '4px' },
  { mx: '72px', my: '12px' },
  { mx: '-38px', my: '62px' },
  { mx: '44px', my: '58px' },
  { mx: '0px', my: '-72px' },
  { mx: '0px', my: '72px' },
  { mx: '-48px', my: '-18px' },
  { mx: '52px', my: '-16px' },
  { mx: '-24px', my: '-58px' },
  { mx: '28px', my: '-56px' },
]

/**
 * The tactile door-opening, reading, and "seal & send" stage.
 *
 * When a friend has left an unread line behind this day's door, the door starts
 * closed with their initial stamped in wax. Tapping breaks the seal and swings
 * the door open in 3D perspective to reveal the prose inside — and if it's your
 * turn, lets you write your reply right there and seal it back across to them.
 */
export function DoorStage({
  storyId,
  day,
  theme,
  members,
  currentUserId,
  canWrite,
  waitingOn,
  precedingLines,
  callbacks,
  onUnseal,
  onSubmitLine,
  onMark,
  onJumpToThread,
  onOpenIndex,
  onClose,
}: {
  storyId: string
  day: CalendarDay
  theme: MonthThemeConfig
  members: Member[]
  currentUserId: string
  canWrite: boolean
  waitingOn: string | null
  /** Up to 2 lines immediately preceding this door, for effortless continuity. */
  precedingLines: Line[]
  callbacks: StoryCallback[]
  onUnseal: (lineIds: string[]) => void
  onSubmitLine: (body: string, chapterTitle?: string) => Promise<void>
  onMark: (line: Line) => void
  onJumpToThread: (position: number) => void
  onOpenIndex: () => void
  onClose: () => void
}) {
  // Capture whether this door opened with a wax seal so the break + mote burst
  // finishes cleanly even after `onUnseal` marks the line read.
  const [hadSeal] = useState(() => day.hasUnread)
  const [phase, setPhase] = useState<StagePhase>(() =>
    day.hasUnread ? 'sealed' : day.state === 'today' && day.lines.length === 0 ? 'opening' : 'open'
  )
  const [showBloom, setShowBloom] = useState(false)
  const [body, setBody] = useState(() => readDraft(storyId))
  const [chapterTitle, setChapterTitle] = useState('')
  const [newChapter, setNewChapter] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [addedToOpenDoor, setAddedToOpenDoor] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const orderByUser = new Map(members.map((m) => [m.user_id, m.turn_order]))
  const me = members.find((m) => m.user_id === currentUserId)
  const otherWriter = members.find((m) => m.user_id !== currentUserId)
  const myInitial = (me?.display_name?.trim()[0] ?? 'Y').toUpperCase()
  const sealInitial = (day.sealedBy?.display_name?.trim()[0] ?? '✦').toUpperCase()

  // Persist draft as you write inside the door, shared with the main composer.
  useEffect(() => {
    saveDraft(storyId, body)
  }, [storyId, body])

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [body, phase])

  // Close on Escape.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Auto-complete the quick swing when opening a fresh today door to write.
  useEffect(() => {
    if (hadSeal || phase !== 'opening') return
    setShowBloom(true)
    const timer = window.setTimeout(() => setPhase('open'), 720)
    return () => window.clearTimeout(timer)
  }, [hadSeal, phase])

  function breakSeal() {
    if (phase !== 'sealed') return
    setPhase('unsealing')
    const unreadIds = day.lines
      .filter((l) => l.author_id !== currentUserId)
      .map((l) => l.id)
    onUnseal(unreadIds)

    window.setTimeout(() => {
      setPhase('opening')
      setShowBloom(true)
    }, 340)

    window.setTimeout(() => {
      setPhase('open')
    }, 1160)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const draft = body.trim()
    if (!draft || !canWrite || sending) return

    const draftChapter = newChapter ? chapterTitle.trim() || undefined : undefined
    const alreadyHadTodayLines = day.state === 'today' && day.lines.length > 0
    setSending(true)
    setError(null)
    try {
      await onSubmitLine(draft, draftChapter)
      setBody('')
      setChapterTitle('')
      setNewChapter(false)
      clearDraft(storyId)
      setAddedToOpenDoor(alreadyHadTodayLines)
      setSentTo(otherWriter?.display_name ?? 'your friend')
      setPhase('sent')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send that line')
    } finally {
      setSending(false)
    }
  }

  const words = body.trim() ? body.trim().split(/\s+/).length : 0
  const showComposer = phase === 'open' && canWrite && (day.state === 'today' || day.hasUnread || day.lines.length > 0)
  const fullDate = formatFullDoorDate(day.dateKey)
  const todayDate = new Date()
  const todayDayNum = todayDate.getDate()
  const tomorrowDate = new Date(todayDate)
  tomorrowDate.setDate(todayDate.getDate() + 1)
  const tomorrowDayNum = tomorrowDate.getDate()

  return (
    <div
      className={`cal-theme-${theme.id} door-stage-backdrop fixed inset-0 z-40 flex items-center justify-center p-4`}
      role="dialog"
      aria-modal="true"
      aria-label={`Door ${day.day} — ${fullDate}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="door-stage-viewport w-full max-w-md">
        <div className="mb-3 flex items-center justify-between px-1 text-white/90">
          <div className="flex items-center gap-2 text-xs font-medium tracking-wide">
            <SeasonMotif motif={theme.motif} size={15} />
            <span>
              Door {day.day} · {fullDate}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-2.5 py-1 text-xs font-medium text-white/80 hover:bg-white/10 hover:text-white"
          >
            Close
          </button>
        </div>

        <div className="door-stage-frame">
          {showBloom && <div className="door-lantern-bloom" aria-hidden="true" />}

          {/* The revealed paper alcove behind the door */}
          <div
            className={`door-stage-alcove max-h-[78dvh] overflow-y-auto p-5 sm:p-6 ${
              phase === 'sealed' || phase === 'unsealing' ? 'is-waiting' : ''
            }`}
          >
            {phase === 'sent' ? (
              <div className="flex min-h-[19rem] flex-col items-center justify-center py-6 text-center">
                <div className="relative">
                  <span className="seal-ring-ripple" aria-hidden="true" />
                  <div className="wax-seal seal-stamp-anim h-16 w-16 text-2xl">
                    {myInitial}
                  </div>
                </div>
                <p className="display mt-5 text-xl font-semibold">
                  {addedToOpenDoor
                    ? `Added to Door ${todayDayNum} & sent to ${sentTo}`
                    : `Sealed & sent to ${sentTo}`}
                </p>
                <p className="mt-1.5 max-w-xs text-sm text-muted">
                  {addedToOpenDoor
                    ? `Today's streak is covered — come back tomorrow for Door ${tomorrowDayNum} to keep it going.`
                    : `Door ${todayDayNum} is covered for today's streak. Door ${tomorrowDayNum} unlocks tomorrow.`}
                </p>
                <button type="button" onClick={onClose} className="btn-primary mt-6">
                  Back to doors
                </button>
              </div>
            ) : (
              <div className={phase === 'open' ? 'prose-emerge' : 'opacity-0'}>
                <div className="flex items-center justify-between border-b border-rule pb-3">
                  <div>
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-muted">
                      {fullDate}
                    </p>
                    <h2 className="display text-xl font-semibold">
                      {day.isAdventFinale ? 'Door 25 · Christmas Day' : `Door ${day.day}`}
                    </h2>
                  </div>
                  {(day.lines.length > 0 || precedingLines.length > 0) && (
                    <button
                      type="button"
                      onClick={() =>
                        onJumpToThread(
                          day.lines[day.lines.length - 1]?.position ??
                            precedingLines[precedingLines.length - 1].position
                        )
                      }
                      className="text-xs font-medium text-muted hover:text-ink"
                    >
                      Full thread →
                    </button>
                  )}
                </div>

                {/* Narrative context: the lines immediately before this door */}
                {precedingLines.length > 0 && (
                  <div className="mt-3.5 rounded-lg border border-rule/80 bg-sunk/60 px-3.5 py-2.5">
                    <p className="mb-1.5 text-[0.62rem] font-semibold uppercase tracking-[0.12em] text-faint">
                      Leading into Door {day.day}
                    </p>
                    <div className="space-y-2">
                      {precedingLines.map((prev) => {
                        const colour = authorColour(orderByUser.get(prev.author_id) ?? 0)
                        return (
                          <div
                            key={prev.id}
                            className="border-l-2 pl-2.5"
                            style={{ borderColor: colour }}
                          >
                            <p className="prose-story text-[0.88rem] leading-relaxed text-muted">
                              {typesetInline(prev.body)}
                            </p>
                            <p className="mt-0.5 text-[0.64rem] font-medium text-faint">
                              {prev.display_name} · {timeAgo(prev.created_at)}
                            </p>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {day.lines.length === 0 ? (
                  <p className="prose-story py-6 text-center italic text-faint">
                    {day.state === 'today'
                      ? canWrite
                        ? 'A fresh door for today. Write the next bit of the story.'
                        : `Waiting on ${waitingOn ?? 'someone'} to open today's page.`
                      : 'Nothing was written on this day.'}
                  </p>
                ) : (
                  <div className="mt-4 space-y-4">
                    {day.lines.map((line) => {
                      const colour = authorColour(orderByUser.get(line.author_id) ?? 0)
                      return (
                        <article
                          key={line.id}
                          className="rounded-r-lg border-l-2 py-1 pl-3.5 pr-2"
                          style={{
                            borderColor: colour,
                            background: `color-mix(in srgb, ${colour} 7%, transparent)`,
                          }}
                        >
                          {line.chapter_title && (
                            <p className="display mb-1.5 text-sm font-semibold text-ink">
                              {line.chapter_title}
                            </p>
                          )}
                          <div className="prose-story space-y-2">
                            {typeset(line.body).map((para, idx) => (
                              <p key={idx}>{para.text}</p>
                            ))}
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-2 text-xs text-faint">
                            <span className="line-who" style={{ color: colour }}>
                              {line.display_name} · {timeAgo(line.created_at)}
                            </span>
                            <button
                              type="button"
                              aria-pressed={Boolean(line.marked_by_me)}
                              onClick={() => onMark(line)}
                              className="line-mark"
                              title="Mark this line"
                            >
                              <span>{line.marked_by_me ? '✦' : '✧'}</span>
                              {(line.marks ?? 0) > 0 && <span>{line.marks}</span>}
                            </button>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                )}

                {showComposer && (
                  <form onSubmit={submit} className="mt-5 border-t border-rule pt-4">
                    <CallbackShelf
                      callbacks={callbacks}
                      onJumpToLine={onJumpToThread}
                      onOpenIndex={onOpenIndex}
                    />

                    {day.state === 'today' && day.lines.length > 0 && (
                      <p className="mb-2.5 rounded-lg border border-rule bg-sunk/70 px-3 py-2 text-xs text-muted">
                        Door {day.day} already has {day.lines.length}{' '}
                        {day.lines.length === 1 ? 'line' : 'lines'} today. Sending another adds to today&apos;s
                        door — Door {tomorrowDayNum} opens tomorrow and still needs a line for the streak.
                      </p>
                    )}

                    <p className="label mb-2">
                      {day.lines.length > 0 ? 'Send your bit back' : "Write today's bit"}
                    </p>

                    {newChapter && (
                      <input
                        className="field mb-2 font-story"
                        placeholder="Chapter name"
                        maxLength={120}
                        value={chapterTitle}
                        onChange={(e) => setChapterTitle(e.target.value)}
                      />
                    )}

                    <textarea
                      ref={textareaRef}
                      className="field prose-story resize-none"
                      rows={3}
                      maxLength={2000}
                      placeholder="Carry the story on…"
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                    />

                    {error && <p className="mt-2 text-xs text-red-700 dark:text-red-400">{error}</p>}

                    <div className="mt-3 flex items-center justify-between gap-3">
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-muted">
                        <input
                          type="checkbox"
                          checked={newChapter}
                          onChange={(e) => setNewChapter(e.target.checked)}
                        />
                        New chapter
                      </label>
                      <div className="flex items-center gap-3">
                        {words > 0 && (
                          <span className="text-xs tabular-nums text-faint">
                            {words} {words === 1 ? 'word' : 'words'}
                          </span>
                        )}
                        <button
                          type="submit"
                          disabled={!body.trim() || sending}
                          className="btn font-semibold text-white"
                          style={{
                            background: 'var(--door-seal)',
                            color: 'var(--door-seal-ink)',
                          }}
                        >
                          {sending
                            ? 'Sealing…'
                            : otherWriter
                              ? `Seal & send to ${otherWriter.display_name}`
                              : 'Seal & send'}
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                {!showComposer && phase === 'open' && !canWrite && day.state === 'today' && (
                  <p className="mt-5 border-t border-rule pt-3 text-center text-xs text-muted">
                    With <span className="font-medium text-ink">{waitingOn ?? 'your friend'}</span> — you&apos;ll get a
                    notification when the next door is sealed.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* The physical hinged door that swings open in 3D */}
          {(phase === 'sealed' || phase === 'unsealing' || phase === 'opening') && (
            <button
              type="button"
              onClick={breakSeal}
              className={`door-stage-leaf text-center ${
                phase === 'unsealing' ? 'is-unsealing' : phase === 'opening' ? 'is-opening' : ''
              }`}
              aria-label={`Break seal and open Door ${day.day}`}
            >
              <div className="door-stage-front">
                <div className="door-seam-glow" aria-hidden="true" />
                <div className="flex w-full items-center justify-between opacity-80">
                  <SeasonMotif motif={theme.motif} size={18} />
                  <span className="text-[0.65rem] font-semibold uppercase tracking-[0.18em]">
                    {theme.label}
                  </span>
                  <SeasonMotif motif={theme.motif} size={18} />
                </div>

                <div className="my-4 flex flex-col items-center">
                  <span
                    className="display select-none font-semibold leading-none"
                    style={{ fontSize: '4.75rem', color: 'var(--door-ink)' }}
                  >
                    {day.day}
                  </span>
                  <span className="mt-2 text-xs tracking-wide opacity-80">{fullDate}</span>

                  {hadSeal && (
                    <div className="relative mt-6 flex items-center justify-center">
                      <span
                        className={`wax-seal h-16 w-16 text-2xl ${
                          phase === 'unsealing' || phase === 'opening' ? 'wax-breaking' : 'wax-seal-pulse'
                        }`}
                      >
                        {sealInitial}
                      </span>
                      {(phase === 'unsealing' || phase === 'opening') &&
                        MOTES.map((m, i) => (
                          <span
                            key={i}
                            className="door-mote"
                            style={{ '--mx': m.mx, '--my': m.my } as CSSProperties}
                          />
                        ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  {hadSeal ? (
                    <>
                      <p className="text-sm font-medium">
                        From {day.sealedBy?.display_name ?? 'your friend'}
                        {(day.sealedBy?.count ?? 1) > 1 ? ` · ${day.sealedBy?.count} lines` : ''}
                      </p>
                      <p className="text-xs opacity-80">Tap the wax seal to open Door {day.day}</p>
                    </>
                  ) : (
                    <p className="text-xs opacity-80">Opening Door {day.day}…</p>
                  )}
                </div>
              </div>
              <div className="door-stage-back" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
