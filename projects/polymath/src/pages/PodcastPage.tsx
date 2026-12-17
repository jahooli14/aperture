/**
 * Venn Podcast Studio (/podcast)
 *
 * On-demand two-voice audio episodes. One button: code picks what each is
 * built from (venn-recipe.ts). The mode pickers were cut (Dec 2026); a take's
 * "Make an episode" link still sends a custom request.
 *
 * Episodes are a window into your world that others can enjoy too, not a
 * mirror. While one is made, BrewingStage gives you something to play with.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Headphones, Loader2, Radio, RefreshCw, RotateCcw } from 'lucide-react'
import { useAuthContext } from '../contexts/AuthContext'
import { SignInNudge } from '../components/SignInNudge'
import { useProjectStore } from '../stores/useProjectStore'
import { useMemoryStore } from '../stores/useMemoryStore'
import { usePodcastPlayerStore } from '../stores/usePodcastPlayerStore'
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
import { BrewingStage } from '../components/podcast/BrewingStage'
import type { EpisodeRequest } from '../components/podcast/MakeEpisodeLink'
import { useToast } from '../components/ui/toast'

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
  const projectsLoading = useProjectStore(s => s.loading)
  const fetchProjects = useProjectStore(s => s.fetchProjects)
  const memories = useMemoryStore(s => s.memories)
  const memoriesLoading = useMemoryStore(s => s.loading)
  const fetchMemories = useMemoryStore(s => s.fetchMemories)

  const [episodes, setEpisodes] = useState<VennEpisode[]>([])
  const [loading, setLoading] = useState(true)
  const [available, setAvailable] = useState(true)
  const [length, setLength] = useState<VennLength>('quick')
  const [submitting, setSubmitting] = useState(false)

  const loadEpisodes = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await listVennEpisodes()
      setAvailable(res.available)
      setEpisodes(res.episodes)
      usePodcastPlayerStore.getState().syncReadyEpisodes(res.episodes)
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
    if (!memories?.length) void fetchMemories()
  }, [loadEpisodes, fetchProjects, fetchMemories, allProjects?.length, memories?.length])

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

  const handleCreate = async (
    override?: { mode: VennMode; project_id?: string | null; project_ids?: string[]; prompt?: string | null },
    lengthOverride?: VennLength,
  ) => {
    if (submitting || makingEpisode) return
    const request = override ?? {
      mode: 'venn' as VennMode,
      project_id: null,
      project_ids: [] as string[],
      prompt: null,
    }
    const targetLength = lengthOverride ?? length

    setSubmitting(true)
    // Start a quick poll 1.5s in so the BrewingStage appears immediately while the POST runs
    const kickstart = window.setTimeout(() => { void loadEpisodes(true) }, 1500)
    try {
      const res = await createVennEpisode({
        mode: request.mode,
        length: targetLength,
        project_id: request.project_id ?? null,
        project_ids: request.project_ids ?? [],
        prompt: request.prompt ?? null,
      })
      window.clearTimeout(kickstart)
      if (res.episode) {
        setEpisodes(prev => {
          const next = [res.episode!, ...prev.filter(e => e.id !== res.episode!.id)]
          usePodcastPlayerStore.getState().syncReadyEpisodes(next)
          return next
        })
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

  // Opened from "Make this an episode" on a take or thread: start it once,
  // as soon as the shelf has loaded (so a running one isn't doubled).
  const location = useLocation()
  const navigate = useNavigate()
  const startedFromLink = useRef(false)
  useEffect(() => {
    const make = (location.state as { make?: EpisodeRequest } | null)?.make
    if (!make || loading || startedFromLink.current) return
    startedFromLink.current = true
    navigate(location.pathname, { replace: true, state: null })
    if (makingEpisode) {
      addToast({ title: 'One is already being made', description: 'Try again when it’s done.' })
      return
    }
    void handleCreate(make)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state, loading])

  const handleDelete = async (id: string) => {
    setEpisodes(prev => prev.filter(e => e.id !== id))
    usePodcastPlayerStore.getState().removeEpisode(id)
    try {
      await deleteVennEpisode(id)
    } catch {
      void loadEpisodes(true)
    }
  }

  const handleRetryFailed = async (ep: VennEpisode) => {
    if (submitting || makingEpisode) return
    void handleDelete(ep.id)
    await handleCreate(
      {
        mode: ep.mode,
        project_id: ep.project_id,
        prompt: ep.prompt,
      },
      ep.length,
    )
  }

  const readyOrFailed = episodes.filter(e => e.status !== 'making')
  const isColdStart =
    !loading &&
    !projectsLoading &&
    !memoriesLoading &&
    (allProjects?.length ?? 0) === 0 &&
    (memories?.length ?? 0) === 0

  return (
    <div className="min-h-screen pb-28">
      <div className="max-w-2xl mx-auto px-[18px] pt-3 space-y-6">
        {/* Studio Header */}
        <header className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em]" style={{ color: 'var(--mut)' }}>
              <Radio size={13} />
              <span>Private Radio · Ana &amp; Cal</span>
            </div>
            <button
              type="button"
              onClick={() => { void loadEpisodes() }}
              className="inline-flex items-center gap-1.5 min-h-[40px] text-[11px] font-mono uppercase tracking-[0.1em] px-3.5 py-2 rounded-full transition-colors hover:bg-[var(--raised-2)]"
              style={{
                color: 'var(--mut)',
                border: '1px solid var(--edge-bold)',
              }}
            >
              <RefreshCw size={12} /> Refresh
            </button>
          </div>
          <h1 className="font-display text-[28px] sm:text-[32px] font-bold leading-tight" style={{ color: 'var(--txt)' }}>
            Venn Podcast
          </h1>
          <p className="text-[14px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
            Two hosts use your projects, notes and taste as the way into a question anyone who makes things has had. Good for you, and worth sending to a friend.
          </p>
        </header>

        {!available && (
          <div
            className="rounded-[14px] p-4 text-[14px]"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--edge-bold)',
              color: 'var(--txt)',
            }}
          >
            Podcast storage isn’t set up yet.
          </div>
        )}

        {/* Creator Card */}
        {available && (
          <section
            className="rounded-[16px] p-4 sm:p-5 space-y-4"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--edge-bold)',
              boxShadow: 'var(--shadow-offset)',
            }}
          >
            {/* One button. Code picks the project, the question and the far
                lens for each episode (venn-recipe.ts), so there's nothing to
                choose here; a take's "Make an episode" still sends its own. */}
            <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>
              Ana &amp; Cal pick one of your projects, a question about the work, and something from far away to look at it through.
            </p>

            {isColdStart && (
              <p
                className="text-[12.5px] leading-relaxed rounded-[10px] px-3 py-2"
                style={{
                  background: 'var(--raised-2)',
                  border: '1px solid var(--edge)',
                  color: 'var(--mut)',
                }}
              >
                Episodes get sharper once you’ve added a project or a couple of notes — you can still try one now to hear how Ana &amp; Cal sound.
              </p>
            )}

            {/* Length + Make button */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t"
              style={{ borderColor: 'var(--edge)' }}
            >
              <div
                className="inline-flex items-center p-1 rounded-full gap-1"
                style={{
                  border: '1.5px solid var(--edge-bold)',
                  background: 'var(--raised-2)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setLength('quick')}
                  aria-pressed={length === 'quick'}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-full text-[12px] font-semibold transition-colors"
                  style={
                    length === 'quick'
                      ? { background: 'var(--txt)', color: 'var(--brand-bg)' }
                      : { color: 'var(--mut)' }
                  }
                >
                  Quick walk · 5m
                </button>
                <button
                  type="button"
                  onClick={() => setLength('deep')}
                  aria-pressed={length === 'deep'}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-full text-[12px] font-semibold transition-colors"
                  style={
                    length === 'deep'
                      ? { background: 'var(--txt)', color: 'var(--brand-bg)' }
                      : { color: 'var(--mut)' }
                  }
                >
                  Deep dive · 8m
                </button>
              </div>

              <button
                type="button"
                disabled={submitting || Boolean(makingEpisode)}
                onClick={() => { void handleCreate() }}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-full text-[14px] font-semibold transition-transform active:scale-95 disabled:opacity-50"
                style={{
                  background: 'var(--txt)',
                  color: 'var(--brand-bg)',
                  boxShadow: 'var(--shadow-offset)',
                }}
              >
                {submitting || makingEpisode ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    Brewing…
                  </>
                ) : (
                  <>
                    <Radio size={15} />
                    Make episode
                  </>
                )}
              </button>
            </div>
          </section>
        )}

        {/* Active brewing card — appears immediately on tap, even before first poll */}
        {(makingEpisode || submitting) && (
          <BrewingStage
            episode={
              makingEpisode ?? {
                id: 'pending',
                mode: 'venn',
                length,
                status: 'making',
                stage: 'gathering',
                title: null,
                summary: null,
                threads: [],
                outside_lens: null,
                carry: null,
                project_id: null,
                prompt: null,
                seconds: null,
                url: null,
                audio_expired: false,
                error: null,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              }
            }
            onRefresh={() => { void loadEpisodes(true) }}
          />
        )}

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
                border: '1.5px dashed var(--edge-bold)',
              }}
            >
              <Headphones size={22} className="mx-auto" style={{ color: 'var(--mut)' }} />
              <p className="font-display text-[17px] font-bold" style={{ color: 'var(--txt)' }}>
                No episodes yet
              </p>
              <p className="text-[13px] max-w-sm mx-auto" style={{ color: 'var(--brand-text-secondary)' }}>
                Tap <strong>Make episode</strong> above — Ana &amp; Cal will find a thread in your world that a stranger would get too.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {readyOrFailed.map((ep, idx) =>
                ep.status === 'failed' ? (
                  <div
                    key={ep.id}
                    className="rounded-[14px] p-4 flex flex-wrap items-center justify-between gap-3"
                    style={{
                      background: 'rgba(var(--color-error-rgb), 0.1)',
                      border: '1.5px solid rgba(var(--color-error-rgb), 0.35)',
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        className="text-[13px] font-semibold"
                        style={{ color: 'rgb(var(--color-error-rgb))' }}
                      >
                        Couldn’t finish {MODE_LABELS[ep.mode]?.short ?? 'episode'}
                      </p>
                      <p
                        className="text-[12px] truncate"
                        style={{ color: 'var(--brand-text-secondary)' }}
                      >
                        {ep.error ?? 'Something went wrong while brewing.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        type="button"
                        disabled={submitting || Boolean(makingEpisode)}
                        onClick={() => { void handleRetryFailed(ep) }}
                        className="inline-flex items-center gap-1.5 min-h-[40px] text-[12px] font-semibold px-3.5 py-2 rounded-full transition-transform active:scale-95 disabled:opacity-40"
                        style={{
                          background: 'var(--txt)',
                          color: 'var(--brand-bg)',
                        }}
                      >
                        <RotateCcw size={13} aria-hidden />
                        Retry
                      </button>
                      <button
                        type="button"
                        onClick={() => { void handleDelete(ep.id) }}
                        className="min-h-[40px] text-[12px] font-semibold px-3.5 py-2 rounded-full transition-colors hover:bg-[var(--raised-2)]"
                        style={{
                          border: '1.5px solid rgba(var(--color-error-rgb), 0.35)',
                          color: 'rgb(var(--color-error-rgb))',
                        }}
                      >
                        Dismiss
                      </button>
                    </div>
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
