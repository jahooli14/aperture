/**
 * Pull the Thread on any Idea or Project.
 *
 * Lives on a project/idea page so you can pull a live, web-verified thread
 * directly from that idea (cross-pollinated with the rest of your corpus),
 * keep any strong line as a note on the idea, or make it a podcast episode.
 */

import { useEffect, useState } from 'react'
import { BookmarkPlus, Check, ChevronDown, ChevronUp, RotateCcw, Shuffle } from 'lucide-react'
import type { Project } from '../../types'
import { api } from '../../lib/apiClient'
import { haptic } from '../../utils/haptics'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { useToast } from '../ui/toast'
import { MakeEpisodeLink } from '../podcast/MakeEpisodeLink'
import type { StandingQuestionSpark } from '../home/StandingQuestion'

const cardStyle = {
  background: 'var(--butter, #f7dc79)',
  color: '#11152a',
  border: '1.5px solid #11152a',
  boxShadow: '3px 3px 0 #11152a',
} as const

export function PullThreadCard({ project }: { project: Project }) {
  const { addToast } = useToast()
  const [spark, setSpark] = useState<StandingQuestionSpark | null>(null)
  const [earlierOpen, setEarlierOpen] = useState(false)
  const [busyAction, setBusyAction] = useState<'pull' | 'borrow' | null>(null)
  const [keeping, setKeeping] = useState(false)
  const [keptSparkId, setKeptSparkId] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  const busy = busyAction !== null
  const pulling = busyAction === 'pull'
  const borrowing = busyAction === 'borrow'

  useEffect(() => {
    let cancelled = false
    setSpark(null)
    setEarlierOpen(false)
    setKeptSparkId(null)
    setNote(null)

    api
      .get(`utilities?resource=spark-further&project_id=${encodeURIComponent(project.id)}`)
      .then((data: { spark?: StandingQuestionSpark | null } | null) => {
        if (cancelled) return
        if (data?.spark) setSpark(data.spark)
      })
      .catch(() => {
        // Fail silently if none or offline.
      })

    return () => {
      cancelled = true
    }
  }, [project.id])

  const startFresh = async () => {
    setBusyAction('pull')
    setNote(null)
    try {
      const data = (await api.post(
        'utilities?resource=spark-further',
        { project_id: project.id },
        { timeout: 90_000 },
      )) as { spark?: StandingQuestionSpark | null }
      if (data?.spark) {
        haptic.light()
        setSpark(data.spark)
        setEarlierOpen(false)
        setKeptSparkId(null)
      } else {
        setNote("Couldn't find a thread that checked out. Try again.")
      }
    } catch (err) {
      const status = (err as { status?: number } | null)?.status
      setNote(status === 408 ? 'That took too long. Try again.' : "Couldn't reach the server.")
    } finally {
      setBusyAction(null)
    }
  }

  const borrowFromWorld = async () => {
    setBusyAction('borrow')
    setNote(null)
    try {
      const data = (await api.post(
        'utilities?resource=spark-further',
        { project_id: project.id, mode: 'borrow' },
        { timeout: 90_000 },
      )) as { spark?: StandingQuestionSpark | null }
      if (data?.spark) {
        haptic.light()
        setSpark(data.spark)
        setEarlierOpen(false)
        setKeptSparkId(null)
      } else {
        setNote("Couldn't find a bridge from another world right now. Try again.")
      }
    } catch (err) {
      const status = (err as { status?: number } | null)?.status
      setNote(status === 408 ? 'That took too long. Try again.' : "Couldn't reach the server.")
    } finally {
      setBusyAction(null)
    }
  }

  const goFurther = async () => {
    if (!spark) return
    setBusyAction('pull')
    setNote(null)
    try {
      const data = (await api.post(
        'utilities?resource=spark-further',
        { spark_id: spark.id },
        { timeout: 90_000 },
      )) as { spark?: StandingQuestionSpark | null }
      if (data?.spark) {
        haptic.light()
        setSpark(data.spark)
        setEarlierOpen(false)
        setKeptSparkId(null)
      } else {
        setNote("Couldn't find a next step that checked out. Try again.")
      }
    } catch (err) {
      const status = (err as { status?: number } | null)?.status
      setNote(status === 408 ? 'That took too long. Try again.' : "Couldn't reach the server.")
    } finally {
      setBusyAction(null)
    }
  }

  const keepOnIdea = async () => {
    if (!spark || keeping || keptSparkId === spark.id) return
    setKeeping(true)
    try {
      await useMemoryStore.getState().createMemory({
        body: spark.text,
        source_reference: { type: 'project', id: project.id },
      })
      window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: project.id } }))
      haptic.success()
      setKeptSparkId(spark.id)
      addToast({
        title: `Kept on ${project.title}`,
        variant: 'success',
      })
    } catch {
      haptic.error()
      addToast({
        title: "Couldn't save that note",
        description: 'Try again in a moment.',
        variant: 'destructive',
      })
    } finally {
      setKeeping(false)
    }
  }

  const loadingDots = (
    <span className="inline-flex items-center gap-1" aria-hidden="true">
      <span className="w-1.5 h-1.5 rounded-full bg-[#f6e3a0] animate-bounce" style={{ animationDelay: '0ms' }} />
      <span className="w-1.5 h-1.5 rounded-full bg-[#f6e3a0] animate-bounce" style={{ animationDelay: '140ms' }} />
      <span className="w-1.5 h-1.5 rounded-full bg-[#f6e3a0] animate-bounce" style={{ animationDelay: '280ms' }} />
    </span>
  )

  const inkLoadingDots = (
    <span className="inline-flex items-center gap-1" aria-hidden="true">
      <span className="w-1.5 h-1.5 rounded-full bg-[#11152a] animate-bounce" style={{ animationDelay: '0ms' }} />
      <span className="w-1.5 h-1.5 rounded-full bg-[#11152a] animate-bounce" style={{ animationDelay: '140ms' }} />
      <span className="w-1.5 h-1.5 rounded-full bg-[#11152a] animate-bounce" style={{ animationDelay: '280ms' }} />
    </span>
  )

  if (!spark) {
    return (
      <section className="on-pastel rounded-[16px] p-4 sm:p-5" style={cardStyle}>
        <p className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#343a63] mb-1.5">
          FOLLOW THE THREAD
        </p>
        <p className="text-[14px] leading-snug text-[#11152a] mb-3.5">
          Pull this further — cross it with the rest of your world, or turn it into a 3-minute walk episode.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              haptic.light()
              void startFresh()
            }}
            className="min-h-[42px] px-4 py-2 rounded-xl text-[13px] font-bold bg-[#11152a] text-[#f6e3a0] border-[1.5px] border-[#11152a] shadow-[2px_2px_0_rgba(17,21,42,0.3)] transition-transform active:translate-x-[1px] active:translate-y-[1px] active:shadow-none inline-flex items-center gap-2 disabled:opacity-75"
          >
            {pulling && loadingDots}
            <span>{pulling ? 'Pulling the thread…' : 'Pull the thread'}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              haptic.light()
              void borrowFromWorld()
            }}
            className="min-h-[42px] px-4 py-2 rounded-xl text-[13px] font-bold bg-[var(--lilac,#c7b4f0)] text-[#11152a] border-[1.5px] border-[#11152a] shadow-[2px_2px_0_#11152a] transition-transform active:translate-x-[1px] active:translate-y-[1px] active:shadow-none inline-flex items-center gap-2 disabled:opacity-75"
          >
            {borrowing ? inkLoadingDots : <Shuffle className="h-3.5 w-3.5 shrink-0" />}
            <span>{borrowing ? 'Borrowing…' : 'Borrow from another world'}</span>
          </button>
        </div>
        {busy && (
          <p className="mt-2 text-[12px] font-medium text-[#1d2243] animate-pulse" role="status">
            {borrowing
              ? 'Scanning your other projects, tastes & notes…'
              : 'Pulling a real fact & checking sources…'}
          </p>
        )}
        {note && <p className="text-[13px] mt-2 text-[#1d2243]">{note}</p>}
      </section>
    )
  }

  const earlier = spark.earlier ?? []
  const link = (spark.sources ?? []).find(x => x.kind === 'link' && x.url)
  const borrowed = (spark.sources ?? []).find(x => x.kind === 'borrow' && x.title)
  const isKept = keptSparkId === spark.id

  return (
    <section className="on-pastel rounded-[16px] p-4 sm:p-5" style={cardStyle}>
      <p className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#343a63] mb-2">
        FOLLOW THE THREAD
      </p>

      {earlier.length > 0 && (
        <div className="mb-2">
          <button
            type="button"
            onClick={() => setEarlierOpen(o => !o)}
            className="inline-flex items-center gap-1 font-mono text-[11px] text-[#343a63] hover:text-[#11152a] transition-colors"
            aria-expanded={earlierOpen}
          >
            {earlierOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            <span>
              {earlier.length} earlier {earlier.length === 1 ? 'step' : 'steps'}
            </span>
          </button>
          {earlierOpen && (
            <div className="mt-1.5 pl-2.5 border-l-2 border-[#11152a]/25 space-y-1">
              {earlier.map((line, i) => (
                <p key={i} className="text-[13px] leading-snug text-[#343a63]">
                  {line}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {borrowed && (
        <div className="mb-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-mono text-[11px] font-semibold bg-[var(--lilac,#c7b4f0)] text-[#11152a] border-[1.5px] border-[#11152a] shadow-[1.5px_1.5px_0_#11152a]">
            <Shuffle className="h-3 w-3 shrink-0" />
            <span>Borrowed from {borrowed.title}</span>
          </span>
        </div>
      )}

      <p
        key={spark.id}
        className="font-serif text-[17px] leading-[1.5] text-[#11152a]"
        style={{ fontFamily: 'var(--brand-font-reading)', fontWeight: 500 }}
      >
        {spark.text}
      </p>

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

      <div className="my-3.5 border-t-2 border-dashed border-[#11152a]/25" aria-hidden="true" />

      <MakeEpisodeLink
        request={{ mode: 'custom', prompt: spark.text, project_ids: [project.id] }}
        label="Make this an episode"
      />

      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            haptic.light()
            void goFurther()
          }}
          className="min-h-[40px] px-4 py-2 rounded-xl text-[13px] font-bold bg-[#11152a] text-[#f6e3a0] border-[1.5px] border-[#11152a] shadow-[2px_2px_0_rgba(17,21,42,0.3)] transition-transform active:translate-x-[1px] active:translate-y-[1px] active:shadow-none inline-flex items-center gap-2 disabled:opacity-75"
        >
          {pulling && loadingDots}
          <span>{pulling ? 'Following the thread…' : 'Go further'}</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => {
            haptic.light()
            void borrowFromWorld()
          }}
          className="min-h-[40px] px-3.5 py-2 rounded-xl text-[13px] font-semibold bg-[var(--lilac,#c7b4f0)] text-[#11152a] border-[1.5px] border-[#11152a] shadow-[2px_2px_0_#11152a] transition-transform active:translate-x-[1px] active:translate-y-[1px] active:shadow-none inline-flex items-center gap-1.5 disabled:opacity-75"
        >
          {borrowing ? inkLoadingDots : <Shuffle className="h-3.5 w-3.5 shrink-0" />}
          <span>{borrowing ? 'Borrowing…' : 'Borrow from another world'}</span>
        </button>

        <button
          type="button"
          disabled={keeping || isKept}
          onClick={() => {
            void keepOnIdea()
          }}
          className="min-h-[40px] px-3.5 py-2 rounded-xl text-[13px] font-semibold bg-white/60 text-[#11152a] border-[1.5px] border-[#11152a] hover:bg-white/80 transition-colors inline-flex items-center gap-1.5 disabled:opacity-70"
        >
          {isKept ? <Check className="h-3.5 w-3.5" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
          <span>{keeping ? 'Keeping…' : isKept ? 'Kept' : 'Keep on this idea'}</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => {
            haptic.light()
            void startFresh()
          }}
          className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-[#343a63] hover:text-[#11152a] underline underline-offset-2 disabled:opacity-50"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Start fresh</span>
        </button>
      </div>

      {busy && (
        <p className="mt-2 text-[12px] font-medium text-[#1d2243] animate-pulse" role="status">
          {borrowing
            ? 'Scanning your other projects, tastes & notes…'
            : 'Pulling a real fact & checking sources…'}
        </p>
      )}
      {note && <p className="text-[13px] mt-2 text-[#1d2243]">{note}</p>}
    </section>
  )
}
