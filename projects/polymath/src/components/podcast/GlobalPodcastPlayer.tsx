/**
 * Persistent global podcast audio host + floating mini-player.
 *
 * Mounted once in App.tsx so navigating off /podcast never interrupts playback.
 * Owns the single <audio> element, offline audio cache lookup, expired signed
 * URL auto-refresh, and Media Session lock-screen controls.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Mic, Pause, Play, RotateCcw, RotateCw, X } from 'lucide-react'
import { useModalOpen } from '../../hooks/useModalOpen'
import { useAuthContext } from '../../contexts/AuthContext'
import {
  cacheVennAudio,
  formatDuration,
  getActiveMakingId,
  getVennEpisode,
  listVennEpisodes,
  MODE_LABELS,
  readCachedVennAudio,
  setActiveMakingId,
} from '../../lib/vennPodcast'
import {
  registerPodcastAudioElement,
  usePodcastPlayerStore,
} from '../../stores/usePodcastPlayerStore'
import { useToast } from '../ui/toast'

export function GlobalPodcastPlayer() {
  const { user } = useAuthContext()
  const location = useLocation()
  const navigate = useNavigate()
  const { addToast } = useToast()

  const episode = usePodcastPlayerStore(s => s.episode)
  const isPlaying = usePodcastPlayerStore(s => s.isPlaying)
  const currentTime = usePodcastPlayerStore(s => s.currentTime)
  const duration = usePodcastPlayerStore(s => s.duration)
  const playbackRate = usePodcastPlayerStore(s => s.playbackRate)
  const playRequestId = usePodcastPlayerStore(s => s.playRequestId)
  const pendingSeek = usePodcastPlayerStore(s => s.pendingSeek)
  const justFinishedEpisodeId = usePodcastPlayerStore(s => s.justFinishedEpisodeId)

  const togglePlayPause = usePodcastPlayerStore(s => s.togglePlayPause)
  const pause = usePodcastPlayerStore(s => s.pause)
  const skipBy = usePodcastPlayerStore(s => s.skipBy)
  const dismiss = usePodcastPlayerStore(s => s.dismiss)
  const clearJustFinished = usePodcastPlayerStore(s => s.clearJustFinished)

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [src, setSrc] = useState<string | null>(null)
  const refreshedForIdRef = useRef<string | null>(null)
  const refreshedAtRef = useRef(0)
  const lastHandledPlayReqRef = useRef<number>(0)
  const resumeAfterRefreshRef = useRef<{ time: number; shouldPlay: boolean } | null>(null)
  const isPreviewSrcRef = useRef(false)
  const [makingId, setMakingId] = useState<string | null>(() => getActiveMakingId())
  const notifiedFinishedRef = useRef<Set<string>>(new Set())

  // Boot sync once per signed-in user so AppHeader's headphones dot lights up
  // on any route if an unlistened episode is ready or one is still brewing.
  useEffect(() => {
    if (!user) return
    let cancelled = false
    ;(async () => {
      try {
        const res = await listVennEpisodes()
        if (cancelled || !res.available) return
        usePodcastPlayerStore.getState().syncReadyEpisodes(res.episodes)
        const making = res.episodes.find(e => e.status === 'making')
        setActiveMakingId(making ? making.id : null)
      } catch {
        // Offline or transient error — skip quietly
      }
    })()
    return () => {
      cancelled = true
    }
  }, [user?.id])

  // Stay in sync with activeMakingId changes from PodcastPage or other tabs.
  useEffect(() => {
    const sync = () => setMakingId(getActiveMakingId())
    sync()
    window.addEventListener('venn-making', sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('venn-making', sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  // Background brew polling when the user wandered off /podcast.
  useEffect(() => {
    if (!user || !makingId || location.pathname === '/podcast') return
    let cancelled = false

    const checkBrew = async () => {
      if (cancelled) return
      try {
        const res = await getVennEpisode(makingId)
        if (cancelled) return
        const ep = res.episode
        if (!ep) {
          setActiveMakingId(null)
          return
        }
        if (ep.status === 'ready') {
          setActiveMakingId(null)
          // Refresh full ready list so AppHeader stays accurate
          const listRes = await listVennEpisodes().catch(() => null)
          if (!cancelled && listRes?.available) {
            usePodcastPlayerStore.getState().syncReadyEpisodes(listRes.episodes)
          } else {
            usePodcastPlayerStore.getState().syncReadyEpisodes([ep])
          }
          if (!notifiedFinishedRef.current.has(ep.id)) {
            notifiedFinishedRef.current.add(ep.id)
            addToast({
              title: 'Episode ready',
              description: ep.title ?? 'Hit play whenever you’re ready.',
              variant: 'success',
              action: {
                label: 'Play',
                onClick: () => {
                  usePodcastPlayerStore.getState().playEpisode(ep)
                },
              },
            })
          }
        } else if (ep.status === 'failed') {
          setActiveMakingId(null)
          if (!notifiedFinishedRef.current.has(ep.id)) {
            notifiedFinishedRef.current.add(ep.id)
            addToast({
              title: "Couldn't finish that episode",
              description: ep.error ?? 'Try again in Podcast.',
              variant: 'destructive',
            })
          }
        }
      } catch {
        // Keep polling on transient offline errors
      }
    }

    const pollId = window.setInterval(() => {
      void checkBrew()
    }, 5000)
    const onVis = () => {
      if (document.visibilityState === 'visible') void checkBrew()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      cancelled = true
      window.clearInterval(pollId)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [user, makingId, location.pathname, addToast])

  // Register the single persistent <audio> element with the store.
  useEffect(() => {
    registerPodcastAudioElement(audioRef.current)
    return () => {
      registerPodcastAudioElement(null)
    }
  }, [])

  // Resolve cached blob URL or signed URL whenever the active episode changes,
  // and seamlessly hand off from a streaming Chunk-0 preview to the final master.
  useEffect(() => {
    if (!episode) {
      setSrc(null)
      isPreviewSrcRef.current = false
      refreshedForIdRef.current = null
      return
    }

    let active = true
    let objectUrl: string | null = null
    if (refreshedForIdRef.current !== episode.id) {
      refreshedForIdRef.current = null
    }

    // Fast-start preview mode while the episode is still brewing: never cache partial preview permanently.
    if (episode.status === 'making') {
      const previewUrl = episode.preview_url ?? episode.url ?? null
      const alreadyLoadedPreview = isPreviewSrcRef.current && Boolean(audioRef.current?.src)
      isPreviewSrcRef.current = Boolean(previewUrl)
      if (!alreadyLoadedPreview) {
        setSrc(previewUrl)
      }
      return () => {
        active = false
      }
    }

    // Seamless handoff when the active preview finishes mastering into the full episode.
    if (isPreviewSrcRef.current && episode.status === 'ready' && episode.url) {
      const el = audioRef.current
      const resumeTime =
        el && Number.isFinite(el.currentTime) && el.currentTime > 0
          ? el.currentTime
          : usePodcastPlayerStore.getState().currentTime
      const wasPlaying =
        Boolean(el && !el.paused) ||
        usePodcastPlayerStore.getState().isPlaying ||
        resumeTime > 0
      isPreviewSrcRef.current = false
      resumeAfterRefreshRef.current = { time: resumeTime, shouldPlay: wasPlaying }
      setSrc(episode.url)
      void cacheVennAudio(episode.id, episode.url).then(saved => {
        if (saved) URL.revokeObjectURL(saved)
      })
      return () => {
        active = false
      }
    }

    isPreviewSrcRef.current = false

    ;(async () => {
      const cached = await readCachedVennAudio(episode.id)
      if (!active) {
        if (cached) URL.revokeObjectURL(cached)
        return
      }
      if (cached) {
        objectUrl = cached
        setSrc(cached)
        return
      }

      // Read the url at this moment, not as a dependency: the list re-signs
      // every url on each load, and reloading the <audio> for a new token
      // of the same file stopped playback mid-episode.
      const url = usePodcastPlayerStore.getState().episode?.url ?? null
      setSrc(url)

      if (url) {
        const saved = await cacheVennAudio(episode.id, url)
        if (!active) {
          if (saved) URL.revokeObjectURL(saved)
          return
        }
        if (saved) {
          objectUrl = saved
          if (!audioRef.current || audioRef.current.paused) {
            setSrc(saved)
          }
        }
      }
    })()

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
    // Only a new episode, status transition (making -> ready), or first url reloads the audio.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [episode?.id, episode?.status, Boolean(episode?.url), Boolean(episode?.preview_url)])

  // Sync playbackRate onto the <audio> element.
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate
    }
  }, [playbackRate, src])

  // Refresh expired 1h signed URL at most once per episode and resume cleanly.
  const refreshExpiredAudioUrl = useCallback(async () => {
    const activeEp = usePodcastPlayerStore.getState().episode
    if (!activeEp) return
    // At most once a minute per episode, so a long listen can renew twice.
    const key = activeEp.id
    if (refreshedForIdRef.current === key && Date.now() - refreshedAtRef.current < 60_000) return
    refreshedForIdRef.current = key
    refreshedAtRef.current = Date.now()

    const resumeTime =
      audioRef.current && Number.isFinite(audioRef.current.currentTime) && audioRef.current.currentTime > 0
        ? audioRef.current.currentTime
        : usePodcastPlayerStore.getState().currentTime

    try {
      const res = await getVennEpisode(activeEp.id)
      const freshUrl = res.episode?.url ?? (activeEp.status === 'making' ? res.episode?.preview_url : null)
      if (!freshUrl) return
      resumeAfterRefreshRef.current = { time: resumeTime, shouldPlay: true }
      usePodcastPlayerStore.getState().updateEpisodeUrl(activeEp.id, freshUrl)
      setSrc(freshUrl)
    } catch {
      // Network offline or episode deleted; leave paused.
    }
  }, [])

  // Sync Media Session lock-screen controls.
  const syncMediaSession = useCallback(() => {
    const activeEp = usePodcastPlayerStore.getState().episode
    if (!activeEp || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: activeEp.title ?? 'Venn Podcast',
        artist: 'Theseus',
        album: MODE_LABELS[activeEp.mode]?.label ?? 'Venn Podcast',
      })
      navigator.mediaSession.setActionHandler('play', () => {
        void audioRef.current?.play().catch(() => {})
      })
      navigator.mediaSession.setActionHandler('pause', () => {
        audioRef.current?.pause()
      })
      navigator.mediaSession.setActionHandler('seekbackward', () => {
        usePodcastPlayerStore.getState().skipBy(-15)
      })
      navigator.mediaSession.setActionHandler('seekforward', () => {
        usePodcastPlayerStore.getState().skipBy(15)
      })
    } catch {
      // Ignore unsupported browsers
    }
  }, [])

  // Trigger playback whenever playRequestId advances and src is bound.
  useEffect(() => {
    if (!src || !episode) return
    if (playRequestId === 0 || playRequestId === lastHandledPlayReqRef.current) return
    const el = audioRef.current
    if (!el) return

    lastHandledPlayReqRef.current = playRequestId
    el.playbackRate = playbackRate
    syncMediaSession()

    const attempt = el.play()
    if (attempt && typeof attempt.catch === 'function') {
      attempt.catch((err: unknown) => {
        const name = err instanceof Error ? err.name : ''
        if (name === 'AbortError' || name === 'NotAllowedError') return
        void refreshExpiredAudioUrl()
      })
    }
  }, [src, episode?.id, playRequestId, playbackRate, syncMediaSession, refreshExpiredAudioUrl])

  const handleLoadedMetadata = (e: React.SyntheticEvent<HTMLAudioElement>) => {
    const el = e.currentTarget
    const store = usePodcastPlayerStore.getState()
    if (Number.isFinite(el.duration) && el.duration > 0) {
      store._onAudioLoadedMetadata(el.duration)
    }
    el.playbackRate = store.playbackRate

    if (resumeAfterRefreshRef.current) {
      const { time, shouldPlay } = resumeAfterRefreshRef.current
      resumeAfterRefreshRef.current = null
      if (time > 0 && Number.isFinite(el.duration) && time < el.duration) {
        el.currentTime = time
      }
      if (shouldPlay) {
        syncMediaSession()
        void el.play().catch(() => {})
      }
      return
    }

    if (pendingSeek !== null && pendingSeek > 0) {
      const target = Number.isFinite(el.duration) && el.duration > 0 ? Math.min(pendingSeek, el.duration) : pendingSeek
      el.currentTime = target
      store._clearPendingSeek()
    }
  }

  const isHiddenRoute =
    location.pathname === '/podcast' ||
    location.pathname === '/login' ||
    location.pathname === '/onboarding' ||
    location.pathname === '/share-target'

  const isReaderRoute = location.pathname.startsWith('/reading/') && location.pathname !== '/reading'

  const isJustFinished =
    Boolean(episode) &&
    !isPlaying &&
    currentTime === 0 &&
    justFinishedEpisodeId === episode?.id

  const modalOpen = useModalOpen()
  const showMiniPlayer =
    Boolean(user) &&
    Boolean(episode) &&
    (isPlaying || currentTime > 0 || isJustFinished) &&
    !isHiddenRoute &&
    !modalOpen

  // Let CSS --nav-clearance expand automatically while the floating mini-player is open.
  useEffect(() => {
    if (showMiniPlayer) {
      document.documentElement.dataset.miniPlayer = 'open'
    } else {
      delete document.documentElement.dataset.miniPlayer
    }
    return () => {
      delete document.documentElement.dataset.miniPlayer
    }
  }, [showMiniPlayer])

  const totalDur = duration || episode?.seconds || 0
  const progressPct = isJustFinished
    ? 100
    : totalDur > 0
      ? Math.min(100, (currentTime / totalDur) * 100)
      : 0

  return (
    <>
      <audio
        ref={audioRef}
        src={src ?? undefined}
        preload="metadata"
        onPlay={() => {
          syncMediaSession()
          usePodcastPlayerStore.getState()._onAudioPlay()
        }}
        onPause={() => usePodcastPlayerStore.getState()._onAudioPause()}
        onEnded={() => usePodcastPlayerStore.getState()._onAudioEnded()}
        onTimeUpdate={(e) => usePodcastPlayerStore.getState()._onAudioTimeUpdate(e.currentTarget.currentTime)}
        onLoadedMetadata={handleLoadedMetadata}
        onError={() => {
          void refreshExpiredAudioUrl()
        }}
      />

      {showMiniPlayer && episode && (
        <div
          className="fixed inset-x-0 z-[40] pointer-events-none flex justify-center px-4 sm:px-5"
          style={{
            bottom: isReaderRoute
              ? 'calc(env(safe-area-inset-bottom, 0px) + 14px)'
              : 'calc(env(safe-area-inset-bottom, 0px) + 92px)',
          }}
        >
          <div
            role="region"
            aria-label={isJustFinished ? 'Episode finished — talk back' : 'Podcast mini-player'}
            className="pointer-events-auto w-full max-w-md rounded-[16px] overflow-hidden"
            style={{
              background: 'var(--raised)',
              border: '1.5px solid var(--edge-bold)',
              boxShadow: 'var(--shadow-offset)',
            }}
          >
            {/* Thin progress strip along the top edge */}
            <div className="h-[3px] w-full" style={{ background: 'var(--edge)' }}>
              <div
                className="h-full transition-[width] duration-200"
                style={{
                  width: `${progressPct}%`,
                  background: isJustFinished ? 'var(--peach)' : 'var(--txt)',
                }}
              />
            </div>

            {isJustFinished ? (
              <div className="flex items-center gap-2 px-2.5 py-2">
                <button
                  type="button"
                  onClick={() => {
                    clearJustFinished()
                    navigate('/podcast')
                  }}
                  className="min-w-0 flex-1 min-h-[40px] px-1.5 text-left flex flex-col justify-center rounded-lg transition-colors hover:bg-[var(--raised-2)]"
                  aria-label="Open finished episode in podcast studio"
                >
                  <span
                    className="font-mono text-[11px] uppercase tracking-[0.12em] leading-tight block"
                    style={{ color: 'var(--mut)' }}
                  >
                    Finished
                  </span>
                  <span
                    className="text-[13px] font-semibold leading-tight truncate block mt-0.5"
                    style={{ color: 'var(--txt)' }}
                  >
                    {episode.carry?.trim() || episode.title || 'Your episode'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    clearJustFinished()
                    navigate('/podcast?talk=1')
                  }}
                  className="on-pastel min-h-[40px] px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5 text-[12px] font-bold flex-shrink-0 transition-transform active:scale-95"
                  style={{
                    background: 'var(--peach)',
                    color: 'var(--ink)',
                    border: '1.5px solid var(--ink)',
                    boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.2)',
                  }}
                >
                  <Mic size={14} aria-hidden />
                  Answer Ana &amp; Cal
                </button>

                <button
                  type="button"
                  onClick={dismiss}
                  aria-label="Dismiss finished episode bar"
                  className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center flex-shrink-0 transition-colors hover:bg-[var(--raised-2)]"
                  style={{ color: 'var(--mut)' }}
                >
                  <X size={16} aria-hidden />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1 px-2 py-1.5">
                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={isPlaying ? 'Pause episode' : 'Play episode'}
                  className="min-w-[40px] min-h-[40px] w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition-transform active:scale-95"
                  style={{
                    background: 'var(--txt)',
                    color: 'var(--brand-bg)',
                  }}
                >
                  {isPlaying ? (
                    <Pause size={16} fill="currentColor" />
                  ) : (
                    <Play size={16} fill="currentColor" className="ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/podcast')}
                  className="min-w-0 flex-1 min-h-[40px] px-1.5 text-left flex flex-col justify-center rounded-lg transition-colors hover:bg-[var(--raised-2)]"
                  aria-label="Open podcast studio"
                >
                  <span
                    className="text-[13px] font-semibold leading-tight truncate block"
                    style={{ color: 'var(--txt)' }}
                  >
                    {episode.title ?? 'Venn Podcast'}
                  </span>
                  <span
                    className="font-mono text-[11px] tabular-nums leading-tight mt-0.5 block"
                    style={{ color: 'var(--mut)' }}
                  >
                    {formatDuration(currentTime)} / {formatDuration(totalDur)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => skipBy(-15)}
                  aria-label="Skip back 15 seconds"
                  className="min-w-[40px] min-h-[40px] rounded-lg flex flex-col items-center justify-center flex-shrink-0 transition-colors hover:bg-[var(--raised-2)]"
                  style={{ color: 'var(--txt)' }}
                >
                  <RotateCcw size={14} aria-hidden />
                  <span className="font-mono text-[11px] leading-none mt-0.5" style={{ color: 'var(--mut)' }}>
                    15
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => skipBy(15)}
                  aria-label="Skip forward 15 seconds"
                  className="min-w-[40px] min-h-[40px] rounded-lg flex flex-col items-center justify-center flex-shrink-0 transition-colors hover:bg-[var(--raised-2)]"
                  style={{ color: 'var(--txt)' }}
                >
                  <RotateCw size={14} aria-hidden />
                  <span className="font-mono text-[11px] leading-none mt-0.5" style={{ color: 'var(--mut)' }}>
                    15
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    pause()
                    navigate('/podcast?talk=1')
                  }}
                  aria-label="Talk back to this episode"
                  className="on-pastel min-w-[40px] min-h-[40px] w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition-transform active:scale-95"
                  style={{
                    background: 'var(--peach)',
                    color: 'var(--ink)',
                    border: '1.5px solid var(--ink)',
                  }}
                >
                  <Mic size={15} aria-hidden />
                </button>

                <button
                  type="button"
                  onClick={dismiss}
                  aria-label="Close mini-player"
                  className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center flex-shrink-0 transition-colors hover:bg-[var(--raised-2)]"
                  style={{ color: 'var(--mut)' }}
                >
                  <X size={16} aria-hidden />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
