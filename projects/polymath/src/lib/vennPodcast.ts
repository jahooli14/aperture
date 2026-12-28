/**
 * Client helpers + offline audio cache for the Venn Podcast Studio.
 */

import { api } from './apiClient'

export type VennMode = 'venn' | 'project' | 'weekly' | 'custom'
export type VennLength = 'quick' | 'deep'
export type VennStatus = 'making' | 'ready' | 'failed'

export interface VennTranscriptTurn {
  who?: string
  speaker?: string
  line: string
  start_sec?: number
}

export interface EpisodeSource {
  title: string
  url: string
  stance?: string
}

export interface VennEpisode {
  id: string
  mode: VennMode
  length: VennLength
  status: VennStatus
  stage: string | null
  title: string | null
  summary: string | null
  threads: string[]
  outside_lens: string | null
  carry: string | null
  project_id: string | null
  prompt: string | null
  seconds: number | null
  url: string | null
  preview_url?: string | null
  preview_seconds?: number | null
  sources?: EpisodeSource[]
  audio_expired: boolean
  error: string | null
  script?: { turns?: VennTranscriptTurn[] } | null
  created_at: string
  updated_at: string
}

const BASE = 'utilities?resource=venn-podcast'
const CACHE_NAME = 'venn-episodes-v1'
const ACTIVE_JOB_KEY = 'aperture:venn-podcast:making'

/** A making mark older than this is a run that died while nobody watched. */
const MAKING_MARK_MS = 5 * 60_000

export function setActiveMakingId(id: string | null): void {
  try {
    if (id) localStorage.setItem(ACTIVE_JOB_KEY, JSON.stringify({ id, at: Date.now() }))
    else localStorage.removeItem(ACTIVE_JOB_KEY)
    window.dispatchEvent(new Event('venn-making'))
  } catch { /* ignore storage errors */ }
}

export function getActiveMakingId(): string | null {
  try {
    const raw = localStorage.getItem(ACTIVE_JOB_KEY)
    if (!raw) return null
    const mark = JSON.parse(raw) as { id?: string; at?: number }
    if (!mark.id || !mark.at || Date.now() - mark.at > MAKING_MARK_MS) return null
    return mark.id
  } catch {
    return null
  }
}

let cachedEpisodesRes: { available: boolean; episodes: VennEpisode[]; fetchedAt: number } | null = null

export function getCachedVennEpisodes(): { available: boolean; episodes: VennEpisode[] } | null {
  if (!cachedEpisodesRes) return null
  return { available: cachedEpisodesRes.available, episodes: cachedEpisodesRes.episodes }
}

export async function listVennEpisodes(): Promise<{ available: boolean; episodes: VennEpisode[] }> {
  const res = await api.get(BASE, { fresh: true }) as { available?: boolean; episodes?: VennEpisode[] }
  const out = {
    available: res?.available !== false,
    episodes: Array.isArray(res?.episodes) ? res.episodes : [],
  }
  cachedEpisodesRes = { ...out, fetchedAt: Date.now() }
  return out
}

export async function getVennEpisode(id: string): Promise<{ available: boolean; episode: VennEpisode | null }> {
  const res = await api.get(`${BASE}&id=${encodeURIComponent(id)}`) as { available?: boolean; episode?: VennEpisode | null }
  return {
    available: res?.available !== false,
    episode: res?.episode ?? null,
  }
}

export async function createVennEpisode(payload: {
  mode: VennMode
  length: VennLength
  project_id?: string | null
  project_ids?: string[]
  prompt?: string | null
}): Promise<{ available: boolean; already_making?: boolean; episode: VennEpisode | null; error?: string }> {
  const res = await api.post(BASE, payload, { timeout: 250_000 }) as {
    available?: boolean
    already_making?: boolean
    episode?: VennEpisode | null
    error?: string
  }
  return {
    available: res?.available !== false,
    already_making: res?.already_making,
    episode: res?.episode ?? null,
    error: res?.error,
  }
}

export async function deleteVennEpisode(id: string): Promise<void> {
  await api.delete(`${BASE}&id=${encodeURIComponent(id)}`)
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(CACHE_NAME)
      await cache.delete(audioCacheRequest(id))
    } catch { /* ignore */ }
  }
}

function audioCacheRequest(id: string): Request {
  return new Request(`/__venn-episode-cache/${encodeURIComponent(id)}/audio`)
}

export async function readCachedVennAudio(id: string): Promise<string | null> {
  if (typeof caches === 'undefined') return null
  try {
    const cache = await caches.open(CACHE_NAME)
    const hit = await cache.match(audioCacheRequest(id))
    if (!hit) return null
    return URL.createObjectURL(await hit.blob())
  } catch {
    return null
  }
}

export async function cacheVennAudio(id: string, url: string): Promise<string | null> {
  if (typeof caches === 'undefined') return null
  try {
    const cache = await caches.open(CACHE_NAME)
    const existing = await cache.match(audioCacheRequest(id))
    if (existing) return URL.createObjectURL(await existing.blob())
    const res = await fetch(url)
    if (!res.ok) return null
    await cache.put(audioCacheRequest(id), res.clone())
    return URL.createObjectURL(await res.blob())
  } catch {
    return null
  }
}

export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '0:00'
  const total = Math.floor(seconds)
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export const MODE_LABELS: Record<VennMode, { label: string; short: string; blurb: string }> = {
  venn: {
    label: 'Middle of my Venn',
    short: 'Middle of Venn',
    blurb: 'A thread across your projects, notes and taste, told so anyone could follow.',
  },
  project: {
    label: 'Unstick a project',
    short: 'Unstick',
    blurb: 'One project, the snag in it, and what someone from another field would do.',
  },
  weekly: {
    label: 'This week',
    short: 'Weekly',
    blurb: 'The last two weeks: the question you kept circling, without knowing it.',
  },
  custom: {
    label: 'Custom collision',
    short: 'Custom',
    blurb: 'Pick 2–3 projects or type a line — Ana & Cal will collide them.',
  },
}
