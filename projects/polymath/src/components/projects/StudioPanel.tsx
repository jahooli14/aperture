/**
 * Living Studio Panel — turns any project from a static status box into a
 * creative studio desk built around four universal primitives:
 *   1. Honest Creative Mode: "In the Studio" (making) vs "Composting" (gathering, zero guilt)
 *   2. The Arc & Chronological Timeline: numbered artifacts (#01 -> #N) + liner notes + 3-beat trajectory
 *   3. The Live Bench: walk notes waiting since last time + matching Likes/Reading fuel
 *   4. Zero-Setup 5-Min Spark: breaks blank-page friction with instant capture into the timeline
 */

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink, Flame, Leaf, Loader2, Plus, Sparkles } from 'lucide-react'
import { api } from '../../lib/apiClient'
import { loadSpace } from '../../lib/projectSpace'
import { shortDate, type SpaceData } from '../../lib/projectSpaceOps'
import type { ProjectOutput } from '../../lib/projectOutputs'
import type { LedgerData } from '../made/Ledger'
import { PieceSheet } from '../made/PieceSheet'
import { unitOf } from '../made/MadeShelf'
import { MakeEpisodeLink } from '../podcast/MakeEpisodeLink'
import type { Project } from '../../types'

export type StudioMode = 'studio' | 'composting'

interface BenchNote {
  id: string
  title: string
  said: string
  created_at: string
}

interface BenchFuel {
  id: string
  kind: 'reading' | 'list'
  title: string
  subtitle?: string | null
  url?: string | null
}

interface StudioSpark {
  prompt: string
  minutes: number
  material: string
}

function hostOf(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}

export function StudioPanel({
  project,
  mode,
  onModeChange,
  onDropPiece,
  showControls = true,
}: {
  project: Project
  mode: StudioMode
  onModeChange: (next: StudioMode) => void
  onDropPiece: () => void
  showControls?: boolean
}) {
  const [space, setSpace] = useState<SpaceData>({ notes: [], made: [], made_available: false })
  const [sinceLast, setSinceLast] = useState<BenchNote[]>([])
  const [fuel, setFuel] = useState<BenchFuel[]>([])
  const [ledger, setLedger] = useState<LedgerData | null>(null)
  const [savingMode, setSavingMode] = useState(false)
  const [spark, setSpark] = useState<StudioSpark | null>(null)
  const [sparkLoading, setSparkLoading] = useState(false)
  const [sparkError, setSparkError] = useState<string | null>(null)
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null)
  const [showAllPieces, setShowAllPieces] = useState(false)

  const unit = unitOf(project)
  const selectedPiece: ProjectOutput | null = selectedPieceId
    ? space.made.find(m => m.id === selectedPieceId) ?? null
    : null

  useEffect(() => {
    let live = true
    setSpark(null)
    setSparkError(null)
    setShowAllPieces(false)

    void Promise.all([
      loadSpace(project.id).catch(() => ({ notes: [], made: [], made_available: false })),
      api.get(`utilities?resource=studio-bench&project_id=${encodeURIComponent(project.id)}`).catch(() => null),
    ]).then(([spaceData, benchRes]) => {
      if (!live) return
      setSpace(spaceData)
      const bench = benchRes as { mode?: StudioMode; sinceLast?: BenchNote[]; fuel?: BenchFuel[] } | null
      if (bench?.sinceLast) setSinceLast(bench.sinceLast)
      if (bench?.fuel) setFuel(bench.fuel)
      if (bench?.mode && !((project.metadata as Record<string, unknown> | null)?.studio_mode)) {
        onModeChange(bench.mode)
      }
    })

    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ projectId?: string }>).detail
      if (detail?.projectId === project.id) {
        void loadSpace(project.id, true).then(d => { if (live) setSpace(d) }).catch(() => {})
      }
    }
    window.addEventListener('project-space-changed', onChanged)
    return () => {
      live = false
      window.removeEventListener('project-space-changed', onChanged)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id])

  // Load The Arc / Ledger when there are 2+ worded pieces
  const wordedCount = space.made.filter(m => m.note?.trim() || m.title?.trim()).length
  useEffect(() => {
    if (space.made.length < 2 || wordedCount < 2) {
      setLedger(null)
      return
    }
    let live = true
    api.get(`utilities?resource=ledger&project_id=${encodeURIComponent(project.id)}`, { timeout: 30_000 })
      .then(r => {
        if (!live) return
        const map = (r as { ledgers?: Record<string, LedgerData> } | null)?.ledgers ?? {}
        setLedger(map[project.id] ?? null)
      })
      .catch(() => {})
    return () => { live = false }
  }, [project.id, space.made.length, wordedCount])

  const switchMode = async (next: StudioMode) => {
    if (next === mode || savingMode) return
    setSavingMode(true)
    onModeChange(next)
    try {
      await api.post('utilities?resource=studio-mode', { project_id: project.id, mode: next })
    } catch {
      onModeChange(mode)
    } finally {
      setSavingMode(false)
    }
  }

  const requestSpark = async () => {
    if (sparkLoading) return
    setSparkLoading(true)
    setSparkError(null)
    try {
      const res = await api.post('utilities?resource=studio-spark', { project_id: project.id }, { timeout: 15_000 }) as { spark?: StudioSpark }
      if (res?.spark) setSpark(res.spark)
    } catch (e) {
      setSparkError(e instanceof Error ? e.message : "Couldn't get a warm-up right now.")
    } finally {
      setSparkLoading(false)
    }
  }

  // Chronological numbering (#01 = oldest, #N = newest), displayed newest first
  const totalMade = space.made.length
  const chronological = [...space.made].sort((a, b) => (a.made_on || a.created_at).localeCompare(b.made_on || b.created_at))
  const numberById = new Map(chronological.map((item, idx) => [item.id, idx + 1]))
  const timeline = [...chronological].reverse()
  const visibleTimeline = showAllPieces ? timeline : timeline.slice(0, 5)

  if (!showControls && totalMade === 0 && sinceLast.length === 0 && fuel.length === 0) {
    return null
  }

  return (
    <div className="space-y-4">
      {/* 1. Honest Creative Mode Bar + Quick Drop + 5-Min Spark (only when not hosted in ProjectBrief) */}
      {showControls && (
      <div
        className="rounded-2xl p-3.5 space-y-3"
        style={{ background: 'var(--raised)', border: '1.5px solid var(--edge-bold)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="inline-flex rounded-xl p-1"
            style={{ background: 'var(--brand-bg)', border: '1px solid var(--edge-bold)' }}
            role="tablist"
            aria-label="Studio mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'studio'}
              disabled={savingMode}
              onClick={() => { void switchMode('studio') }}
              className={`min-h-[36px] px-3 rounded-lg text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors ${mode === 'studio' ? 'on-pastel' : ''}`}
              style={mode === 'studio'
                ? { background: 'var(--butter)', color: '#11152a', border: '1px solid #11152a' }
                : { color: 'var(--brand-text-secondary)' }}
            >
              <Flame size={13} aria-hidden="true" /> In the Studio
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'composting'}
              disabled={savingMode}
              onClick={() => { void switchMode('composting') }}
              className={`min-h-[36px] px-3 rounded-lg text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors ${mode === 'composting' ? 'on-pastel' : ''}`}
              style={mode === 'composting'
                ? { background: 'var(--mint)', color: '#11152a', border: '1px solid #11152a' }
                : { color: 'var(--brand-text-secondary)' }}
            >
              <Leaf size={13} aria-hidden="true" /> Composting
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { void requestSpark() }}
              disabled={sparkLoading}
              className="min-h-[40px] px-3 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5"
              style={{ background: 'var(--brand-bg)', color: 'var(--brand-text-primary)', border: '1.5px solid var(--edge-bold)' }}
            >
              {sparkLoading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} aria-hidden="true" />}
              {spark ? 'Another 5-min spark' : 'Start in 5 mins'}
            </button>
            {space.made_available && (
              <button
                type="button"
                onClick={onDropPiece}
                className="on-pastel min-h-[40px] px-3 rounded-xl text-[13px] font-bold inline-flex items-center gap-1"
                style={{ background: 'var(--lilac)', color: '#11152a', border: '1.5px solid #11152a' }}
              >
                <Plus size={14} aria-hidden="true" /> Drop {unit ? `a ${unit}` : 'a piece'}
              </button>
            )}
          </div>
        </div>

        {mode === 'composting' && (
          <p className="text-[13px] leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
            Gathering quietly — no next-step nagging. Drop references, walk notes, or a 5-minute study whenever the itch hits.
          </p>
        )}

        {sparkError && (
          <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>{sparkError}</p>
        )}

        {spark && (
          <div
            className="on-pastel rounded-xl p-3.5 space-y-2"
            style={{ background: 'var(--peach)', color: '#11152a', border: '1.5px solid #11152a' }}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider">
              <span>{spark.minutes}-min warm-up</span>
              <span>{spark.material}</span>
            </div>
            <p className="text-[15px] font-medium leading-snug">{spark.prompt}</p>
            {space.made_available && (
              <button
                type="button"
                onClick={onDropPiece}
                className="text-[13px] font-bold underline underline-offset-4 min-h-[36px]"
              >
                Did it — drop it onto the timeline →
              </button>
            )}
          </div>
        )}
      </div>
      )}

      {/* 2. The Arc + Chronological Studio Timeline */}
      {totalMade > 0 && (
        <section
          aria-label="The Arc and Studio Timeline"
          className="rounded-2xl p-4 space-y-4"
          style={{ background: 'var(--raised)', border: '1.5px solid var(--edge-bold)' }}
        >
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <p className="eyebrow">The Arc</p>
              <p className="text-[13px] mt-0.5" style={{ color: 'var(--brand-text-secondary)' }}>
                {totalMade} {totalMade === 1 ? (unit ?? 'piece') : (unit ? `${unit}s` : 'pieces')} logged
              </p>
            </div>
          </div>

          {ledger?.arc ? (
            <div
              className="on-pastel rounded-xl p-3.5 space-y-2"
              style={{ background: 'var(--mint)', color: '#11152a', border: '1px solid #11152a' }}
            >
              <div className="text-[13px] leading-snug"><span className="font-bold">Started:</span> {ledger.arc.started}</div>
              <div className="text-[13px] leading-snug"><span className="font-bold">Shifted:</span> {ledger.arc.shifted}</div>
              <div className="text-[13px] leading-snug"><span className="font-bold">Emerging:</span> {ledger.arc.emerging}</div>
            </div>
          ) : totalMade >= 2 && wordedCount < 2 ? (
            <p className="text-[13px] leading-snug" style={{ color: 'var(--brand-text-secondary)' }}>
              Tap any two pieces below to add a 1-line studio note — The Arc will trace how the work is evolving.
            </p>
          ) : null}

          <ol className="space-y-2 border-l-2 pl-3.5" style={{ borderColor: 'var(--edge)' }}>
            {visibleTimeline.map(item => {
              const num = numberById.get(item.id) ?? 1
              const host = hostOf(item.link)
              const label = item.title?.trim() || item.link_meta?.title?.trim() || (unit ? `${unit} #${num}` : `Piece #${num}`)
              return (
                <li key={item.id} className="relative">
                  <button
                    type="button"
                    onClick={() => setSelectedPieceId(item.id)}
                    className="w-full text-left rounded-xl p-2.5 flex items-start gap-3 transition-colors hover:bg-[var(--raised-2)]"
                    style={{ background: 'var(--brand-bg)', border: '1px solid var(--edge)' }}
                  >
                    <span
                      className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded shrink-0 mt-0.5"
                      style={{ background: 'var(--raised)', color: 'var(--brand-text-primary)', border: '1px solid var(--edge)' }}
                    >
                      #{String(num).padStart(2, '0')}
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[14px] font-semibold truncate" style={{ color: 'var(--txt)' }}>{label}</span>
                        <span className="text-[11px] shrink-0" style={{ color: 'var(--brand-text-muted)' }}>
                          {shortDate(item.made_on || item.created_at)}
                        </span>
                      </div>
                      {item.note?.trim() ? (
                        <p className="text-[13px] leading-snug line-clamp-2" style={{ color: 'var(--brand-text-secondary)' }}>
                          “{item.note.trim()}”
                        </p>
                      ) : (
                        <p className="text-[12px]" style={{ color: 'var(--brand-text-muted)' }}>
                          Tap to add a 1-line studio note
                        </p>
                      )}
                      {host && (
                        <span className="inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--brand-text-muted)' }}>
                          <ExternalLink size={11} aria-hidden="true" /> {host}
                        </span>
                      )}
                    </div>
                  </button>
                </li>
              )
            })}
          </ol>

          {timeline.length > visibleTimeline.length && (
            <button
              type="button"
              onClick={() => setShowAllPieces(true)}
              className="text-[13px] font-semibold underline underline-offset-4 min-h-[40px]"
              style={{ color: 'var(--brand-text-secondary)' }}
            >
              Show all {timeline.length} pieces
            </button>
          )}
        </section>
      )}

      {/* 3. The Live Bench: Walk notes waiting since last time + Creative Fuel */}
      {(sinceLast.length > 0 || fuel.length > 0) && (
        <section
          aria-label="Waiting on the bench"
          className="rounded-2xl p-4 space-y-3.5"
          style={{ background: 'var(--raised)', border: '1.5px solid var(--edge-bold)' }}
        >
          {sinceLast.length > 0 && (
            <div className="space-y-2">
              <p className="eyebrow">Waiting on the bench</p>
              <ul className="space-y-2">
                {sinceLast.slice(0, 3).map(n => (
                  <li key={n.id}>
                    <Link
                      to={`/memories?id=${encodeURIComponent(n.id)}`}
                      className="block rounded-xl p-3 text-[14px] leading-snug transition-colors hover:bg-[var(--raised-2)]"
                      style={{ background: 'var(--brand-bg)', border: '1px solid var(--edge)', color: 'var(--txt)' }}
                    >
                      <span className="line-clamp-3">{n.said}</span>
                      <span className="block text-[11px] mt-1" style={{ color: 'var(--brand-text-muted)' }}>
                        {shortDate(n.created_at)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {fuel.length > 0 && (
            <div className="space-y-2">
              <p className="eyebrow">Creative fuel from your likes &amp; reading</p>
              <div className="flex flex-wrap gap-2">
                {fuel.map(f => (
                  f.url ? (
                    <a
                      key={f.id}
                      href={f.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[13px] font-medium max-w-full transition-colors hover:bg-[var(--raised-2)]"
                      style={{ background: 'var(--brand-bg)', color: 'var(--txt)', border: '1px solid var(--edge)' }}
                    >
                      <span className="truncate max-w-[220px]">{f.title}</span>
                      <ExternalLink size={11} aria-hidden="true" className="shrink-0" style={{ color: 'var(--brand-text-muted)' }} />
                    </a>
                  ) : (
                    <span
                      key={f.id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[13px] font-medium max-w-full"
                      style={{ background: 'var(--brand-bg)', color: 'var(--txt)', border: '1px solid var(--edge)' }}
                    >
                      <span className="truncate max-w-[220px]">{f.title}</span>
                    </span>
                  )
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 border-t [&_button]:!text-[var(--brand-text-secondary)] [&_button]:hover:!text-[var(--brand-text-primary)]" style={{ borderColor: 'var(--edge)' }}>
            <MakeEpisodeLink request={{ mode: 'project', project_id: project.id }} label="Talk it through on a walk" />
          </div>
        </section>
      )}

      {selectedPiece && (
        <PieceSheet
          item={selectedPiece}
          total={space.made.length}
          projectTitle={project.title}
          onClose={() => setSelectedPieceId(null)}
          onChanged={() => {
            window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: project.id } }))
          }}
          onRemoved={() => {
            setSelectedPieceId(null)
            window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: project.id } }))
          }}
        />
      )}
    </div>
  )
}
