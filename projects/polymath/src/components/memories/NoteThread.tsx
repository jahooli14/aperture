/**
 * Pull the thread on a note (api/_lib/note-thread.ts). Saying a thought
 * used to give nothing back until tomorrow's take, maybe. Here it gives one
 * checked, true thing from the world that opens it up, at once, and every
 * "go further" pulls one more.
 */

import { useEffect, useRef, useState } from 'react'
import { Lightbulb, Loader2 } from 'lucide-react'
import { api } from '../../lib/apiClient'
import { seenFind } from '../../lib/noteFinds'
import { MakeEpisodeLink } from '../podcast/MakeEpisodeLink'

export interface ThreadStep {
  id: string
  text: string
  sources?: { kind: string; title?: string; url?: string }[] | null
}

const linkOf = (s: ThreadStep) => (s.sources ?? []).find(x => x.kind === 'link' && x.url) as { title?: string; url: string } | undefined

/** A note this new may still be finding its true thing on the server (autoPullNote): wait for it. */
const FRESH_MS = 60_000

interface NoteThreadProps {
  memoryId: string
  autoStart?: boolean
  createdAt?: string
  onStepsChange?: (steps: ThreadStep[]) => void
  onFoldIntoIdea?: () => void
}

export function NoteThread({ memoryId, autoStart = false, createdAt, onStepsChange, onFoldIntoIdea }: NoteThreadProps) {
  const [steps, setSteps] = useState<ThreadStep[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [miss, setMiss] = useState<string | null>(null)
  const [hidden, setHidden] = useState(false)
  const started = useRef(false)
  const waited = useRef(false)
  const onStepsChangeRef = useRef(onStepsChange)
  onStepsChangeRef.current = onStepsChange

  useEffect(() => {
    if (steps !== null) {
      onStepsChangeRef.current?.(steps)
    }
  }, [steps])

  const pull = async (from?: ThreadStep) => {
    if (busy) return
    setBusy(true); setMiss(null)
    try {
      const body = from ? { spark_id: from.id } : { memory_id: memoryId }
      const r = await api.post('utilities?resource=spark-further', body, { timeout: 60_000 }) as { spark?: ThreadStep | null }
      if (r.spark) setSteps(s => [...(s ?? []), r.spark as ThreadStep])
      else setMiss('Nothing held up to a check that time. Try again.')
    } catch (e) {
      const msg = e instanceof Error ? e.message : ''
      if (/too short|personal|answer to the app/i.test(msg)) setHidden(true)
      else setMiss('That took too long. Try again.')
    } finally { setBusy(false) }
  }

  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const born = createdAt ? Date.parse(createdAt) : NaN
    const fresh = () => Number.isFinite(born) && Date.now() - born < FRESH_MS
    const look = () => {
      api.get(`utilities?resource=spark-further&memory_id=${encodeURIComponent(memoryId)}`, { fresh: true })
        .then((r: unknown) => {
          if (!live) return
          const got = ((r as { steps?: ThreadStep[] })?.steps ?? [])
          // Found on its own behind the save: keep looking for a minute.
          if (!got.length && fresh()) { waited.current = true; setBusy(true); timer = setTimeout(look, 5_000); return }
          setBusy(false)
          setSteps(got)
          if (got.length) seenFind(memoryId)
          // It looked on its own and nothing held up: say so, not a bare button.
          else if (waited.current) setMiss('Nothing true held up to a check for this one. Try once more, or leave it.')
          if (!got.length && autoStart && !started.current) { started.current = true; void pull() }
        })
        .catch(() => { if (live) { setBusy(false); setSteps([]) } })
    }
    look()
    return () => { live = false; if (timer) clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memoryId])

  if (hidden || (steps === null && !busy)) return null
  const shown = steps ?? []
  const last = shown[shown.length - 1]

  return (
    <section
      className="mb-7 rounded-[16px] p-4 sm:p-5"
      style={{
        background: 'var(--raised)',
        border: '1.5px solid var(--edge-bold)',
        boxShadow: 'var(--shadow-offset)',
      }}
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-2 mb-3.5">
        <p
          className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] whitespace-nowrap"
          style={{ color: 'var(--mut)' }}
        >
          What came back
        </p>
        {shown.length > 0 && (
          <span
            className="on-pastel font-mono text-[11px] font-bold px-2.5 py-0.5 rounded-full whitespace-nowrap shrink-0"
            style={{
              background: 'var(--butter)',
              color: '#11152a',
              border: '1px solid #11152a',
            }}
          >
            {shown.length} {shown.length === 1 ? 'find' : 'finds'}
          </span>
        )}
      </div>

      {shown.length > 0 && (
        <ol className="space-y-4 mb-4">
          {shown.map((s, i) => {
            const link = linkOf(s)
            const isLast = i === shown.length - 1
            return (
              <li key={s.id} className="relative flex gap-3">
                <div className="flex flex-col items-center shrink-0">
                  <span
                    className="on-pastel w-6 h-6 rounded-full flex items-center justify-center font-mono text-[11px] font-bold"
                    style={{
                      background: isLast ? '#11152a' : 'var(--butter)',
                      color: isLast ? '#f7f3ea' : '#11152a',
                      border: '1.5px solid #11152a',
                    }}
                  >
                    {i + 1}
                  </span>
                  {!isLast && (
                    <span
                      aria-hidden="true"
                      className="w-[1.5px] flex-1 mt-1"
                      style={{ background: 'var(--edge-bold)' }}
                    />
                  )}
                </div>
                <div className="min-w-0 pb-0.5">
                  <p className="text-[15px] leading-[1.5] font-medium" style={{ color: 'var(--txt)' }}>
                    {s.text}
                  </p>
                  {link && (
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center mt-1 text-[13px] font-semibold underline underline-offset-2 break-words"
                      style={{ color: 'var(--brand-text-secondary)' }}
                    >
                      read: {link.title || 'the source'} ↗
                    </a>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {busy ? (
        <p className="flex items-center gap-2 text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>
          <Loader2 size={13} className="animate-spin" /> Checking something true. You can leave: a dot on Notes says when it lands.
        </p>
      ) : (
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => void pull(last)}
            className="neon-button px-5 min-h-[44px] rounded-xl text-[14px] font-bold"
          >
            {shown.length ? 'Dig into this →' : 'Find something true'}
          </button>
          {shown.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-0.5">
              <MakeEpisodeLink
                request={{ mode: 'custom', prompt: shown.map(s => s.text).join('\n') }}
                label="Make an episode"
              />
              {onFoldIntoIdea && (
                <button
                  type="button"
                  onClick={onFoldIntoIdea}
                  className="min-h-[44px] inline-flex items-center gap-1.5 text-[13px] font-semibold underline underline-offset-4"
                  style={{ color: 'var(--txt)' }}
                >
                  <Lightbulb size={14} aria-hidden />
                  Turn into an idea
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {miss && <p className="mt-2 text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>{miss}</p>}
    </section>
  )
}
