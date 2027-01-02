/**
 * The standing question — the app's diffuse-thinking half.
 *
 * A session is focused time: you sit down, you work, you stop. This is the
 * other mode. One question about one project, put in front of you when you
 * open the app and left there for days, so it can be carried around and
 * answered on a walk rather than at a desk. Nothing here is a task and
 * nothing is due.
 *
 * Rendered as the H1 perforated ticket (.riso-ticket on var(--butter)):
 * monospace header, Literata question, dashed tear-line, a link to make it an episode
 * dictaphone player, and tactile stance/action controls.
 */

import { ThreadTrail } from './ThreadTrail'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useInRouterContext } from 'react-router-dom'
import { Bookmark, Mic } from 'lucide-react'
import { VoiceInput } from '../VoiceInput'
import { freshNoteLabel } from '../../lib/freshNote'
import { carryFromLine } from '../../lib/carryFrom'
import { haptic } from '../../utils/haptics'
import { api } from '../../lib/apiClient'
import { splitSentences } from '../../lib/takeText'
import { useProjectStore, useFocusProject } from '../../stores/useProjectStore'
import { useHomeAnswerStore } from '../../stores/useHomeAnswerStore'
import { TryItRow } from './TryItRow'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { newIdeaInput, projectStage } from '../../lib/projectStage'
import type { Project } from '../../types'
import { MakeEpisodeLink } from '../podcast/MakeEpisodeLink'
import { CarryFullScreen } from './CarryFullScreen'
import { getCarrying, setCarrying, isCarriedFromEarlier } from '../../lib/carrying'

const FORM_LABELS: Record<string, string> = {
  thought_experiment: 'A question',
  constraint: 'Try this',
  fact: 'A fact',
  idea: "An idea only you'd make",
}

export interface StandingQuestionSpark {
  id: string
  type: string
  text: string
  project_id: string | null
  project_title?: string | null
  projects?: { title: string } | null
  /** What the question was built from -- what was put next to what. */
  sources?: { kind: string; title: string; at?: string; url?: string }[] | null
  /** What they'd do differently if it's right (sparks.stake). */
  stake?: string | null
  /** How strongly the judge backed it, 0-100. Shown quietly. */
  score?: number | null
  /** Which form the daily item takes (take-form.ts); null on older ones. */
  form?: 'thought_experiment' | 'constraint' | 'fact' | 'idea' | null
  /** The lines of the thread before this one, oldest first (mull-thread.ts). */
  earlier?: string[] | null
  /** When the take was first shown to the user (ISO timestamp). */
  shown_at?: string | null
}

function isShownBeforeToday(shownAt?: string | null): boolean {
  if (!shownAt) return false
  const ts = Date.parse(shownAt)
  if (!Number.isFinite(ts)) return false
  const todayMidnight = new Date()
  todayMidnight.setHours(0, 0, 0, 0)
  return ts < todayMidnight.getTime()
}

/** Every spark is a question now. */
export function isStandingQuestion(spark: { type: string } | null | undefined): boolean {
  return !!spark
}

export type Stance = 'yes' | 'no' | 'sort_of'

const STANCES: { id: Stance; label: string; hint: string }[] = [
  { id: 'yes', label: 'yes', hint: 'What would you do differently?' },
  { id: 'no', label: 'no', hint: "What's actually true?" },
  { id: 'sort_of', label: 'sort of', hint: 'Where does it break?' },
]

/** A secondary action on the ticket: plain text, never a second button. */
const quietLink = 'min-h-[40px] px-1 text-[13px] font-medium text-[#343a63] underline underline-offset-2 decoration-[#11152a]/25 hover:text-[#11152a] disabled:opacity-45'

const ticketSurfaceStyle = {
  background: 'var(--butter)',
  color: '#11152a',
}

function ProjectChipLink({ to, className, children }: { to: string; className: string; children: ReactNode }) {
  const inRouter = useInRouterContext()
  if (inRouter) {
    return (
      <Link to={to} className={className} onClick={() => haptic.light()}>
        {children}
      </Link>
    )
  }
  return (
    <a href={to} className={className} onClick={() => haptic.light()}>
      {children}
    </a>
  )
}

let cachedTodaySpark: StandingQuestionSpark | null = null
let cachedTodayLoaded = false
let cachedTodayAt = 0

export function StandingQuestion() {
  const [spark, setSparkState] = useState<StandingQuestionSpark | null>(() => cachedTodaySpark)
  const setSpark = (next: StandingQuestionSpark | null) => {
    cachedTodaySpark = next
    setSparkState(next)
  }
  const [answering, setAnswering] = useState(false)
  const [voiceReplyAutoStart, setVoiceReplyAutoStart] = useState(false)
  const [fullScreen, setFullScreen] = useState(false)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const handledTakeParamRef = useRef<string | null>(null)

  const closeFullScreen = () => {
    setFullScreen(false)
    if (typeof window === 'undefined') return
    const url = new URL(window.location.href)
    if (url.searchParams.has('take')) {
      url.searchParams.delete('take')
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
    }
  }

  useEffect(() => {
    if (!spark?.id || typeof window === 'undefined') return
    const takeParam = new URLSearchParams(window.location.search).get('take')
    if (!takeParam || handledTakeParamRef.current === takeParam) return
    handledTakeParamRef.current = takeParam
    setFullScreen(true)
    cardRef.current?.scrollIntoView?.({ behavior: 'auto', block: 'center' })
  }, [spark?.id])

  const [carryingId, setCarryingId] = useState<string | null>(() => getCarrying())
  const [text, setText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [rerolling, setRerolling] = useState(false)
  const [furthering, setFurthering] = useState(false)
  const [lastAnswer, setLastAnswer] = useState('')
  const [stance, setStance] = useState<Stance | null>(null)
  const [receipt, setReceipt] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [followUp, setFollowUp] = useState<string | null>(null)
  const [followUpText, setFollowUpText] = useState('')
  const [asking, setAsking] = useState(false)
  const [followUpReason, setFollowUpReason] = useState<'correction' | 'next_step' | null>(null)
  const [loaded, setLoaded] = useState(() => cachedTodayLoaded)
  const [baking, setBaking] = useState(() => {
    try {
      return typeof sessionStorage !== 'undefined' && sessionStorage.getItem('theseus_onboarding_baking') === '1'
    } catch {
      return false
    }
  })
  const [foldOpen, setFoldOpen] = useState(false)
  const [tryOpen, setTryOpen] = useState(false)
  const [creatingIdea, setCreatingIdea] = useState(false)
  const [newIdeaTitle, setNewIdeaTitle] = useState('')
  const [folding, setFolding] = useState(false)
  const [foldedInto, setFoldedInto] = useState<string | null>(null)
  const [foldError, setFoldError] = useState<string | null>(null)
  const allProjects = useProjectStore(st => st.allProjects) ?? []
  const keptProject = allProjects.find(p => p.id === spark?.project_id)
  const focusProject = useFocusProject()
  // The take is tried on the project it's filed under, else the one on Today.
  const tryOn = keptProject ?? focusProject ?? null

  const [shown, setShown] = useState(() => cachedTodayLoaded)
  useEffect(() => {
    const titles = (spark?.sources ?? [])
      .map(s => (typeof s?.title === 'string' ? s.title.trim() : ''))
      .filter(Boolean)
    useHomeAnswerStore.getState().setActiveSparkSourceTitles(titles)
    return () => {
      useHomeAnswerStore.getState().setActiveSparkSourceTitles([])
    }
  }, [spark])
  useEffect(() => {
    if (!loaded && !baking) return
    if (shown) return
    const t = setTimeout(() => setShown(true), 30)
    return () => clearTimeout(t)
  }, [loaded, baking, shown])
  const reveal = (node: ReactNode) => (
    <div className="reveal" data-open={shown}>
      <div>{node}</div>
    </div>
  )

  useEffect(() => {
    let cancelled = false
    const clearBakingFlag = () => {
      setBaking(false)
      try {
        sessionStorage.removeItem('theseus_onboarding_baking')
      } catch {
        // Ignore storage errors
      }
    }
    const load = async (force = false) => {
      // Skip network if we already fetched within 60s and aren't forcing a refresh.
      if (!force && cachedTodayLoaded && Date.now() - cachedTodayAt < 60_000) return
      try {
        const data = await api.get('utilities?resource=today', { fresh: true }) as { spark: StandingQuestionSpark | null }
        if (cancelled) return
        cachedTodayLoaded = true
        cachedTodayAt = Date.now()
        if (data.spark && isStandingQuestion(data.spark)) {
          setSpark(data.spark)
          clearBakingFlag()
          // Quietly pre-warm the spark bank once per session so "something else" is instant.
          try {
            if (!sessionStorage.getItem('theseus_bank_prewarmed')) {
              sessionStorage.setItem('theseus_bank_prewarmed', '1')
              void api.post('utilities?resource=topup-bank', {}, { timeout: 60_000, invalidateCache: false }).catch(() => undefined)
            }
          } catch {
            // Ignore storage errors
          }
        } else {
          setSpark(null)
        }
        setLoaded(true)
      } catch {
        if (!cancelled) setLoaded(true)
      }
    }
    const onSparkBaked = () => {
      clearBakingFlag()
      void load()
    }
    void load()
    window.addEventListener('sparkBaked', onSparkBaked)
    return () => { cancelled = true; window.removeEventListener('sparkBaked', onSparkBaked) }
  }, [])

  /** Save their turns and close the card. */
  const save = async (turns: string[]) => {
    if (!spark) return
    setSubmitting(true)
    try {
      const data = await api.post('utilities?resource=respond', {
        spark_id: spark.id, response_text: turns[0], turns,
        is_correction: followUpReason === 'correction' || (stance === 'no' && turns.length > 0),
        stance,
      }) as { project_title?: string; processed?: boolean }
      haptic.success()
      if (carryingId === spark.id) {
        setCarrying(null)
        setCarryingId(null)
      }
      setLastAnswer(turns.join(' ').trim())
      setReceipt(
        turns.length === 0
          ? stance === 'no' ? 'Noted. Wrong is useful too.' : 'Noted.'
          : data.project_title
          ? `Saved. It'll be there next time you sit down to ${data.project_title}.`
          : 'Saved.'
      )
    } catch {
      haptic.error()
      setNote("That didn't send. Your answer is still here — try again.")
      setSubmitting(false)
    }
  }

  const respond = async () => {
    if (!spark) return
    if (!text.trim()) {
      if (stance) await save([])
      return
    }
    if (stance === 'no') {
      await save([text])
      return
    }
    setAsking(true)
    setFollowUpReason(null)
    try {
      const data = await api.post('utilities?resource=spark-followup', {
        spark_id: spark.id, answer: text,
      }) as { question?: string | null; reason?: 'correction' | 'next_step' | null }
      if (data.question) {
        haptic.light()
        setFollowUp(data.question)
        setFollowUpReason(data.reason ?? null)
        setAsking(false)
        return
      }
    } catch {
      // Nothing to ask, or could not ask. Save what they said.
    }
    setAsking(false)
    await save([text])
  }

  /** Clear everything about the take on the card before the next one. */
  const resetFor = (next: StandingQuestionSpark) => {
    setSpark(next)
    setFullScreen(false)
    setAnswering(false)
    setVoiceReplyAutoStart(false)
    setText('')
    setStance(null)
    setFollowUp(null)
    setFollowUpText('')
    setFollowUpReason(null)
    setReceipt(null)
    setSubmitting(false)
    setFoldOpen(false)
    setCreatingIdea(false)
    setNewIdeaTitle('')
    setFolding(false)
    setFoldedInto(null)
    setFoldError(null)
  }

  const further = async (answer?: string) => {
    if (!spark) return
    setFurthering(true)
    setNote(null)
    try {
      const data = await api.post('utilities?resource=spark-further', { spark_id: spark.id, answer }, { timeout: 90_000 }) as {
        spark?: StandingQuestionSpark | null
      }
      if (data.spark) {
        haptic.light()
        resetFor(data.spark)
        setLastAnswer('')
      } else {
        setNote("Couldn't find a next step that checked out. Try again.")
      }
    } catch (err) {
      const status = (err as { status?: number } | null)?.status
      setNote(status === 408 ? 'That took too long. Try again.' : "Couldn't reach the server.")
    } finally {
      setFurthering(false)
    }
  }

  const reroll = async (retry = false) => {
    setRerolling(true)
    setNote(null)
    try {
      const data = await api.post('utilities?resource=reroll-spark', { creative: retry }, { timeout: 120_000 }) as {
        rerolled?: boolean
        slow?: boolean
        spark?: StandingQuestionSpark
      }
      if (data.rerolled && data.spark) {
        haptic.light()
        void api.post('utilities?resource=topup-bank', {}, { timeout: 120_000 }).catch(() => undefined)
        resetFor(data.spark)
      } else if (!retry) {
        await reroll(true)
      } else {
        setNote("Couldn't find another angle just now. Try again in a moment.")
      }
    } catch (err) {
      const status = (err as { status?: number } | null)?.status
      setNote(
        status && status >= 500
          ? 'Something broke writing that one.'
          : status === 408
            ? 'That took too long. Try again.'
            : "Couldn't reach the server."
      )
    } finally {
      setRerolling(false)
    }
  }

  if (!spark) {
    if (baking) {
      return reveal(
        <div className="riso-ticket on-pastel rounded-[16px] p-4 sm:p-5 border-[1.5px] border-[#11152a]" style={ticketSurfaceStyle}>
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#343a63] mb-2">
            something to think about
          </p>
          <p
            className="text-[17px] leading-[1.5] text-[#11152a]"
            style={{ fontFamily: 'var(--brand-font-reading)', fontWeight: 500 }}
          >
            Brewing your first question…
          </p>
          <p className="text-[13px] mt-1.5 text-[#343a63]">
            Putting what you said next to what you love. It’ll land here in a moment.
          </p>
        </div>
      )
    }
    if (!loaded) return reveal(null)
    return reveal(
      <div className="riso-ticket on-pastel rounded-[16px] p-4 sm:p-5 border-[1.5px] border-[#11152a]" style={ticketSurfaceStyle}>
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#343a63] mb-2">
          something to think about
        </p>
        <button
          className="min-h-[42px] px-4 py-2 rounded-xl text-[14px] font-bold bg-[#11152a] text-[#f6e3a0] border-[1.5px] border-[#11152a] shadow-[2px_2px_0_rgba(17,21,42,0.3)] transition-transform active:translate-x-[1px] active:translate-y-[1px] inline-flex items-center gap-2 disabled:opacity-75"
          disabled={rerolling}
          onClick={() => reroll()}
        >
          {rerolling && (
            <span className="inline-flex items-center gap-1" aria-hidden="true">
              <span className="w-1.5 h-1.5 rounded-full bg-[#f6e3a0] animate-bounce motion-reduce:animate-none" style={{ animationDelay: '0ms' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-[#f6e3a0] animate-bounce motion-reduce:animate-none" style={{ animationDelay: '140ms' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-[#f6e3a0] animate-bounce motion-reduce:animate-none" style={{ animationDelay: '280ms' }} />
            </span>
          )}
          <span>{rerolling ? 'finding one…' : 'give me something to think about'}</span>
        </button>
        {rerolling && (
          <p className="text-[12px] font-medium mt-2 text-[#1d2243] animate-pulse motion-reduce:animate-none" role="status">
            Pulling a fresh angle from your notes…
          </p>
        )}
        {note && (
          <p className="text-[13px] mt-2 text-[#1d2243]">
            {note}
          </p>
        )}
      </div>
    )
  }

  const stageRank = (p: Project): number => {
    const stage = projectStage(p)
    if (stage === 'active') return 0
    if (stage === 'build') return 1
    if (stage === 'idea') return 2
    return 3
  }

  const foldTargets = allProjects
    .filter(p => p.status !== 'completed' && p.status !== 'graveyard' && p.status !== 'archived' && p.status !== 'abandoned')
    .sort((a, b) => stageRank(a) - stageRank(b))
    .slice(0, 6)

  const buildThreadBody = () => {
    const parts: string[] = []
    if (spark.earlier?.length) {
      parts.push(...spark.earlier.map(line => line.trim()).filter(Boolean))
    }
    if (spark.text?.trim()) {
      parts.push(spark.text.trim())
    }
    const reply = (lastAnswer || text).trim()
    if (reply) {
      parts.push(`Reply: ${reply}`)
    }
    return parts.join('\n\n')
  }

  const foldIntoProject = async (target: Project) => {
    if (folding) return
    setFolding(true)
    setFoldError(null)
    try {
      const body = buildThreadBody()
      await useMemoryStore.getState().createMemory({
        body,
        source_reference: { type: 'project', id: target.id },
      })
      haptic.success()
      setFoldedInto(target.title)
      setFoldOpen(false)
      setCreatingIdea(false)
    } catch {
      haptic.error()
      setFoldError("Couldn't fold that in. Try again.")
    } finally {
      setFolding(false)
    }
  }

  const foldIntoNewIdea = async () => {
    const title = newIdeaTitle.trim()
    if (!title || folding) return
    setFolding(true)
    setFoldError(null)
    try {
      const body = buildThreadBody()
      const created = await useProjectStore.getState().createProject(newIdeaInput(title, body))
      haptic.success()
      setFoldedInto(created?.title || title)
      setNewIdeaTitle('')
      setCreatingIdea(false)
      setFoldOpen(false)
    } catch {
      haptic.error()
      setFoldError("Couldn't create that idea. Try again.")
    } finally {
      setFolding(false)
    }
  }

  const foldPicker = foldOpen ? (
    <div className="mt-2.5 p-3 rounded-xl bg-white/60 border-[1.5px] border-[#11152a]/25 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[#343a63]">
          Add to an idea or project
        </p>
        <button
          type="button"
          className="text-[11px] font-medium text-[#343a63] hover:text-[#11152a]"
          onClick={() => { setFoldOpen(false); setCreatingIdea(false); setFoldError(null) }}
        >
          Close
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {foldTargets.map(target => (
          <button
            key={target.id}
            type="button"
            disabled={folding}
            onClick={() => { haptic.light(); void foldIntoProject(target) }}
            className="min-h-[40px] px-3 py-1 rounded-full text-[12px] font-semibold bg-white/85 text-[#11152a] border border-[#11152a]/30 hover:border-[#11152a] transition-colors disabled:opacity-45"
          >
            {target.title}
          </button>
        ))}
        <button
          type="button"
          disabled={folding}
          onClick={() => { haptic.light(); setCreatingIdea(v => !v); setFoldError(null) }}
          className="min-h-[40px] px-3 py-1 rounded-full text-[12px] font-semibold bg-[#11152a] text-[#f6e3a0] border border-[#11152a] hover:opacity-90 transition-opacity disabled:opacity-45"
        >
          + New idea
        </button>
      </div>
      {creatingIdea && (
        <form
          className="flex items-center gap-2 pt-1"
          onSubmit={(e) => { e.preventDefault(); void foldIntoNewIdea() }}
        >
          <input
            type="text"
            value={newIdeaTitle}
            onChange={e => setNewIdeaTitle(e.target.value)}
            placeholder="Name this idea…"
            disabled={folding}
            autoFocus
            className="field flex-1 min-w-0 px-3 py-1.5 text-[13px] rounded-lg bg-white text-[#11152a] border border-[#11152a]/30"
          />
          <button
            type="submit"
            disabled={folding || !newIdeaTitle.trim()}
            className="min-h-[40px] px-3 py-1 rounded-lg text-[12px] font-bold bg-[#11152a] text-[#f6e3a0] disabled:opacity-45 shrink-0"
          >
            {folding ? 'Saving…' : 'Create'}
          </button>
        </form>
      )}
      {foldError && (
        <p className="text-[12px] text-[#1d2243]">{foldError}</p>
      )}
    </div>
  ) : null

  const foldReceipt = foldedInto ? (
    <p className="text-[12px] font-semibold text-[#1d2243] mt-2" role="status">
      Folded into {foldedInto}
    </p>
  ) : null

  if (receipt) {
    return reveal(
      <div className="riso-ticket on-pastel rounded-[16px] p-4 sm:p-5 border-[1.5px] border-[#11152a]" style={ticketSurfaceStyle}>
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#343a63] mb-1.5">something to think about</p>
        <p className="text-[14px] font-medium text-[#11152a]">{receipt}</p>
        <div className="mt-3 space-y-2.5">
          <TryItRow
            takeId={spark.id}
            take={[...(spark.earlier ?? []).slice(-1), spark.text, lastAnswer].filter(Boolean).join(' ')}
            projectId={tryOn?.id ?? null}
            projectTitle={tryOn?.title ?? null}
            disabled={furthering}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="whitespace-nowrap min-h-[42px] px-4 py-2 rounded-xl text-[13px] font-bold bg-[#11152a] text-[#f6e3a0] border-[1.5px] border-[#11152a] shadow-[2px_2px_0_rgba(17,21,42,0.3)] inline-flex items-center gap-2 disabled:opacity-75"
              disabled={furthering}
              onClick={() => { void further(lastAnswer || undefined) }}
            >
              {furthering && (
                <span className="inline-flex items-center gap-1" aria-hidden="true">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#f6e3a0] animate-bounce motion-reduce:animate-none" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#f6e3a0] animate-bounce motion-reduce:animate-none" style={{ animationDelay: '140ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#f6e3a0] animate-bounce motion-reduce:animate-none" style={{ animationDelay: '280ms' }} />
                </span>
              )}
              <span>{furthering ? 'following the thread…' : lastAnswer ? 'more on what you said' : 'dig into this'}</span>
            </button>
            <button
              type="button"
              aria-expanded={foldOpen}
              className={quietLink}
              disabled={furthering || folding}
              onClick={() => { haptic.light(); setFoldOpen(o => !o); setFoldError(null) }}
            >
              Add to an idea
            </button>
          </div>
          {furthering && (
            <div className="mt-2.5 flex items-center gap-2 text-[12px] font-medium text-[#1d2243] animate-pulse motion-reduce:animate-none" role="status">
              <span>Pulling a real fact & checking sources…</span>
            </div>
          )}
          {foldPicker}
          {foldReceipt}
        </div>
        {note && <p className="text-[13px] mt-2 text-[#1d2243]">{note}</p>}
      </div>
    )
  }

  const projectTitle = spark.projects?.title ?? spark.project_title ?? keptProject?.title ?? null
  const linkedProjectTitle = spark.project_id ? projectTitle : null
  const origin = (spark.sources ?? []).filter(x => x.kind !== 'link')
  const link = (spark.sources ?? []).find(x => x.kind === 'link' && x.url)
  const freshNote = freshNoteLabel(spark.sources)
  const fromLine = carryFromLine(origin, projectTitle, spark.text)
  const steps = (spark.earlier?.length ?? 0) + 1
  const carrying = carryingId === spark.id
  const carriedFromEarlier = carrying && isCarriedFromEarlier(spark.id)
  const fromYesterday = !carrying && isShownBeforeToday(spark.shown_at)


  return reveal(
    <div ref={cardRef} className="riso-ticket on-pastel p-4 sm:p-5" style={ticketSurfaceStyle}>
      {/* 1-line monospace header + truncated project label */}
      <div className="mb-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] leading-snug truncate text-[#343a63]">
              {steps > 1 ? `Thread · step ${steps}` : 'To think about'}
            </p>
            {fromYesterday && (
              <span className="shrink-0 font-mono text-[11px] text-[#343a63]">
                · yesterday
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-pressed={carrying}
              aria-label={carrying ? 'Stop carrying this thought' : 'Carry this thought on a walk'}
              title={carrying ? 'Carrying for your walk' : 'Carry for your walk'}
              onClick={() => {
                haptic.light()
                const next = carrying ? null : spark.id
                setCarrying(next)
                setCarryingId(next)
              }}
              className={`inline-flex items-center gap-1 min-h-[32px] px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold uppercase tracking-[0.06em] transition-colors ${
                carrying
                  ? 'bg-[#11152a] text-[#f6e3a0] border border-[#11152a]'
                  : 'bg-white/45 text-[#343a63] border border-[#11152a]/20 hover:text-[#11152a] hover:border-[#11152a]/50'
              }`}
            >
              <Bookmark className="w-3 h-3" fill={carrying ? 'currentColor' : 'none'} aria-hidden="true" />
              <span>{carrying ? 'Kept' : 'Keep'}</span>
            </button>
            <button
              type="button"
              className="whitespace-nowrap min-h-[32px] px-1.5 py-1 text-[12px] font-semibold text-[#343a63] hover:text-[#11152a] transition-colors shrink-0 disabled:opacity-75"
              disabled={rerolling || furthering}
              onClick={() => { haptic.light(); void reroll() }}
            >
              {rerolling ? 'Finding another…' : 'Something else'}
            </button>
          </div>
        </div>
        {projectTitle && (
          <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
            {spark.project_id && linkedProjectTitle ? (
              <ProjectChipLink
                to={`/projects/${spark.project_id}`}
                className="inline-flex items-center gap-1 max-w-full min-h-[32px] text-[13px] font-semibold text-[#1d2243] underline underline-offset-2 decoration-[#11152a]/30 hover:decoration-[#11152a]"
              >
                <span className="truncate">{linkedProjectTitle}</span>
                <span aria-hidden="true">↗</span>
              </ProjectChipLink>
            ) : (
              <p className="text-[13px] font-semibold truncate text-[#1d2243]">{projectTitle}</p>
            )}
          </div>
        )}
      </div>

      {/* The thread so far: numbered steps on one rail, this one last */}
      {steps > 1 ? (
        <ThreadTrail earlier={spark.earlier!}>
          <p
            key={spark.id}
            className="mull-text text-[17px] leading-[1.5] cursor-pointer text-[#11152a]"
            style={{ fontFamily: 'var(--brand-font-reading)', fontWeight: 500 }}
            role="button"
            tabIndex={0}
            aria-label="Read it full screen"
            onClick={() => setFullScreen(true)}
            onKeyDown={(e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFullScreen(true) } }}
          >
            {splitSentences(spark.text).map((line, i) => (
              <span key={i} className="mull-line" style={{ animationDelay: `${0.05 + i * 0.12}s` }}>
                {line}{' '}
              </span>
            ))}
          </p>
        </ThreadTrail>
      ) : (
        <p
          key={spark.id}
          className="mull-text text-[17px] leading-[1.5] mt-1 cursor-pointer text-[#11152a]"
          style={{ fontFamily: 'var(--brand-font-reading)', fontWeight: 500 }}
          role="button"
          tabIndex={0}
          aria-label="Read it full screen"
          onClick={() => setFullScreen(true)}
          onKeyDown={(e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFullScreen(true) } }}
        >
          {splitSentences(spark.text).map((line, i) => (
            <span key={i} className="mull-line" style={{ animationDelay: `${0.05 + i * 0.12}s` }}>
              {line}{' '}
            </span>
          ))}
        </p>
      )}

      {/* Why this one: what it was built from (carryFrom.ts) */}
      {fromLine && (
        <p className={`mt-2 text-[13px] leading-snug text-[#343a63] ${steps > 1 ? 'pl-[32px]' : ''}`}>{fromLine}</p>
      )}
      {freshNote && (
        <p className="text-[13px] mt-1.5 text-[#1d2243]">{freshNote}</p>
      )}

      {link && (
        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block text-[13px] font-medium underline underline-offset-2 mt-1.5 text-[#11152a] hover:opacity-80"
        >
          read: {link.title} ↗
        </a>
      )}

      {/* Perforated Risograph ticket tear-line with semicircular side notches */}
      <div className="riso-ticket-tear" aria-hidden="true" />

      {/* One lit action (Dig into this); the rest are quiet links. While a
          "try it" offer is open, its Do it is the lit one and Dig into this
          steps back to a link. */}
      {!answering && (
        <div className="mt-3 space-y-3">
          <TryItRow
            takeId={spark.id}
            take={[...(spark.earlier ?? []).slice(-1), spark.text].join(' ')}
            projectId={tryOn?.id ?? null}
            projectTitle={tryOn?.title ?? null}
            disabled={furthering || rerolling}
            onOpenChange={setTryOpen}
          />
          {carriedFromEarlier ? (
            <div className="space-y-2">
              <p className="text-[13px] font-medium text-[#1d2243]">
                You kept this earlier. Did anything show up?
              </p>
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
                <button
                  className={tryOpen ? quietLink : 'whitespace-nowrap min-h-[42px] px-4 py-2 rounded-xl text-[13px] font-bold bg-[#11152a] text-[#f6e3a0] border-[1.5px] border-[#11152a] shadow-[2px_2px_0_rgba(17,21,42,0.3)] transition-transform active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-75'}
                  disabled={furthering || rerolling}
                  onClick={() => { setStance(null); setVoiceReplyAutoStart(false); setAnswering(true) }}
                >
                  Reply
                </button>
                <button
                  type="button"
                  aria-label="Reply by voice"
                  disabled={furthering || rerolling}
                  onClick={() => { haptic.light(); setStance(null); setVoiceReplyAutoStart(true); setAnswering(true) }}
                  className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] w-10 h-10 rounded-full bg-white/75 text-[#11152a] border-[1.5px] border-[#11152a] shadow-[2px_2px_0_rgba(17,21,42,0.22)] transition-transform active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-45"
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={quietLink}
                  disabled={furthering || rerolling}
                  onClick={() => { void further() }}
                >
                  {furthering ? 'Following the thread…' : 'Dig into this'}
                </button>
                <MakeEpisodeLink
                  request={{ mode: 'custom', prompt: [...(spark.earlier ?? []), spark.text].join('\n'), project_ids: spark.project_id ? [spark.project_id] : [] }}
                  label="Walk episode"
                  className={quietLink}
                />
                <button
                  type="button"
                  className={quietLink}
                  disabled={furthering || rerolling}
                  onClick={() => {
                    haptic.light()
                    setCarrying(null)
                    setCarryingId(null)
                    void reroll()
                  }}
                >
                  Let it go
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className={
                    tryOpen
                      ? quietLink
                      : 'whitespace-nowrap min-h-[42px] px-4 py-2 rounded-xl text-[13px] font-bold bg-[#11152a] text-[#f6e3a0] border-[1.5px] border-[#11152a] shadow-[2px_2px_0_rgba(17,21,42,0.3)] transition-transform active:translate-x-[1px] active:translate-y-[1px] active:shadow-none inline-flex items-center gap-2 disabled:opacity-75'
                  }
                  disabled={furthering || rerolling}
                  onClick={() => { void further() }}
                >
                  {furthering && !tryOpen && (
                    <span className="inline-flex items-center gap-1" aria-hidden="true">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#f6e3a0] animate-bounce motion-reduce:animate-none" style={{ animationDelay: '0ms' }} />
                      <span className="w-1.5 h-1.5 rounded-full bg-[#f6e3a0] animate-bounce motion-reduce:animate-none" style={{ animationDelay: '140ms' }} />
                      <span className="w-1.5 h-1.5 rounded-full bg-[#f6e3a0] animate-bounce motion-reduce:animate-none" style={{ animationDelay: '280ms' }} />
                    </span>
                  )}
                  <span>{furthering ? 'Following the thread…' : 'Dig into this'}</span>
                </button>

                <button
                  type="button"
                  disabled={furthering || rerolling}
                  onClick={() => { setStance(null); setVoiceReplyAutoStart(false); setAnswering(true) }}
                  className="whitespace-nowrap min-h-[40px] px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-white/65 text-[#11152a] border-[1.5px] border-[#11152a] transition-colors hover:bg-white/85 disabled:opacity-45"
                >
                  Reply
                </button>
                <button
                  type="button"
                  aria-label="Reply by voice"
                  disabled={furthering || rerolling}
                  onClick={() => { haptic.light(); setStance(null); setVoiceReplyAutoStart(true); setAnswering(true) }}
                  className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] w-10 h-10 rounded-full bg-white/75 text-[#11152a] border-[1.5px] border-[#11152a] shadow-[2px_2px_0_rgba(17,21,42,0.22)] transition-transform active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-45"
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Link
                  to={spark.project_id ? `/think?project=${encodeURIComponent(spark.project_id)}` : '/think'}
                  state={{
                    seedText: [...(spark.earlier ?? []), spark.text].join(' '),
                    projectId: spark.project_id ?? undefined,
                    projectTitle: projectTitle ?? undefined,
                  }}
                  onClick={() => haptic.light()}
                  className={quietLink}
                >
                  Talk it out
                </Link>
                <MakeEpisodeLink
                  request={{ mode: 'custom', prompt: [...(spark.earlier ?? []), spark.text].join('\n'), project_ids: spark.project_id ? [spark.project_id] : [] }}
                  label="Walk episode"
                  className={quietLink}
                />
                {steps > 1 && (
                  <button
                    type="button"
                    aria-expanded={foldOpen}
                    disabled={furthering || rerolling || folding}
                    className={quietLink}
                    onClick={() => { haptic.light(); setFoldOpen(o => !o); setFoldError(null) }}
                  >
                    Add to an idea
                  </button>
                )}
              </div>
            </div>
          )}

          {(furthering || rerolling) && (
            <div className="space-y-1.5" role="status">
              <p className="text-[12px] font-medium text-[#1d2243] animate-pulse motion-reduce:animate-none">
                {furthering ? 'Pulling a real fact & checking sources…' : 'Pulling a fresh angle from your notes…'}
              </p>
              <div className="h-1 w-full rounded-full overflow-hidden bg-[#11152a]/12" aria-hidden="true">
                <div className="h-full w-1/3 rounded-full bg-[#11152a]/45 animate-[pulse_1.2s_ease-in-out_infinite] motion-reduce:animate-none" />
              </div>
            </div>
          )}

          {foldPicker}
          {foldReceipt}
        </div>
      )}

      {fullScreen && (
        <CarryFullScreen
          text={spark.text}
          form={spark.form}
          label={`something to think about · ${FORM_LABELS[spark.form ?? ''] ?? 'to mull'}`}
          projectTitle={projectTitle}
          stake={spark.stake}
          from={origin.map(x => x.title).filter(Boolean).join(' + ')}
          onClose={closeFullScreen}
          onCarry={() => { setCarrying(spark.id); setCarryingId(spark.id); closeFullScreen() }}
          onSaySomething={() => { closeFullScreen(); setStance(null); setAnswering(true) }}
        />
      )}

      {note && (
        <p className="text-[12px] mt-2 text-[#1d2243]">
          {note}
        </p>
      )}

      {followUp && (
        <div className="mt-3 pt-3 border-t border-[#11152a]/15">
          <p className="text-[13px] leading-[1.45] mb-2 text-[#1d2243]" style={{ textWrap: 'pretty' }}>
            {followUp}
          </p>
          <VoiceInput onTranscript={t => setFollowUpText(c => (c ? `${c} ${t}` : t))} maxDuration={120} />
          <textarea
            value={followUpText}
            onChange={e => setFollowUpText(e.target.value)}
            placeholder="Or type it..."
            rows={2}
            className="field w-full mt-2 px-3 py-2 text-sm resize-none"
          />
          <div className="flex items-center gap-3 mt-2">
            <button
              className="px-4 py-2 min-h-[42px] rounded-xl text-[13px] font-bold bg-[#11152a] text-[#f6e3a0] border-[1.5px] border-[#11152a] disabled:opacity-50"
              disabled={submitting}
              onClick={() => save(followUpText.trim() ? [text, followUpText] : [text])}
            >
              {submitting ? 'Saving…' : 'Done'}
            </button>
            <button
              className="min-h-[42px] px-3 py-2 text-[13px] font-medium text-[#343a63] hover:text-[#11152a] disabled:opacity-30"
              disabled={submitting}
              onClick={() => save([text])}
            >
              skip
            </button>
          </div>
        </div>
      )}

      {answering && !followUp && (
        <div className="mt-3 pt-3 border-t border-[#11152a]/15">
          {spark.stake && (
            <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
              {STANCES.map(st => {
                const selected = stance === st.id
                return (
                  <button
                    key={st.id}
                    type="button"
                    aria-pressed={selected}
                    disabled={submitting || asking}
                    className={
                      selected
                        ? 'min-h-[36px] px-3 py-1 rounded-full text-[12px] font-semibold bg-[#11152a] text-[#f6e3a0] border border-[#11152a] transition-colors disabled:opacity-45'
                        : 'min-h-[36px] px-3 py-1 rounded-full text-[12px] font-medium bg-white/45 text-[#1d2243] border border-[#11152a]/25 hover:border-[#11152a]/60 transition-colors disabled:opacity-45'
                    }
                    onClick={() => { haptic.light(); setStance(prev => (prev === st.id ? null : st.id)) }}
                  >
                    {st.label}
                  </button>
                )
              })}
            </div>
          )}
          {stance && (
            <p className="text-[13px] mb-1.5 text-[#1d2243]">
              You said <span className="font-bold text-[#11152a]">
                {STANCES.find(st => st.id === stance)?.label}
              </span>. Say why, or just save it.
            </p>
          )}
          <VoiceInput
            autoStart={voiceReplyAutoStart}
            onTranscript={t => setText(c => (c ? `${c} ${t}` : t))}
            maxDuration={120}
          />
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={STANCES.find(st => st.id === stance)?.hint ?? 'Or type it...'}
            rows={2}
            className="field w-full mt-2 px-3 py-2 text-sm resize-none"
          />
          <div className="flex items-center gap-3 mt-2">
            {(text || stance) && (
              <button
                className="px-4 py-2 min-h-[42px] rounded-xl text-[13px] font-bold bg-[#11152a] text-[#f6e3a0] border-[1.5px] border-[#11152a] disabled:opacity-50"
                disabled={submitting || asking}
                onClick={respond}
              >
                {asking ? 'One sec…' : submitting ? 'Saving…' : 'Done'}
              </button>
            )}
            <button
              className="min-h-[42px] px-3 py-2 text-[13px] font-medium text-[#343a63] hover:text-[#11152a]"
              onClick={() => { setAnswering(false); setVoiceReplyAutoStart(false); setText(''); setStance(null) }}
            >
              leave it
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
