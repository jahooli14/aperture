/**
 * Persistent global podcast player store.
 *
 * Holds active episode playback state so navigating off /podcast never kills
 * audio, and persists episodeId, currentTime, listenedIds, and readyEpisodeIds
 * in localStorage across reloads.
 */

import { create } from 'zustand'
import type { VennEpisode } from '../lib/vennPodcast'

export const PLAYBACK_RATES = [1, 1.25, 1.5] as const

const STORAGE_KEY = 'theseus:podcast-player:v1'
const MAX_SAVED_IDS = 100

interface PersistedPodcastState {
  episodeId: string | null
  currentTime: number
  listenedIds: string[]
  readyEpisodeIds: string[]
}

function readPersisted(): PersistedPodcastState {
  const empty: PersistedPodcastState = {
    episodeId: null,
    currentTime: 0,
    listenedIds: [],
    readyEpisodeIds: [],
  }
  try {
    if (typeof localStorage === 'undefined') return empty
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return empty
    const parsed = JSON.parse(raw) as Partial<PersistedPodcastState>
    return {
      episodeId: typeof parsed.episodeId === 'string' ? parsed.episodeId : null,
      currentTime:
        typeof parsed.currentTime === 'number' && Number.isFinite(parsed.currentTime) && parsed.currentTime >= 0
          ? parsed.currentTime
          : 0,
      listenedIds: Array.isArray(parsed.listenedIds)
        ? parsed.listenedIds.filter((x): x is string => typeof x === 'string').slice(0, MAX_SAVED_IDS)
        : [],
      readyEpisodeIds: Array.isArray(parsed.readyEpisodeIds)
        ? parsed.readyEpisodeIds.filter((x): x is string => typeof x === 'string').slice(0, MAX_SAVED_IDS)
        : [],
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
  /** Incremented whenever a caller explicitly requests playback to start. */
  playRequestId: number
  /** Pending seek target (seconds) applied once audio metadata loads. */
  pendingSeek: number | null

  // Persisted fields
  persistedEpisodeId: string | null
  persistedTime: number
  listenedIds: string[]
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
  listenedIds: string[]
  readyEpisodeIds: string[]
}) {
  writePersisted({
    episodeId: state.persistedEpisodeId,
    currentTime: Math.max(0, Math.floor(state.persistedTime)),
    listenedIds: state.listenedIds,
    readyEpisodeIds: state.readyEpisodeIds,
  })
}

export const usePodcastPlayerStore = create<PodcastPlayerState>((set, get) => ({
  episode: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  playbackRate: 1,
  playRequestId: 0,
  pendingSeek: null,

  persistedEpisodeId: initial.episodeId,
  persistedTime: initial.currentTime,
  listenedIds: initial.listenedIds,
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
    let resumeTime = 0
    if (typeof startAt === 'number' && Number.isFinite(startAt)) {
      resumeTime = Math.max(0, startAt)
    } else if (isSame) {
      resumeTime = state.currentTime
    } else if (state.persistedEpisodeId === ep.id && state.persistedTime > 0) {
      resumeTime = knownDur > 0 && state.persistedTime >= knownDur - 3 ? 0 : state.persistedTime
    }

    const nextListened = state.listenedIds.includes(ep.id)
      ? state.listenedIds
      : [ep.id, ...state.listenedIds].slice(0, MAX_SAVED_IDS)

    set({
      episode: ep,
      currentTime: resumeTime,
      duration: knownDur,
      pendingSeek: resumeTime > 0 ? resumeTime : null,
      playRequestId: state.playRequestId + 1,
      persistedEpisodeId: ep.id,
      persistedTime: resumeTime,
      listenedIds: nextListened,
    })
    persistSnapshot({
      persistedEpisodeId: ep.id,
      persistedTime: resumeTime,
      listenedIds: nextListened,
      readyEpisodeIds: state.readyEpisodeIds,
    })

    if (isSame && audioEl) {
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
    if (state.isPlaying) {
      set({ isPlaying: false })
    }
    if (state.episode) {
      persistSnapshot({
        persistedEpisodeId: state.episode.id,
        persistedTime: state.currentTime,
        listenedIds: state.listenedIds,
        readyEpisodeIds: state.readyEpisodeIds,
      })
    }
  },

  togglePlayPause: () => {
    const state = get()
    if (!state.episode) return
    if (audioEl) {
      if (audioEl.paused) {
        audioEl.playbackRate = state.playbackRate
        set({ playRequestId: state.playRequestId + 1 })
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
    set({
      currentTime: clamped,
      pendingSeek: audioEl && Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? null : clamped,
      persistedTime: clamped,
    })
    if (state.episode) {
      persistSnapshot({
        persistedEpisodeId: state.episode.id,
        persistedTime: clamped,
        listenedIds: state.listenedIds,
        readyEpisodeIds: state.readyEpisodeIds,
      })
    }
  },

  skipBy: (deltaSeconds, forEpisode) => {
    const state = get()
    if (forEpisode && state.episode?.id !== forEpisode.id) {
      const base = state.persistedEpisodeId === forEpisode.id ? state.persistedTime : 0
      state.seekTo(base + deltaSeconds, forEpisode)
      return
    }
    const base = audioEl && Number.isFinite(audioEl.currentTime) ? audioEl.currentTime : state.currentTime
    state.seekTo(base + deltaSeconds)
  },

  setPlaybackRate: (rate) => {
    if (audioEl) audioEl.playbackRate = rate
    set({ playbackRate: rate })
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
    if (state.episode) {
      persistSnapshot({
        persistedEpisodeId: state.episode.id,
        persistedTime: state.currentTime,
        listenedIds: state.listenedIds,
        readyEpisodeIds: state.readyEpisodeIds,
      })
    }
    set({
      episode: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      pendingSeek: null,
    })
  },

  markListened: (id) => {
    const state = get()
    if (state.listenedIds.includes(id)) return
    const nextListened = [id, ...state.listenedIds].slice(0, MAX_SAVED_IDS)
    set({ listenedIds: nextListened })
    persistSnapshot({
      persistedEpisodeId: state.persistedEpisodeId,
      persistedTime: state.persistedTime,
      listenedIds: nextListened,
      readyEpisodeIds: state.readyEpisodeIds,
    })
  },

  syncReadyEpisodes: (episodes) => {
    const state = get()
    const readyIds = episodes
      .filter((e) => e.status === 'ready')
      .map((e) => e.id)
      .slice(0, MAX_SAVED_IDS)

    // Keep active episode metadata fresh (e.g. renewed signed URL)
    let nextActive = state.episode
    if (state.episode) {
      const fresh = episodes.find((e) => e.id === state.episode!.id)
      if (fresh) {
        nextActive = { ...state.episode, ...fresh }
      }
    }

    const readyChanged =
      readyIds.length !== state.readyEpisodeIds.length ||
      readyIds.some((id, i) => id !== state.readyEpisodeIds[i])

    if (readyChanged || nextActive !== state.episode) {
      set({
        readyEpisodeIds: readyIds,
        episode: nextActive,
      })
      persistSnapshot({
        persistedEpisodeId: state.persistedEpisodeId,
        persistedTime: state.persistedTime,
        listenedIds: state.listenedIds,
        readyEpisodeIds: readyIds,
      })
    }
  },

  updateEpisodeUrl: (id, url) => {
    const state = get()
    if (state.episode?.id !== id) return
    set({
      episode: { ...state.episode, url },
    })
  },

  removeEpisode: (id) => {
    const state = get()
    const nextReady = state.readyEpisodeIds.filter((x) => x !== id)
    const isActive = state.episode?.id === id
    if (isActive && audioEl) {
      audioEl.pause()
    }
    const nextPersistedId = state.persistedEpisodeId === id ? null : state.persistedEpisodeId
    const nextPersistedTime = state.persistedEpisodeId === id ? 0 : state.persistedTime

    set({
      readyEpisodeIds: nextReady,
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
      listenedIds: state.listenedIds,
      readyEpisodeIds: nextReady,
    })
  },

  _onAudioPlay: () => {
    const state = get()
    const epId = state.episode?.id
    const nextListened =
      epId && !state.listenedIds.includes(epId)
        ? [epId, ...state.listenedIds].slice(0, MAX_SAVED_IDS)
        : state.listenedIds
    set({ isPlaying: true, listenedIds: nextListened })
    if (epId && nextListened !== state.listenedIds) {
      persistSnapshot({
        persistedEpisodeId: epId,
        persistedTime: state.currentTime,
        listenedIds: nextListened,
        readyEpisodeIds: state.readyEpisodeIds,
      })
    }
  },

  _onAudioPause: () => {
    const state = get()
    set({ isPlaying: false })
    if (state.episode) {
      persistSnapshot({
        persistedEpisodeId: state.episode.id,
        persistedTime: state.currentTime,
        listenedIds: state.listenedIds,
        readyEpisodeIds: state.readyEpisodeIds,
      })
    }
  },

  _onAudioEnded: () => {
    const state = get()
    set({ isPlaying: false, currentTime: 0, persistedTime: 0 })
    if (state.episode) {
      persistSnapshot({
        persistedEpisodeId: state.episode.id,
        persistedTime: 0,
        listenedIds: state.listenedIds,
        readyEpisodeIds: state.readyEpisodeIds,
      })
    }
  },

  _onAudioTimeUpdate: (time) => {
    const state = get()
    set({ currentTime: time, persistedTime: time })
    const now = Date.now()
    if (state.episode && now - lastSavedAt >= 2000) {
      lastSavedAt = now
      persistSnapshot({
        persistedEpisodeId: state.episode.id,
        persistedTime: time,
        listenedIds: state.listenedIds,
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
