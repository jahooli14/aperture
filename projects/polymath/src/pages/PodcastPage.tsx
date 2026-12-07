/**
 * Venn Podcast Studio (/podcast)
 *
 * On-demand two-voice audio episodes from the middle of your Venn:
 *   - Middle of my Venn (default 1-tap)
 *   - Unstick a project
 *   - This week's synthesis
 *   - Custom collision
 *
 * Designed for calm async generation: tap Make episode, see live brewing
 * stages ("Takes ~1–2 mins — safe to lock your phone or wander off"), and
 * come back anytime to find the finished episode waiting and cached offline.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Headphones, Loader2, Radio, RefreshCw, Sparkles } from 'lucide-react'
import { useAuthContext } from '../contexts/AuthContext'
import { SignInNudge } from '../components/SignInNudge'
import { useProjectStore } from '../stores/useProjectStore'
import { projectStage } from '../lib/projectStage'
import {
  createVennEpisode,
  deleteVennEpisode,
  listVennEpisodes,
  MODE_LABELS,
  setActiveMakingId,
  type VennEpisode,
  type VennLength,
  type VennMode,
} from '../lib/vennPodcast'
import { VennEpisodePlayer } from '../components/podcast/VennEpisodePlayer'
import { useToast } from '../components/ui/toast'

const MODES: VennMode[] = ['venn', 'project', 'weekly', 'custom']

const STAGE_COPY: Record<string, { step: number; label: string }> = {
  gathering: { step: 1, label: 'Finding the sharpest thread across your Venn…' },
  writing: { step: 2, label: 'Writing Ana & Cal’s conversation…' },
  recording: { step: 3, label: 'Recording two voices in parallel…' },
  uploading: { step: 4, label: 'Packaging your episode…' },
}

function BrewingCard({ episode }: { episode: VennEpisode }) {
  const [elapsed, setElapsed] = useState(() =>
    Math.max(0, Math.floor((Date.now() - Date.parse(episode.created_at)) / 1000)),
  )

  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsed(Math.max(0, Math.floor((Date.now() - Date.parse(episode.created_at)) / 1000)))
    }, 1000)
    return () => window.clearInterval(id)
  }, [episode.created_at])

  const info = STAGE_COPY[episode.stage ?? 'gathering'] ?? STAGE_COPY.gathering
  const expected = episode.length === 'deep' ? 110 : 65
  const pct = Math.min(94, Math.max(8, Math.round((elapsed / expected) * 100)))

  return (
    <div
      className="rounded-[16px] p-5 space-y-3.5"
      style={{
        background: '#f7efd8',
        border: '1.5px solid var(--ink)',
        boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.28)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em]" style={{ color: '#343a63' }}>
          <Loader2 size={13} className="animate-spin" />
          <span>Brewing · Step {info.step} of 4</span>
        </div>
        <span className="font-mono text-[11px] tabular-nums" style={{ color: '#343a63' }}>
          {elapsed}s
        </span>
      </div>

      {episode.title ? (
        <div className="space-y-1.5">
          <h3 className="font-display text-[19px] font-bold leading-snug" style={{ color: '#11152a' }}>
            {episode.title}
          </h3>
          {episode.threads.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {episode.threads.map((t, i) => (
                <span
                  key={`${t}-${i}`}
                  className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-white/70 border border-[#11152a]/15 text-[#11152a]"
                >
                  {t}
                </span>
              ))}
            </div>
          )}
        </div>
      ) : (
        <h3 className="font-display text-[18px] font-bold leading-snug" style={{ color: '#11152a' }}>
          {info.label}
        </h3>
      )}

      {/* Progress bar */}
      <div className="h-2 w-full rounded-full overflow-hidden bg-[#11152a]/12">
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{ width: `${pct}%`, background: '#11152a' }}
        />
      </div>

      <p className="text-[13px] leading-relaxed" style={{ color: '#343a63' }}>
        {episode.title ? `${info.label} ` : ''}
        <strong>Safe to lock your phone or wander off</strong> — takes ~{episode.length === 'deep' ? '2 minutes' : '1 minute'}, and it’ll be waiting right here when you’re back.
      </p>
    </div>
  )
}

export function PodcastPage() {
  const { isAuthenticated, loading: authLoading } = useAuthContext()
  if (!authLoading && !isAuthenticated) {
    return (
      <div style={{ backgroundColor: 'var(--brand-bg)' }} className="min-h-screen pt-12">
        <SignInNudge variant="projects" />
      </div>
    )
  }
  return <PodcastStudioInner />
}

function PodcastStudioInner() {
  const { addToast } = useToast()
  const allProjects = useProjectStore(s => s.allProjects)
  const fetchProjects = useProjectStore(s => s.fetchProjects)

  const [episodes, setEpisodes] = useState<VennEpisode[]>([])
  const [loading, setLoading] = useState(true)
  const [available, setAvailable] = useState(true)
  const [mode, setMode] = useState<VennMode>('venn')
  const [length, setLength] = useState<VennLength>('quick')
  const [selectedProjectId, setSelectedProjectId] = useState<string>('')
  const [customProjectIds, setCustomProjectIds] = useState<string[]>([])
  const [customPrompt, setCustomPrompt] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const selectableProjects = useMemo(() => {
    const rank: Record<string, number> = { active: 0, build: 1, idea: 2, done: 3 }
    return (allProjects ?? [])
      .filter(p => !['abandoned', 'graveyard', 'archived'].includes(p.status))
      .sort((a, b) => (rank[projectStage(a)] ?? 9) - (rank[projectStage(b)] ?? 9))
      .slice(0, 14)
  }, [allProjects])

  const loadEpisodes = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await listVennEpisodes()
      setAvailable(res.available)
      setEpisodes(res.episodes)
      const making = res.episodes.find(e => e.status === 'making')
      setActiveMakingId(making ? making.id : null)
    } catch {
      // Keep existing state on transient offline error
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadEpisodes()
    if (!allProjects?.length) void fetchProjects()
  }, [loadEpisodes, fetchProjects, allProjects?.length])

  const makingEpisode = useMemo(() => episodes.find(e => e.status === 'making') ?? null, [episodes])
  const prevMakingIdRef = useRef<string | null>(null)

  // Poll gently while brewing, and refresh immediately when the user returns to the tab/phone
  useEffect(() => {
    const wasMaking = prevMakingIdRef.current
    prevMakingIdRef.current = makingEpisode?.id ?? null
    if (wasMaking && !makingEpisode) {
      const finished = episodes.find(e => e.id === wasMaking)
      if (finished?.status === 'ready') {
        addToast({
          title: 'Episode ready to listen',
          description: finished.title ?? 'Your Venn episode is waiting.',
          variant: 'success',
        })
      }
    }
  }, [makingEpisode, episodes, addToast])

  useEffect(() => {
    if (!makingEpisode && !submitting) return
    const poll = window.setInterval(() => {
      void loadEpisodes(true)
    }, 4000)
    const onVis = () => {
      if (document.visibilityState === 'visible') void loadEpisodes(true)
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(poll)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [makingEpisode, submitting, loadEpisodes])

  const handleCreate = async () => {
    if (submitting || makingEpisode) return
    if (mode === 'project' && !selectedProjectId) {
      addToast({ title: 'Pick a project first', variant: 'destructive' })
      return
    }
    if (mode === 'custom' && customProjectIds.length === 0 && !customPrompt.trim()) {
      addToast({ title: 'Pick a project or write a quick line', variant: 'destructive' })
      return
    }

    setSubmitting(true)
    // Start a quick poll 1.5s in so the BrewingCard appears immediately while the POST runs
    const kickstart = window.setTimeout(() => { void loadEpisodes(true) }, 1500)
    try {
      const res = await createVennEpisode({
        mode,
        length,
        project_id: mode === 'project' ? selectedProjectId : null,
        project_ids: mode === 'custom' ? customProjectIds : [],
        prompt: mode === 'custom' ? customPrompt.trim() || null : null,
      })
      window.clearTimeout(kickstart)
      if (res.episode) {
        setEpisodes(prev => [res.episode!, ...prev.filter(e => e.id !== res.episode!.id)])
        if (res.episode.status === 'ready') {
          setActiveMakingId(null)
          addToast({
            title: 'Episode ready',
            description: res.episode.title ?? 'Hit play whenever you’re ready.',
            variant: 'success',
          })
        } else if (res.episode.status === 'failed') {
          setActiveMakingId(null)
          addToast({
            title: "Couldn't finish that episode",
            description: res.episode.error ?? 'Try again in a moment.',
            variant: 'destructive',
          })
        }
      } else if (res.error) {
        addToast({ title: "Couldn't make episode", description: res.error, variant: 'destructive' })
      }
      if (mode === 'custom') setCustomPrompt('')
    } catch (err) {
      window.clearTimeout(kickstart)
      // If the user locked their phone mid-request, the server may still be brewing it!
      void loadEpisodes(true)
      addToast({
        title: 'Still brewing in the background',
        description: err instanceof Error ? 'Check back in a minute — it will appear here once ready.' : 'Check back in a minute.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (id: string) => {
    setEpisodes(prev => prev.filter(e => e.id !== id))
    try {
      await deleteVennEpisode(id)
    } catch {
      void loadEpisodes(true)
    }
  }

  const toggleCustomProject = (id: string) => {
    setCustomProjectIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : prev.length < 3 ? [...prev, id] : prev,
    )
  }

  const readyOrFailed = episodes.filter(e => e.status !== 'making')

  return (
    <div className="min-h-screen pb-28">
      <div className="max-w-2xl mx-auto px-[18px] pt-3 space-y-6">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium hover:underline"
            style={{ color: 'var(--brand-text-secondary)' }}
          >
            <ArrowLeft size={15} /> Home
          </Link>
          <button
            type="button"
            onClick={() => { void loadEpisodes() }}
            className="inline-flex items-center gap-1.5 text-[12px] font-mono uppercase tracking-[0.1em] px-2.5 py-1 rounded-full border border-[#11152a]/15 hover:bg-black/5"
            style={{ color: 'var(--mut)' }}
          >
            <RefreshCw size={12} /> Refresh
          </button>
        </div>

        {/* Studio Header */}
        <header className="space-y-1">
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em]" style={{ color: 'var(--mut)' }}>
            <Radio size={13} />
            <span>Private Radio · Ana &amp; Cal</span>
          </div>
          <h1 className="font-display text-[28px] sm:text-[32px] font-bold leading-tight" style={{ color: 'var(--txt)' }}>
            Venn Podcast
          </h1>
          <p className="text-[14px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
            Two contrasting hosts unpack the middle of your projects, notes, and taste — with one outside lens and a concrete thing to try.
          </p>
        </header>

        {!available && (
          <div className="rounded-[14px] p-4 border border-[#11152a]/20 bg-[var(--raised)] text-[14px]">
            Podcast storage isn’t set up yet.
          </div>
        )}

        {/* Creator Card */}
        {available && (
          <section
            className="rounded-[16px] p-4 sm:p-5 space-y-4"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--ink)',
              boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.28)',
            }}
          >
            {/* Mode pills */}
            <div className="space-y-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em]" style={{ color: 'var(--mut)' }}>
                What should Ana &amp; Cal unpack?
              </p>
              <div className="flex flex-wrap gap-2">
                {MODES.map(m => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className="quiet-pill min-h-[38px]"
                    data-on={mode === m ? 'true' : undefined}
                  >
                    {MODE_LABELS[m].label}
                  </button>
                ))}
              </div>
              <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>
                {MODE_LABELS[mode].blurb}
              </p>
            </div>

            {/* Project picker for 'project' mode */}
            {mode === 'project' && (
              <div className="space-y-2">
                <p className="font-mono text-[10px] uppercase tracking-[0.12em]" style={{ color: 'var(--mut)' }}>
                  Pick one project to unstick
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {selectableProjects.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedProjectId(p.id)}
                      className={`px-3 py-1.5 rounded-full text-[12px] font-medium border transition-colors ${
                        selectedProjectId === p.id
                          ? 'bg-[#11152a] text-[#fdfaf3] border-[#11152a]'
                          : 'bg-white/70 text-[#11152a] border-[#11152a]/20 hover:border-[#11152a]/50'
                      }`}
                    >
                      {p.title}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Custom collision picker */}
            {mode === 'custom' && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em]" style={{ color: 'var(--mut)' }}>
                    Pick up to 3 projects (optional)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectableProjects.map(p => {
                      const on = customProjectIds.includes(p.id)
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => toggleCustomProject(p.id)}
                          className={`px-3 py-1.5 rounded-full text-[12px] font-medium border transition-colors ${
                            on
                              ? 'bg-[#11152a] text-[#fdfaf3] border-[#11152a]'
                              : 'bg-white/70 text-[#11152a] border-[#11152a]/20 hover:border-[#11152a]/50'
                          }`}
                        >
                          {p.title}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <input
                  type="text"
                  value={customPrompt}
                  onChange={e => setCustomPrompt(e.target.value)}
                  placeholder="Or write a line (e.g. 'Low-mess ways to get back into painting before Christmas')"
                  className="w-full rounded-[10px] px-3.5 py-2.5 text-[14px] bg-white border border-[#11152a]/25 text-[#11152a] focus:outline-none focus:border-[#11152a]"
                />
              </div>
            )}

            {/* Length + Make button */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t" style={{ borderColor: 'var(--edge)' }}>
              <div className="inline-flex items-center p-1 rounded-full border border-[#11152a]/25 bg-white/60 gap-1">
                <button
                  type="button"
                  onClick={() => setLength('quick')}
                  className={`px-3 py-1 rounded-full text-[12px] font-semibold transition-colors ${
                    length === 'quick' ? 'bg-[#11152a] text-[#fdfaf3]' : 'text-[#343a63]'
                  }`}
                >
                  Quick walk · 4m
                </button>
                <button
                  type="button"
                  onClick={() => setLength('deep')}
                  className={`px-3 py-1 rounded-full text-[12px] font-semibold transition-colors ${
                    length === 'deep' ? 'bg-[#11152a] text-[#fdfaf3]' : 'text-[#343a63]'
                  }`}
                >
                  Deep dive · 8m
                </button>
              </div>

              <button
                type="button"
                disabled={submitting || Boolean(makingEpisode)}
                onClick={() => { void handleCreate() }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-[14px] font-semibold transition-transform active:scale-95 disabled:opacity-50"
                style={{
                  background: '#11152a',
                  color: '#fdfaf3',
                  boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.3)',
                }}
              >
                {submitting || makingEpisode ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    Brewing…
                  </>
                ) : (
                  <>
                    <Sparkles size={15} />
                    Make episode
                  </>
                )}
              </button>
            </div>
          </section>
        )}

        {/* Active brewing card */}
        {makingEpisode && <BrewingCard episode={makingEpisode} />}

        {/* Episodes shelf */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="section-header" style={{ margin: 0 }}>
              your <span>episodes</span>
            </h2>
            {readyOrFailed.length > 0 && (
              <span className="font-mono text-[11px]" style={{ color: 'var(--mut)' }}>
                {readyOrFailed.length} saved
              </span>
            )}
          </div>

          {loading ? (
            <div className="rounded-[14px] p-6 text-center text-[14px]" style={{ color: 'var(--mut)' }}>
              Loading episodes…
            </div>
          ) : readyOrFailed.length === 0 && !makingEpisode ? (
            <div
              className="rounded-[16px] p-6 text-center space-y-2"
              style={{
                background: 'var(--raised)',
                border: '1.5px dashed rgba(17, 21, 42, 0.22)',
              }}
            >
              <Headphones size={22} className="mx-auto" style={{ color: 'var(--mut)' }} />
              <p className="font-display text-[17px] font-bold" style={{ color: 'var(--txt)' }}>
                No episodes yet
              </p>
              <p className="text-[13px] max-w-sm mx-auto" style={{ color: 'var(--brand-text-secondary)' }}>
                Tap <strong>Make episode</strong> above — Ana &amp; Cal will find a hidden thread across your projects and taste, ready for your next walk.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {readyOrFailed.map((ep, idx) =>
                ep.status === 'failed' ? (
                  <div
                    key={ep.id}
                    className="rounded-[14px] p-4 flex items-center justify-between gap-3 border border-[#b42318]/30 bg-[#fef3f2]"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-[#b42318]">
                        Couldn’t finish {MODE_LABELS[ep.mode]?.short ?? 'episode'}
                      </p>
                      <p className="text-[12px] text-[#7a271a] truncate">
                        {ep.error ?? 'Something went wrong while brewing.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => { void handleDelete(ep.id) }}
                      className="text-[12px] font-semibold px-3 py-1.5 rounded-full border border-[#b42318]/30 text-[#b42318]"
                    >
                      Dismiss
                    </button>
                  </div>
                ) : (
                  <VennEpisodePlayer
                    key={ep.id}
                    episode={ep}
                    onDelete={id => { void handleDelete(id) }}
                    defaultExpanded={idx === 0}
                  />
                ),
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

export default PodcastPage
