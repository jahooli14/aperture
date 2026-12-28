/**
 * Persistent global podcast player store.
 *
 * Holds active episode playback state so navigating off /podcast never kills
 * audio, and persists playbackRate, per-episode resume positions, completedIds,
 * listenedIds, and readyEpisodeIds in localStorage across reloads.
 */

import { create } from 'zustand'
import type { VennEpisode } from '../lib/vennPodcast'

export const PLAYBACK_RATES = [1, 1.25, 1.5] as const

const STORAGE_KEY = 'theseus:podcast-player:v1'
const MAX_SAVED_IDS = 100
const COMPLETED_THRESHOLD = 0.85

interface PersistedPodcastState {
  episodeId: string | null
  currentTime: number
  playbackRate: number
  positions: Record<string, number>
  listenedIds: string[]
  completedIds: string[]
  readyEpisodeIds: string[]
}

function normalizeRate(raw: unknown): number {
  if (typeof raw === 'number' && (PLAYBACK_RATES as readonly number[]).includes(raw)) {
    return raw
  }
  return 1
}

function trimPositions(positions: Record<string, number>): Record<string, number> {
  const entries = Object.entries(positions).filter(
    ([k, v]) => typeof k === 'string' && typeof v === 'number' && Number.isFinite(v) && v > 0,
  )
  if (entries.length <= MAX_SAVED_IDS) {
    return Object.fromEntries(entries.map(([k, v]) => [k, Math.floor(v)]))
  }
  return Object.fromEntries(entries.slice(-MAX_SAVED_IDS).map(([k, v]) => [k, Math.floor(v)]))
}

function setPosition(positions: Record<string, number>, id: string, seconds: number): Record<string, number> {
  const floored = Math.max(0, Math.floor(seconds))
  const next = { ...positions }
  if (floored <= 0) {
    delete next[id]
  } else {
    // Re-insert so most recently touched stays at the tail when trimming
    delete next[id]
    next[id] = floored
  }
  return trimPositions(next)
}

function readPersisted(): PersistedPodcastState {
  const empty: PersistedPodcastState = {
    episodeId: null,
    currentTime: 0,
    playbackRate: 1,
    positions: {},
    listenedIds: [],
    completedIds: [],
    readyEpisodeIds: [],
  }
  try {
    if (typeof localStorage === 'undefined') return empty
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return empty
    const parsed = JSON.parse(raw) as Partial<PersistedPodcastState>
    const episodeId = typeof parsed.episodeId === 'string' ? parsed.episodeId : null
    const currentTime =
      typeof parsed.currentTime === 'number' && Number.isFinite(parsed.currentTime) && parsed.currentTime >= 0
        ? parsed.currentTime
        : 0
    const rawPositions: Record<string, number> = {}
    if (parsed.positions && typeof parsed.positions === 'object') {
      for (const [k, v] of Object.entries(parsed.positions)) {
        if (typeof k === 'string' && typeof v === 'number' && Number.isFinite(v) && v > 0) {
          rawPositions[k] = Math.floor(v)
        }
      }
    }
    // Migrate legacy single episodeId/currentTime into positions map
    if (episodeId && currentTime > 0 && rawPositions[episodeId] === undefined) {
      rawPositions[episodeId] = Math.floor(currentTime)
    }
    const listenedIds = Array.isArray(parsed.listenedIds)
      ? parsed.listenedIds.filter((x): x is string => typeof x === 'string').slice(0, MAX_SAVED_IDS)
      : []
    const completedIds = Array.isArray(parsed.completedIds)
      ? parsed.completedIds.filter((x): x is string => typeof x === 'string').slice(0, MAX_SAVED_IDS)
      : []
    const readyEpisodeIds = Array.isArray(parsed.readyEpisodeIds)
      ? parsed.readyEpisodeIds.filter((x): x is string => typeof x === 'string').slice(0, MAX_SAVED_IDS)
      : []
    return {
      episodeId,
      currentTime,
      playbackRate: normalizeRate(parsed.playbackRate),
      positions: trimPositions(rawPositions),
      listenedIds,
      completedIds,
      readyEpisodeIds,
    }
  } catch {
    return empty
  }
}

function writePersisted(next: PersistedPodcastState): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Ignore quota / private-mode storage errors
  }
}

let audioEl: HTMLAudioElement | null = null
let lastSavedAt = 0

export function registerPodcastAudioElement(el: HTMLAudioElement | null): void {
  audioEl = el
}

export function getPodcastAudioElement(): HTMLAudioElement | null {
  return audioEl
}

interface PodcastPlayerState {
  episode: VennEpisode | null
  isPlaying: boolean
  currentTime: number
  duration: number
  playbackRate: number
  /** Incremented whenever GlobalPodcastPlayer needs to start playback once src binds. */
  playRequestId: number
  /** Pending seek target (seconds) applied once audio metadata loads. */
  pendingSeek: number | null
  /** Newest ready, non-expired episode with audio not yet listened/completed. */
  latestUnlistened: VennEpisode | null
  /** Set when an episode naturally finishes playing so the mini-player can invite a Talk Back reply. */
  justFinishedEpisodeId: string | null

  // Persisted fields
  persistedEpisodeId: string | null
  persistedTime: number
  positions: Record<string, number>
  listenedIds: string[]
  completedIds: string[]
  readyEpisodeIds: string[]

  // Actions
  toggleEpisode: (ep: VennEpisode) => void
  playEpisode: (ep: VennEpisode, startAt?: number) => void
  pause: () => void
  togglePlayPause: () => void
  seekTo: (seconds: number, forEpisode?: VennEpisode) => void
  skipBy: (deltaSeconds: number, forEpisode?: VennEpisode) => void
  setPlaybackRate: (rate: number) => void
  cyclePlaybackRate: () => void
  dismiss: () => void
  clearJustFinished: () => void
  markListened: (id: string) => void
  syncReadyEpisodes: (episodes: VennEpisode[]) => void
  updateEpisodeUrl: (id: string, url: string) => void
  removeEpisode: (id: string) => void

  // Internal audio event callbacks (called by GlobalPodcastPlayer)
  _onAudioPlay: () => void
  _onAudioPause: () => void
  _onAudioEnded: () => void
  _onAudioTimeUpdate: (time: number) => void
  _onAudioLoadedMetadata: (duration: number) => void
  _clearPendingSeek: () => void
}

const initial = readPersisted()

function persistSnapshot(state: {
  persistedEpisodeId: string | null
  persistedTime: number
  playbackRate: number
  positions: Record<string, number>
  listenedIds: string[]
  completedIds: string[]
  readyEpisodeIds: string[]
}) {
  writePersisted({
    episodeId: state.persistedEpisodeId,
    currentTime: Math.max(0, Math.floor(state.persistedTime)),
    playbackRate: state.playbackRate,
    positions: state.positions,
    listenedIds: state.listenedIds,
    completedIds: state.completedIds,
    readyEpisodeIds: state.readyEpisodeIds,
  })
}

export const usePodcastPlayerStore = create<PodcastPlayerState>((set, get) => ({
  episode: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  playbackRate: initial.playbackRate,
  playRequestId: 0,
  pendingSeek: null,
  latestUnlistened: null,
  justFinishedEpisodeId: null,

  persistedEpisodeId: initial.episodeId,
  persistedTime: initial.currentTime,
  positions: initial.positions,
  listenedIds: initial.listenedIds,
  completedIds: initial.completedIds,
  readyEpisodeIds: initial.readyEpisodeIds,

  toggleEpisode: (ep) => {
    const state = get()
    if (state.episode?.id === ep.id) {
      state.togglePlayPause()
      return
    }
    state.playEpisode(ep)
  },

  playEpisode: (ep, startAt) => {
    const state = get()
    const isSame = state.episode?.id === ep.id
    const knownDur = ep.seconds ?? (isSame ? state.duration : 0)

    // Save the outgoing episode's resume position before switching
    let nextPositions = state.positions
    if (state.episode && !isSame && state.currentTime > 0) {
      nextPositions = setPosition(nextPositions, state.episode.id, state.currentTime)
    }

    const savedForTarget = nextPositions[ep.id] ?? (state.persistedEpisodeId === ep.id ? state.persistedTime : 0)
    let resumeTime = 0
    if (typeof startAt === 'number' && Number.isFinite(startAt)) {
      resumeTime = Math.max(0, startAt)
    } else if (isSame) {
      resumeTime = state.currentTime
    } else if (savedForTarget > 0) {
      resumeTime = knownDur > 0 && savedForTarget >= knownDur - 3 ? 0 : savedForTarget
    }

    nextPositions = setPosition(nextPositions, ep.id, resumeTime)

    // If reusing the already-loaded <audio> element, play directly inside the
    // user gesture so iOS Safari allows it and avoid a second play() in the effect.
    const canPlayDirectly = isSame && Boolean(audioEl && audioEl.currentSrc)

    set({
      episode: ep,
      currentTime: resumeTime,
      duration: knownDur,
      pendingSeek: !canPlayDirectly && resumeTime > 0 ? resumeTime : null,
      playRequestId: canPlayDirectly ? state.playRequestId : state.playRequestId + 1,
      persistedEpisodeId: ep.id,
      persistedTime: resumeTime,
      positions: nextPositions,
      justFinishedEpisodeId: null,
    })
    persistSnapshot({
      persistedEpisodeId: ep.id,
      persistedTime: resumeTime,
      playbackRate: state.playbackRate,
      positions: nextPositions,
      listenedIds: state.listenedIds,
      completedIds: state.completedIds,
      readyEpisodeIds: state.readyEpisodeIds,
    })

    if (canPlayDirectly && audioEl) {
      audioEl.playbackRate = state.playbackRate
      if (typeof startAt === 'number' && Number.isFinite(startAt)) {
        audioEl.currentTime = resumeTime
      }
      void audioEl.play().catch(() => {})
    }
  },

  pause: () => {
    if (audioEl && !audioEl.paused) {
      audioEl.pause()
    }
    const state = get()
    let nextPositions = state.positions
    if (state.episode) {
      nextPositions = setPosition(nextPositions, state.episode.id, state.currentTime)
    }
    set({
      ...(state.isPlaying ? { isPlaying: false } : {}),
      positions: nextPositions,
    })
    if (state.episode) {
      persistSnapshot({
        persistedEpisodeId: state.episode.id,
        persistedTime: state.currentTime,
        playbackRate: state.playbackRate,
        positions: nextPositions,
        listenedIds: state.listenedIds,
        completedIds: state.completedIds,
        readyEpisodeIds: state.readyEpisodeIds,
      })
    }
  },

  togglePlayPause: () => {
    const state = get()
    if (!state.episode) return
    if (audioEl && audioEl.currentSrc) {
      if (audioEl.paused) {
        audioEl.playbackRate = state.playbackRate
        void audioEl.play().catch(() => {})
      } else {
        audioEl.pause()
      }
    } else {
      set({ playRequestId: state.playRequestId + 1 })
    }
  },

  seekTo: (seconds, forEpisode) => {
    const state = get()
    if (forEpisode && state.episode?.id !== forEpisode.id) {
      const total = forEpisode.seconds ?? 0
      const clamped = Math.max(0, total > 0 ? Math.min(total, seconds) : seconds)
      state.playEpisode(forEpisode, clamped)
      return
    }
    const total =
      (audioEl && Number.isFinite(audioEl.duration) && audioEl.duration > 0
        ? audioEl.duration
        : state.duration) || 0
    const clamped = Math.max(0, total > 0 ? Math.min(total, seconds) : seconds)
    if (audioEl && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
      audioEl.currentTime = clamped
    }
    const nextPositions = state.episode
      ? setPosition(state.positions, state.episode.id, clamped)
      : state.positions
    set({
      currentTime: clamped,
      pendingSeek: audioEl && Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? null : clamped,
      persistedTime: clamped,
      positions: nextPositions,
    })
    if (state.episode) {
      persistSnapshot({
        persistedEpisodeId: state.episode.id,
        persistedTime: clamped,
        playbackRate: state.playbackRate,
        positions: nextPositions,
        listenedIds: state.listenedIds,
        completedIds: state.completedIds,
        readyEpisodeIds: state.readyEpisodeIds,
      })
    }
  },

  skipBy: (deltaSeconds, forEpisode) => {
    const state = get()
    if (forEpisode && state.episode?.id !== forEpisode.id) {
      const base =
        state.positions[forEpisode.id] ??
        (state.persistedEpisodeId === forEpisode.id ? state.persistedTime : 0)
      state.seekTo(base + deltaSeconds, forEpisode)
      return
    }
    const base = audioEl && Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : state.currentTime
    state.seekTo(base + deltaSeconds)
  },

  setPlaybackRate: (rate) => {
    const valid = normalizeRate(rate)
    if (audioEl) audioEl.playbackRate = valid
    const state = get()
    set({ playbackRate: valid })
    persistSnapshot({
      persistedEpisodeId: state.persistedEpisodeId,
      persistedTime: state.persistedTime,
      playbackRate: valid,
      positions: state.positions,
      listenedIds: state.listenedIds,
      completedIds: state.completedIds,
      readyEpisodeIds: state.readyEpisodeIds,
    })
  },

  cyclePlaybackRate: () => {
    const current = get().playbackRate
    const idx = PLAYBACK_RATES.findIndex((r) => r === current)
    const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length]
    get().setPlaybackRate(next)
  },

  dismiss: () => {
    if (audioEl) {
      audioEl.pause()
    }
    const state = get()
    const nextPositions = state.episode
      ? setPosition(state.positions, state.episode.id, state.currentTime)
      : state.positions
    if (state.episode) {
      persistSnapshot({
        persistedEpisodeId: state.episode.id,
        persistedTime: state.currentTime,
        playbackRate: state.playbackRate,
        positions: nextPositions,
        listenedIds: state.listenedIds,
        completedIds: state.completedIds,
        readyEpisodeIds: state.readyEpisodeIds,
      })
    }
    set({
      episode: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      pendingSeek: null,
      justFinishedEpisodeId: null,
      positions: nextPositions,
    })
  },

  clearJustFinished: () => {
    if (get().justFinishedEpisodeId !== null) {
      set({ justFinishedEpisodeId: null })
    }
  },

  markListened: (id) => {
    const state = get()
    const nextListened = state.listenedIds.includes(id)
      ? state.listenedIds
      : [id, ...state.listenedIds].slice(0, MAX_SAVED_IDS)
    const nextCompleted = state.completedIds.includes(id)
      ? state.completedIds
      : [id, ...state.completedIds].slice(0, MAX_SAVED_IDS)
    if (nextListened === state.listenedIds && nextCompleted === state.completedIds) return
    set({
      listenedIds: nextListened,
      completedIds: nextCompleted,
      ...(state.latestUnlistened?.id === id ? { latestUnlistened: null } : {}),
    })
    persistSnapshot({
      persistedEpisodeId: state.persistedEpisodeId,
      persistedTime: state.persistedTime,
      playbackRate: state.playbackRate,
      positions: state.positions,
      listenedIds: nextListened,
      completedIds: nextCompleted,
      readyEpisodeIds: state.readyEpisodeIds,
    })
  },

  syncReadyEpisodes: (episodes) => {
    const state = get()
    const readyIds = episodes
      .filter((e) => e.status === 'ready')
      .map((e) => e.id)
      .slice(0, MAX_SAVED_IDS)

    // Newest ready, non-expired episode with audio that hasn't been listened/completed yet
    const unlistenedCandidates = episodes.filter(
      (e) =>
        e.status === 'ready' &&
        Boolean(e.url) &&
        !e.audio_expired &&
        !state.completedIds.includes(e.id) &&
        !state.listenedIds.includes(e.id),
    )
    const nextLatest =
      unlistenedCandidates.length > 0
        ? [...unlistenedCandidates].sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0))[0]
        : null

    // Keep active episode metadata fresh (e.g. renewed signed URL)
    let nextActive = state.episode
    let nextCurrentTime = state.currentTime
    let nextDuration = state.duration
    let nextPendingSeek = state.pendingSeek
    let rehydrated = false

    if (state.episode) {
      const fresh = episodes.find((e) => e.id === state.episode!.id)
      if (fresh) {
        if (fresh.status === 'making' && state.episode.status === 'making') {
          nextActive = {
            ...state.episode,
            ...fresh,
            url: state.episode.url ?? fresh.preview_url ?? null,
            seconds: fresh.preview_seconds ?? state.episode.seconds,
          }
        } else {
          nextActive = { ...state.episode, ...fresh }
        }
      }
    } else if (state.persistedEpisodeId) {
      // Rehydrate paused active episode across reloads when a resume position > 5s exists
      const match = episodes.find(
        (e) =>
          e.id === state.persistedEpisodeId &&
          e.status === 'ready' &&
          Boolean(e.url) &&
          !e.audio_expired,
      )
      if (match) {
        const savedPos = state.positions[match.id] ?? state.persistedTime ?? 0
        const dur = match.seconds ?? 0
        if (savedPos > 5 && (dur <= 0 || savedPos < dur - 3)) {
          nextActive = match
          nextCurrentTime = savedPos
          nextDuration = dur
          nextPendingSeek = savedPos
          rehydrated = true
        }
      }
    }

    const readyChanged =
      readyIds.length !== state.readyEpisodeIds.length ||
      readyIds.some((id, i) => id !== state.readyEpisodeIds[i])
    const latestChanged =
      nextLatest?.id !== state.latestUnlistened?.id ||
      nextLatest?.url !== state.latestUnlistened?.url

    if (readyChanged || nextActive !== state.episode || latestChanged || rehydrated) {
      set({
        readyEpisodeIds: readyIds,
        episode: nextActive,
        latestUnlistened: nextLatest,
        ...(rehydrated
          ? {
              currentTime: nextCurrentTime,
              duration: nextDuration,
              pendingSeek: nextPendingSeek,
            }
          : {}),
      })
      if (readyChanged) {
        persistSnapshot({
          persistedEpisodeId: state.persistedEpisodeId,
          persistedTime: state.persistedTime,
          playbackRate: state.playbackRate,
          positions: state.positions,
          listenedIds: state.listenedIds,
          completedIds: state.completedIds,
          readyEpisodeIds: readyIds,
        })
      }
    }
  },

  updateEpisodeUrl: (id, url) => {
    const state = get()
    const activeMatch = state.episode?.id === id
    const latestMatch = state.latestUnlistened?.id === id
    if (!activeMatch && !latestMatch) return
    set({
      ...(activeMatch && state.episode ? { episode: { ...state.episode, url } } : {}),
      ...(latestMatch && state.latestUnlistened ? { latestUnlistened: { ...state.latestUnlistened, url } } : {}),
    })
  },

  removeEpisode: (id) => {
    const state = get()
    const nextReady = state.readyEpisodeIds.filter((x) => x !== id)
    const nextPositions = setPosition(state.positions, id, 0)
    const isActive = state.episode?.id === id
    if (isActive && audioEl) {
      audioEl.pause()
    }
    const nextPersistedId = state.persistedEpisodeId === id ? null : state.persistedEpisodeId
    const nextPersistedTime = state.persistedEpisodeId === id ? 0 : state.persistedTime

    set({
      readyEpisodeIds: nextReady,
      positions: nextPositions,
      ...(state.latestUnlistened?.id === id ? { latestUnlistened: null } : {}),
      ...(state.justFinishedEpisodeId === id ? { justFinishedEpisodeId: null } : {}),
      ...(isActive
        ? {
            episode: null,
            isPlaying: false,
            currentTime: 0,
            duration: 0,
            pendingSeek: null,
          }
        : {}),
      persistedEpisodeId: nextPersistedId,
      persistedTime: nextPersistedTime,
    })
    persistSnapshot({
      persistedEpisodeId: nextPersistedId,
      persistedTime: nextPersistedTime,
      playbackRate: state.playbackRate,
      positions: nextPositions,
      listenedIds: state.listenedIds,
      completedIds: state.completedIds,
      readyEpisodeIds: nextReady,
    })
  },

  _onAudioPlay: () => {
    set({ isPlaying: true, justFinishedEpisodeId: null })
  },

  _onAudioPause: () => {
    const state = get()
    const nextPositions = state.episode
      ? setPosition(state.positions, state.episode.id, state.currentTime)
      : state.positions
    set({ isPlaying: false, positions: nextPositions })
    if (state.episode) {
      persistSnapshot({
        persistedEpisodeId: state.episode.id,
        persistedTime: state.currentTime,
        playbackRate: state.playbackRate,
        positions: nextPositions,
        listenedIds: state.listenedIds,
        completedIds: state.completedIds,
        readyEpisodeIds: state.readyEpisodeIds,
      })
    }
  },

  _onAudioEnded: () => {
    const state = get()
    const epId = state.episode?.id
    // If a Chunk-0 preview ends while the full episode is still mastering, hold position at the
    // preview boundary (never mark completed or reset to 0) so handoff to `ready` continues seamlessly.
    if (state.episode?.status === 'making') {
      const holdAt = state.duration || state.episode.preview_seconds || state.currentTime
      set({
        isPlaying: false,
        currentTime: holdAt,
        persistedTime: holdAt,
      })
      return
    }
    const nextPositions = epId ? setPosition(state.positions, epId, 0) : state.positions
    const nextCompleted =
      epId && !state.completedIds.includes(epId)
        ? [epId, ...state.completedIds].slice(0, MAX_SAVED_IDS)
        : state.completedIds
    const nextListened =
      epId && !state.listenedIds.includes(epId)
        ? [epId, ...state.listenedIds].slice(0, MAX_SAVED_IDS)
        : state.listenedIds
    set({
      isPlaying: false,
      currentTime: 0,
      persistedTime: 0,
      positions: nextPositions,
      completedIds: nextCompleted,
      listenedIds: nextListened,
      justFinishedEpisodeId: epId ?? null,
      ...(epId && state.latestUnlistened?.id === epId ? { latestUnlistened: null } : {}),
    })
    if (epId) {
      persistSnapshot({
        persistedEpisodeId: epId,
        persistedTime: 0,
        playbackRate: state.playbackRate,
        positions: nextPositions,
        listenedIds: nextListened,
        completedIds: nextCompleted,
        readyEpisodeIds: state.readyEpisodeIds,
      })
    }
  },

  _onAudioTimeUpdate: (time) => {
    const state = get()
    const epId = state.episode?.id
    const isMakingPreview = state.episode?.status === 'making'
    const totalDur = state.duration || state.episode?.seconds || 0
    const crossedThreshold = Boolean(!isMakingPreview && epId && totalDur > 0 && time / totalDur >= COMPLETED_THRESHOLD)

    const nextCompleted =
      crossedThreshold && epId && !state.completedIds.includes(epId)
        ? [epId, ...state.completedIds].slice(0, MAX_SAVED_IDS)
        : state.completedIds
    const nextListened =
      crossedThreshold && epId && !state.listenedIds.includes(epId)
        ? [epId, ...state.listenedIds].slice(0, MAX_SAVED_IDS)
        : state.listenedIds
    const completionChanged = nextCompleted !== state.completedIds || nextListened !== state.listenedIds

    const now = Date.now()
    const shouldPersist = Boolean(epId && (completionChanged || now - lastSavedAt >= 2000))
    const nextPositions = shouldPersist && epId ? setPosition(state.positions, epId, time) : state.positions

    set({
      currentTime: time,
      persistedTime: time,
      ...(completionChanged
        ? {
            completedIds: nextCompleted,
            listenedIds: nextListened,
            ...(epId && state.latestUnlistened?.id === epId ? { latestUnlistened: null } : {}),
          }
        : {}),
      ...(shouldPersist ? { positions: nextPositions } : {}),
    })

    if (shouldPersist && epId) {
      lastSavedAt = now
      persistSnapshot({
        persistedEpisodeId: epId,
        persistedTime: time,
        playbackRate: state.playbackRate,
        positions: nextPositions,
        listenedIds: nextListened,
        completedIds: nextCompleted,
        readyEpisodeIds: state.readyEpisodeIds,
      })
    }
  },

  _onAudioLoadedMetadata: (duration) => {
    if (Number.isFinite(duration) && duration > 0) {
      set({ duration })
    }
  },

  _clearPendingSeek: () => {
    set({ pendingSeek: null })
  },
}))
