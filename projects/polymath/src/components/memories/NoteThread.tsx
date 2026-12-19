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
    <section className="mb-8 pt-6 border-t" style={{ borderColor: 'var(--edge)' }} aria-live="polite">
      <p className="text-[13px] font-semibold mb-4" style={{ color: 'var(--brand-text-secondary)' }}>Something true to go with it</p>
      {shown.length > 0 && (
        <ol className="space-y-3 mb-3">
          {shown.map((s, i) => {
            const link = linkOf(s)
            return (
              <li key={s.id} className="flex gap-3">
                <span className="text-[13px] font-semibold pt-0.5 shrink-0" style={{ color: 'var(--brand-text-muted)' }}>{i + 1}</span>
                <div className="min-w-0">
                  <p className="text-[15px] font-medium" style={{ color: 'var(--brand-text-primary)' }}>{s.text}</p>
                  {link && (
                    <a href={link.url} target="_blank" rel="noreferrer" className="text-[13px] underline underline-offset-2 break-words" style={{ color: 'var(--brand-text-secondary)' }}>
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
        <>
          <button type="button" onClick={() => void pull(last)} className="neon-button px-5 py-3 rounded-xl text-[15px] font-semibold">
            {shown.length ? 'Dig into this' : 'Find something true'}
          </button>
          {shown.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 mt-3">
              <MakeEpisodeLink
                request={{ mode: 'custom', prompt: shown.map(s => s.text).join('\n') }}
                label="Make an episode"
              />
              {onFoldIntoIdea && (
                <button
                  type="button"
                  onClick={onFoldIntoIdea}
                  className="min-h-[40px] inline-flex items-center gap-1.5 text-[13px] font-semibold underline underline-offset-2 hover:opacity-80"
                  style={{ color: 'var(--brand-text-primary)' }}
                >
                  <Lightbulb size={14} aria-hidden />
                  Turn into an idea
                </button>
              )}
            </div>
          )}
        </>
      )}
      {miss && <p className="mt-2 text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>{miss}</p>}
    </section>
  )
}
