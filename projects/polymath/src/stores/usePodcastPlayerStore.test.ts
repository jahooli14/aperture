import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { VennEpisode } from '../lib/vennPodcast'
import { registerPodcastAudioElement, usePodcastPlayerStore } from './usePodcastPlayerStore'

function makeEpisode(id: string, seconds = 100): VennEpisode {
  return {
    id,
    mode: 'venn',
    length: 'quick',
    status: 'ready',
    stage: null,
    title: `Episode ${id}`,
    summary: 'Summary',
    threads: [],
    outside_lens: null,
    carry: null,
    project_id: null,
    prompt: null,
    seconds,
    url: `https://example.com/${id}.mp3`,
    audio_expired: false,
    error: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
}

describe('usePodcastPlayerStore', () => {
  beforeEach(() => {
    registerPodcastAudioElement(null)
    usePodcastPlayerStore.setState({
      episode: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      playbackRate: 1,
      playRequestId: 0,
      pendingSeek: null,
      persistedEpisodeId: null,
      persistedTime: 0,
      positions: {},
      listenedIds: [],
      completedIds: [],
      readyEpisodeIds: [],
      latestUnlistened: null,
      justFinishedEpisodeId: null,
    })
  })

  it('preserves per-episode resume positions when switching episodes', () => {
    const epA = makeEpisode('ep-a', 200)
    const epB = makeEpisode('ep-b', 180)
    const store = usePodcastPlayerStore.getState()

    store.playEpisode(epA)
    usePodcastPlayerStore.getState()._onAudioTimeUpdate(64)
    usePodcastPlayerStore.getState().playEpisode(epB)

    let state = usePodcastPlayerStore.getState()
    expect(state.episode?.id).toBe('ep-b')
    expect(state.positions['ep-a']).toBe(64)

    usePodcastPlayerStore.getState()._onAudioTimeUpdate(35)
    usePodcastPlayerStore.getState().playEpisode(epA)

    state = usePodcastPlayerStore.getState()
    expect(state.episode?.id).toBe('ep-a')
    expect(state.currentTime).toBe(64)
    expect(state.positions['ep-b']).toBe(35)
  })

  it('does not mark listened at 0:00 and marks completed/listened at >=85% or ended', () => {
    const ep = makeEpisode('ep-1', 100)
    usePodcastPlayerStore.getState().playEpisode(ep)
    usePodcastPlayerStore.getState()._onAudioPlay()
    usePodcastPlayerStore.getState()._onAudioTimeUpdate(10)

    expect(usePodcastPlayerStore.getState().listenedIds).toEqual([])
    expect(usePodcastPlayerStore.getState().completedIds).toEqual([])

    usePodcastPlayerStore.getState()._onAudioTimeUpdate(86)
    expect(usePodcastPlayerStore.getState().listenedIds).toContain('ep-1')
    expect(usePodcastPlayerStore.getState().completedIds).toContain('ep-1')
  })

  it('marks completed/listened, sets justFinishedEpisodeId, and resets position on ended', () => {
    const ep = makeEpisode('ep-2', 100)
    usePodcastPlayerStore.getState().playEpisode(ep)
    usePodcastPlayerStore.getState()._onAudioTimeUpdate(50)
    usePodcastPlayerStore.getState()._onAudioEnded()

    const state = usePodcastPlayerStore.getState()
    expect(state.isPlaying).toBe(false)
    expect(state.currentTime).toBe(0)
    expect(state.positions['ep-2']).toBeUndefined()
    expect(state.listenedIds).toContain('ep-2')
    expect(state.completedIds).toContain('ep-2')
    expect(state.justFinishedEpisodeId).toBe('ep-2')

    usePodcastPlayerStore.getState().clearJustFinished()
    expect(usePodcastPlayerStore.getState().justFinishedEpisodeId).toBeNull()
  })

  it('avoids double play() by not incrementing playRequestId when reusing loaded audio', () => {
    const playSpy = vi.fn(() => Promise.resolve())
    const fakeAudio = {
      currentSrc: 'https://example.com/ep-1.mp3',
      paused: true,
      playbackRate: 1,
      currentTime: 0,
      duration: 100,
      play: playSpy,
      pause: vi.fn(),
    } as unknown as HTMLAudioElement

    const ep = makeEpisode('ep-1', 100)
    usePodcastPlayerStore.getState().playEpisode(ep)
    const reqAfterSwitch = usePodcastPlayerStore.getState().playRequestId
    expect(reqAfterSwitch).toBe(1)

    registerPodcastAudioElement(fakeAudio)
    usePodcastPlayerStore.getState().togglePlayPause()
    expect(playSpy).toHaveBeenCalledTimes(1)
    expect(usePodcastPlayerStore.getState().playRequestId).toBe(reqAfterSwitch)
  })

  it('tracks latestUnlistened from syncReadyEpisodes and clears it once listened or removed', () => {
    const older: VennEpisode = { ...makeEpisode('ep-old', 180), created_at: '2026-12-18T08:00:00Z' }
    const newer: VennEpisode = { ...makeEpisode('ep-new', 240), created_at: '2026-12-19T09:00:00Z' }
    const expired: VennEpisode = {
      ...makeEpisode('ep-exp', 200),
      created_at: '2026-12-19T10:00:00Z',
      audio_expired: true,
    }
    const alreadyDone: VennEpisode = {
      ...makeEpisode('ep-done', 200),
      created_at: '2026-12-19T11:00:00Z',
    }

    usePodcastPlayerStore.setState({ completedIds: ['ep-done'] })
    usePodcastPlayerStore.getState().syncReadyEpisodes([older, expired, alreadyDone, newer])

    expect(usePodcastPlayerStore.getState().latestUnlistened?.id).toBe('ep-new')

    usePodcastPlayerStore.getState().markListened('ep-new')
    expect(usePodcastPlayerStore.getState().latestUnlistened).toBeNull()

    usePodcastPlayerStore.getState().syncReadyEpisodes([older, newer])
    expect(usePodcastPlayerStore.getState().latestUnlistened?.id).toBe('ep-old')

    usePodcastPlayerStore.getState().removeEpisode('ep-old')
    expect(usePodcastPlayerStore.getState().latestUnlistened).toBeNull()
  })

  it('rehydrates a paused episode on boot when persistedEpisodeId has saved position > 5s', () => {
    const ep = makeEpisode('ep-resume', 240)
    usePodcastPlayerStore.setState({
      episode: null,
      persistedEpisodeId: 'ep-resume',
      persistedTime: 42,
      positions: { 'ep-resume': 42 },
      playRequestId: 0,
    })

    usePodcastPlayerStore.getState().syncReadyEpisodes([ep])

    const state = usePodcastPlayerStore.getState()
    expect(state.episode?.id).toBe('ep-resume')
    expect(state.isPlaying).toBe(false)
    expect(state.playRequestId).toBe(0)
    expect(state.currentTime).toBe(42)
    expect(state.pendingSeek).toBe(42)
  })

  it('does not rehydrate when saved position is 5s or less', () => {
    const ep = makeEpisode('ep-short', 240)
    usePodcastPlayerStore.setState({
      episode: null,
      persistedEpisodeId: 'ep-short',
      persistedTime: 4,
      positions: { 'ep-short': 4 },
    })

    usePodcastPlayerStore.getState().syncReadyEpisodes([ep])

    expect(usePodcastPlayerStore.getState().episode).toBeNull()
  })

  it('preserves preview url and duration across 2.5s brewing polls in syncReadyEpisodes', () => {
    const previewEp: VennEpisode = {
      ...makeEpisode('ep-stream', 22),
      status: 'making',
      stage: 'streaming',
      url: 'https://example.com/ep-stream.preview.mp3?token=1',
      preview_url: 'https://example.com/ep-stream.preview.mp3?token=1',
      preview_seconds: 22,
    }
    usePodcastPlayerStore.getState().playEpisode(previewEp)

    // Simulated 2.5s poll while server is still mastering (fresh.url is null, fresh.seconds is null)
    const polledMaking: VennEpisode = {
      ...previewEp,
      url: null,
      seconds: null,
      preview_url: 'https://example.com/ep-stream.preview.mp3?token=2',
      preview_seconds: 22,
    }
    usePodcastPlayerStore.getState().syncReadyEpisodes([polledMaking])

    const state = usePodcastPlayerStore.getState()
    expect(state.episode?.status).toBe('making')
    expect(state.episode?.url).toBe('https://example.com/ep-stream.preview.mp3?token=1')
    expect(state.episode?.seconds).toBe(22)
  })

  it('does not mark a brewing preview completed/listened or reset position when preview ends', () => {
    const previewEp: VennEpisode = {
      ...makeEpisode('ep-preview-end', 22),
      status: 'making',
      stage: 'streaming',
      url: 'https://example.com/ep-preview-end.preview.mp3',
      preview_url: 'https://example.com/ep-preview-end.preview.mp3',
      preview_seconds: 22,
    }
    usePodcastPlayerStore.getState().playEpisode(previewEp)
    usePodcastPlayerStore.setState({ duration: 22 })
    usePodcastPlayerStore.getState()._onAudioTimeUpdate(20) // > 85% of 22s preview

    let state = usePodcastPlayerStore.getState()
    expect(state.completedIds).not.toContain('ep-preview-end')
    expect(state.listenedIds).not.toContain('ep-preview-end')

    usePodcastPlayerStore.getState()._onAudioEnded()
    state = usePodcastPlayerStore.getState()
    expect(state.isPlaying).toBe(false)
    expect(state.currentTime).toBe(22)
    expect(state.justFinishedEpisodeId).toBeNull()
    expect(state.completedIds).not.toContain('ep-preview-end')
    expect(state.listenedIds).not.toContain('ep-preview-end')
  })
})
