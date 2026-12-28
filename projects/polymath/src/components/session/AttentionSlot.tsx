/**
 * AttentionSlot — the attention budget (SPEC.md).
 *
 * At most one calm slip on Home:
 *   1. The monthly mirror, once on the first open of the month (only for users
 *      with real history — never for a brand-new account).
 *   2. Otherwise, if a note's checked fact landed unopened (`useNoteFinds`),
 *      one quiet slip linking straight to that note.
 *   3. Silence otherwise.
 */

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sparkles, X } from 'lucide-react'
import { VoiceInput } from '../VoiceInput'
import { api } from '../../lib/apiClient'
import { useNoteFinds } from '../../hooks/useNoteFinds'
import { useJourneyStore } from '../../stores/useJourneyStore'
import { useProjectStore } from '../../stores/useProjectStore'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { useHomeAnswerStore } from '../../stores/useHomeAnswerStore'

interface MirrorRow {
  project_id: string
  title: string
  days: number
  is_live: boolean
}

const MIRROR_SEEN_KEY_PREFIX = 'aperture-mirror-seen-'
const DAY_MS = 86_400_000

function mirrorSeenThisMonth(): boolean {
  const key = MIRROR_SEEN_KEY_PREFIX + new Date().toISOString().slice(0, 7)
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return true // fail closed -- never nag if storage is unavailable
  }
}

function markMirrorSeen() {
  const key = MIRROR_SEEN_KEY_PREFIX + new Date().toISOString().slice(0, 7)
  try {
    localStorage.setItem(key, '1')
  } catch {
    // Storage unavailable -- mirrorSeenThisMonth already fails closed.
  }
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    return await api.get(url.replace(/^\/api\//, '')) as T
  } catch {
    return null
  }
}

function MirrorSlot({ rows, onDismiss }: { rows: MirrorRow[]; onDismiss: () => void }) {
  const [missingText, setMissingText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const totalDays = rows.reduce((sum, r) => sum + r.days, 0)
  const returningAfterGap = totalDays <= 2

  const [failed, setFailed] = useState(false)
  const submitMissing = async () => {
    if (!missingText.trim()) return onDismiss()
    setSubmitting(true)
    try {
      await api.post('utilities?resource=log-retro', { text: missingText })
      onDismiss()
    } catch {
      setFailed(true)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="riso-slip p-5 pr-7 space-y-3">
      <div className="space-y-1">
        <p className="font-mono text-[11px] uppercase tracking-[0.12em]" style={{ color: 'var(--mut)' }}>
          {returningAfterGap ? 'Good to see you' : 'This month'}
        </p>
        {returningAfterGap && (
          <p className="text-[14px]" style={{ color: 'var(--brand-text-secondary)' }}>
            Pick up wherever feels right — everything is right where you left it.
          </p>
        )}
      </div>
      <div className="space-y-2">
        {rows.map(r => (
          <div key={r.project_id} className="flex justify-between items-baseline text-[14px] py-0.5" style={{ color: 'var(--txt)' }}>
            <span className="font-medium">
              {r.title}
              {r.is_live && (
                <span className="font-mono text-[11px] uppercase tracking-[0.08em] ml-1.5" style={{ color: 'var(--mut)' }}>
                  · live
                </span>
              )}
            </span>
            <span className="tabular-nums font-mono text-[12px]" style={{ color: 'var(--brand-text-secondary)' }}>
              {r.days > 0 ? `${r.days} ${r.days === 1 ? 'day' : 'days'}` : 'ready when you are'}
            </span>
          </div>
        ))}
      </div>
      <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>Anything missing?</p>
      <VoiceInput onTranscript={setMissingText} maxDuration={20} />
      <textarea
        value={missingText}
        onChange={e => setMissingText(e.target.value)}
        placeholder="Or type it..."
        rows={2}
        className="field w-full px-3 py-2 text-[14px] resize-none"
      />
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="on-pastel flex-1 min-h-[44px] py-2 px-4 rounded-xl text-[13px] font-bold transition-transform active:translate-x-[1px] active:translate-y-[1px] disabled:opacity-50"
          style={{
            background: 'var(--peach)',
            color: '#11152a',
            border: '1.5px solid #11152a',
            boxShadow: '2px 2px 0 #11152a',
          }}
          disabled={submitting}
          onClick={() => void submitMissing()}
        >
          {missingText ? 'Add it' : 'All good'}
        </button>
        {failed && (
          <span className="text-[12px]" style={{ color: 'rgb(var(--color-error-rgb))' }}>
            That didn’t send. Try again.
          </span>
        )}
      </div>
    </div>
  )
}

export function AttentionSlot() {
  const [mirrorRows, setMirrorRows] = useState<MirrorRow[]>([])
  const [resolved, setResolved] = useState(false)
  const [dismissedFindId, setDismissedFindId] = useState<string | null>(null)
  const landed = useNoteFinds()
  const onboardingCompletedAt = useJourneyStore(s => s.onboardingCompletedAt)
  const allProjects = useProjectStore(s => s.allProjects)
  const memories = useMemoryStore(s => s.memories)
  const activeSparkSourceTitles = useHomeAnswerStore(s => s.activeSparkSourceTitles)

  // Estimate how long the user has had history so a brand-new account never
  // sees the monthly mirror ("everything is right where you left it").
  const daysSinceFirst = useMemo(() => {
    const timestamps: number[] = []
    if (onboardingCompletedAt) {
      const ts = Date.parse(onboardingCompletedAt)
      if (Number.isFinite(ts)) timestamps.push(ts)
    }
    for (const p of allProjects) {
      if (p.created_at) {
        const ts = Date.parse(p.created_at)
        if (Number.isFinite(ts)) timestamps.push(ts)
      }
    }
    if (timestamps.length === 0) return null
    const earliest = Math.min(...timestamps)
    return (Date.now() - earliest) / DAY_MS
  }, [onboardingCompletedAt, allProjects])

  const isBrandNew = daysSinceFirst !== null && daysSinceFirst <= 2

  useEffect(() => {
    if (isBrandNew) return
    let cancelled = false

    async function resolve() {
      if (mirrorSeenThisMonth()) return
      const mirror = await getJson<{ rows: MirrorRow[] }>(`/api/utilities?resource=mirror&tz=${new Date().getTimezoneOffset()}`)
      if (cancelled) return
      const rows = mirror?.rows ?? []
      if (rows.length === 0) return
      const totalDays = rows.reduce((sum, r) => sum + r.days, 0)
      // Never greet a brand-new user or empty history with "right where you left it".
      if (totalDays <= 2 && (daysSinceFirst === null || daysSinceFirst <= 7)) return
      setMirrorRows(rows)
      markMirrorSeen()
    }

    void resolve()
    return () => {
      cancelled = true
    }
  }, [isBrandNew, daysSinceFirst])

  if (!resolved && mirrorRows.length > 0) {
    return (
      <div className="mt-5 mb-4">
        <MirrorSlot rows={mirrorRows} onDismiss={() => setResolved(true)} />
      </div>
    )
  }

  // Never show a duplicate slip for a note already displayed on StandingQuestion right above.
  const activeTitles = new Set(activeSparkSourceTitles.map(t => t.trim().toLowerCase()).filter(Boolean))
  const landedId = landed.find(id => {
    if (id === dismissedFindId) return false
    const note = memories.find(m => m.id === id)
    const title = note?.title?.trim().toLowerCase()
    return !(title && activeTitles.has(title))
  }) ?? null

  if (landedId) {
    const landedNote = memories.find(m => m.id === landedId) ?? null
    const noteTitle = landedNote?.title?.trim() || null
    return (
      <div className="mt-5 mb-4">
        <div
          className="riso-return-slip on-pastel p-4 flex items-start justify-between gap-3"
          style={{ background: 'var(--mint)' }}
        >
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#11152a]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Thread ready
            </span>
            <p className="text-[14px] font-semibold leading-snug text-[#11152a] mt-1">
              {noteTitle
                ? `Something true came back on “${noteTitle}”`
                : 'Something true came back on a note you saved'}
            </p>
            <Link
              to={`/memories?id=${encodeURIComponent(landedId)}`}
              className="inline-flex items-center min-h-[40px] mt-0.5 text-[13px] font-bold underline underline-offset-4 text-[#11152a]"
            >
              See what turned up →
            </Link>
          </div>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setDismissedFindId(landedId)}
            className="shrink-0 min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-[#343a63] hover:text-[#11152a] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    )
  }

  return null
}
