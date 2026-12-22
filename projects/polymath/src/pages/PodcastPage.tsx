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
import { Headphones, Loader2, Radio, RotateCcw } from 'lucide-react'
import { useAuthContext } from '../contexts/AuthContext'
import { SignInNudge } from '../components/SignInNudge'
import { useProjectStore } from '../stores/useProjectStore'
import { useMemoryStore } from '../stores/useMemoryStore'
import { useListStore } from '../stores/useListStore'
import { usePodcastPlayerStore } from '../stores/usePodcastPlayerStore'
import {
  createVennEpisode,
  deleteVennEpisode,
  getCachedVennEpisodes,
  listVennEpisodes,
  MODE_LABELS,
  setActiveMakingId,
  type VennEpisode,
  type VennLength,
  type VennMode,
} from '../lib/vennPodcast'
import { VennEpisodePlayer } from '../components/podcast/VennEpisodePlayer'
import { BrewingStage } from '../components/podcast/BrewingStage'
import { EpisodeTopicSheet } from '../components/podcast/EpisodeTopicSheet'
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
  const lists = useListStore(s => s.lists)
  const listsLoading = useListStore(s => s.loading)
  const fetchLists = useListStore(s => s.fetchLists)

  const initialCache = getCachedVennEpisodes()
  const [episodes, setEpisodes] = useState<VennEpisode[]>(() => initialCache?.episodes ?? [])
  const [loading, setLoading] = useState(() => !initialCache)
  const [available, setAvailable] = useState(() => initialCache?.available ?? true)
  const length: VennLength = 'quick'
  const [submitting, setSubmitting] = useState(false)
  const [topicOpen, setTopicOpen] = useState(false)

  const loadEpisodes = useCallback(async (silent = false) => {
    if (!silent && !getCachedVennEpisodes()) setLoading(true)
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
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadEpisodes(Boolean(getCachedVennEpisodes()))
    if (!allProjects?.length) void fetchProjects()
    if (!memories?.length) void fetchMemories()
    if (!lists?.length) void fetchLists()
  }, [loadEpisodes, fetchProjects, fetchMemories, fetchLists, allProjects?.length, memories?.length, lists?.length])

  const makingEpisode = useMemo(() => episodes.find(e => e.status === 'making') ?? null, [episodes])
  const prevMakingIdRef = useRef<string | null>(null)
  // The poll and the create call both see an episode finish; say it once.
  const toldReadyRef = useRef<Set<string>>(new Set())
  const tellReady = useCallback((ep: VennEpisode) => {
    if (toldReadyRef.current.has(ep.id)) return
    toldReadyRef.current.add(ep.id)
    addToast({
      title: 'Episode ready',
      description: ep.title ?? 'Hit play whenever you’re ready.',
      variant: 'success',
    })
  }, [addToast])

  // Poll gently while brewing, and refresh immediately when the user returns to the tab/phone
  useEffect(() => {
    const wasMaking = prevMakingIdRef.current
    prevMakingIdRef.current = makingEpisode?.id ?? null
    if (wasMaking && !makingEpisode) {
      const finished = episodes.find(e => e.id === wasMaking)
      if (finished?.status === 'ready') tellReady(finished)
    }
  }, [makingEpisode, episodes, tellReady])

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
          tellReady(res.episode)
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
  const focusedEpisodeId = useMemo(
    () => new URLSearchParams(location.search).get('episode'),
    [location.search],
  )
  const scrolledEpisodeRef = useRef<string | null>(null)
  useEffect(() => {
    if (!focusedEpisodeId || loading || scrolledEpisodeRef.current === focusedEpisodeId) return
    const target = document.getElementById(`episode-${focusedEpisodeId}`)
    if (target) {
      scrolledEpisodeRef.current = focusedEpisodeId
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [focusedEpisodeId, loading, episodes])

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

  const latestUnlistened = usePodcastPlayerStore(s => s.latestUnlistened)

  const readyOrFailed = episodes.filter(e => e.status !== 'making')
  const latestReady = useMemo(
    () => readyOrFailed.find(e => e.status === 'ready') ?? null,
    [readyOrFailed],
  )
  const latestReadyMs = latestReady ? Date.parse(latestReady.created_at) || 0 : 0

  const pendingTalkBack = useMemo(() => {
    if (!latestReadyMs) return null
    return (memories ?? []).find(m =>
      Array.isArray(m.tags) &&
      m.tags.includes('podcast-reaction') &&
      (Date.parse(m.created_at) || 0) > latestReadyMs &&
      Boolean(m.body?.trim()),
    ) ?? null
  }, [memories, latestReadyMs])

  const freshNotesSinceLast = useMemo(() => {
    if (!latestReadyMs) return []
    return (memories ?? [])
      .filter(m => {
        const t = Date.parse(m.created_at) || 0
        if (t <= latestReadyMs) return false
        const tags = Array.isArray(m.tags) ? m.tags : []
        if (tags.includes('podcast-reaction') || tags.includes('podcast-clip')) return false
        return Boolean(m.title?.trim() || m.body?.trim())
      })
      .slice(0, 3)
  }, [memories, latestReadyMs])

  const hasFavourites = (lists ?? []).some(
    l => (l.item_count ?? l.items?.length ?? 0) > 0,
  )
  const isColdStart =
    !loading &&
    !projectsLoading &&
    !memoriesLoading &&
    !listsLoading &&
    (allProjects?.length ?? 0) === 0 &&
    (memories?.length ?? 0) === 0 &&
    !hasFavourites

  const isBusy = submitting || Boolean(makingEpisode)
  const hasUnlistened = Boolean(latestUnlistened)
  const makeIsPrimary = !hasUnlistened || Boolean(pendingTalkBack)

  return (
    <div className="page-bottom">
      <div className="max-w-2xl mx-auto px-[18px] pt-3 space-y-6">
        <header className="space-y-2">
          <h1 className="font-display text-[28px] sm:text-[32px] font-bold leading-tight" style={{ color: 'var(--txt)' }}>
            Your episodes
          </h1>
          <p className="text-[15px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
            Two friends on a walk, colliding your notes with surprising true stories — and picking up wherever you talk back.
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

        {/* Studio desk: shows unanswered Talk Back or fresh notes waiting to collide. */}
        {available && (
          <section className="space-y-3">
            {isColdStart && (
              <p className="text-[13px] leading-relaxed" style={{ color: 'var(--brand-text-muted)' }}>
                Episodes get sharper once you've added a few notes, favourites or a project. You can still try one now.
              </p>
            )}

            {!isBusy && pendingTalkBack && (
              <div
                className="rounded-[14px] p-3.5 space-y-2"
                style={{
                  background: 'var(--raised)',
                  border: '1.5px solid var(--edge-bold)',
                  boxShadow: 'var(--shadow-offset)',
                }}
              >
                <p
                  className="font-mono text-[11px] font-bold uppercase tracking-[0.12em]"
                  style={{ color: 'var(--mut)' }}
                >
                  On the desk · Your reply is waiting
                </p>
                <p className="text-[14px] leading-snug line-clamp-2" style={{ color: 'var(--txt)' }}>
                  “{pendingTalkBack.body.trim()}”
                </p>
                <p className="text-[12.5px]" style={{ color: 'var(--brand-text-secondary)' }}>
                  Ana & Cal will open the next episode by picking up what you pushed back on.
                </p>
              </div>
            )}

            {!isBusy && !pendingTalkBack && !hasUnlistened && freshNotesSinceLast.length > 0 && (
              <div
                className="rounded-[14px] p-3.5 space-y-2"
                style={{
                  background: 'var(--raised)',
                  border: '1px solid var(--edge)',
                }}
              >
                <p
                  className="font-mono text-[11px] font-bold uppercase tracking-[0.12em]"
                  style={{ color: 'var(--mut)' }}
                >
                  On the desk · {freshNotesSinceLast.length === 1 ? '1 new note' : `${freshNotesSinceLast.length} new notes`} since last time
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {freshNotesSinceLast.map(n => (
                    <span
                      key={n.id}
                      className="px-2.5 py-1 rounded-full text-[12px] font-medium max-w-[220px] truncate"
                      style={{
                        background: 'var(--raised-2)',
                        border: '1px solid var(--edge)',
                        color: 'var(--txt)',
                      }}
                    >
                      {n.title?.trim() || n.body.trim().slice(0, 40)}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => { void handleCreate() }}
                className={
                  makeIsPrimary
                    ? 'riso-btn on-pastel w-full sm:w-auto justify-center min-h-[48px] px-5 !rounded-full text-[14px] font-bold disabled:opacity-50'
                    : 'inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] px-4 rounded-full text-[14px] font-semibold transition-colors hover:bg-[var(--raised-2)] disabled:opacity-50'
                }
                style={
                  makeIsPrimary
                    ? {
                        background: 'var(--peach)',
                        color: 'var(--ink)',
                        border: '1.5px solid var(--ink)',
                        boxShadow: 'var(--shadow-offset)',
                      }
                    : {
                        background: 'var(--raised)',
                        color: 'var(--txt)',
                        border: '1.5px solid var(--edge-bold)',
                      }
                }
              >
                {isBusy ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    Making it…
                  </>
                ) : pendingTalkBack ? (
                  <>
                    <Radio size={15} />
                    Hear their reply
                  </>
                ) : (
                  <>
                    <Radio size={15} />
                    Make an episode
                  </>
                )}
              </button>
              {!isBusy && (
                <button
                  type="button"
                  onClick={() => setTopicOpen(true)}
                  className="text-[14px] underline underline-offset-4 min-h-[44px] px-1"
                  style={{ color: 'var(--brand-text-secondary)' }}
                >
                  Or choose what it's about
                </button>
              )}
            </div>
            <EpisodeTopicSheet
              open={topicOpen}
              onOpenChange={setTopicOpen}
              projects={allProjects ?? []}
              notes={memories ?? []}
              onPick={req => { void handleCreate({ mode: req.mode, project_id: req.project_id ?? null, prompt: req.prompt ?? null }) }}
            />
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
                Tap <strong>Make an episode</strong> above.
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
                  <div key={ep.id} id={`episode-${ep.id}`} className="scroll-mt-20">
                    <VennEpisodePlayer
                      episode={ep}
                      onDelete={id => { void handleDelete(id) }}
                      defaultExpanded={focusedEpisodeId ? ep.id === focusedEpisodeId : idx === 0}
                      focused={focusedEpisodeId === ep.id}
                      isLatest={latestReady?.id === ep.id}
                      onFollowUp={() => { void handleCreate() }}
                      busyMaking={isBusy}
                    />
                  </div>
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
