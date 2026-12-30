/**
 * Tactile Dictaphone player for a finished Venn Podcast episode.
 * Connected to the global persistent audio store so playback survives
 * navigation. Includes two-row mobile transport (-15s, peach Play/Pause, +15s,
 * speed pill, Clip), 32-bar pointer-drag & keyboard scrubbable waveform,
 * chunk-synced interactive transcript, desktop MP3 download, 2-tap delete,
 * project update loop, and 1-tap Talk Back.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  FileText,
  Headphones,
  Loader2,
  Mic,
  Pause,
  PenLine,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Share2,
  Trash2,
} from 'lucide-react'
import {
  formatDuration,
  readCachedVennAudio,
  type VennEpisode,
  type VennTranscriptTurn,
} from '../../lib/vennPodcast'
import { useMemoryStore } from '../../stores/useMemoryStore'
import { useProjectStore } from '../../stores/useProjectStore'
import { usePodcastPlayerStore } from '../../stores/usePodcastPlayerStore'
import { api } from '../../lib/apiClient'
import { useToast } from '../ui/toast'
import { InFieldMic } from '../VoiceInput'
import { UpdateSheet } from '../projects/UpdateSheet'
import { MakeFirstBitSheet } from '../made/MakeFirstBitSheet'
import { WalkPlayerOverlay } from './WalkPlayerOverlay'

const BAR_COUNT = 32
const LOGGED_STORAGE_PREFIX = 'theseus:podcast-logged:'

type TimedTurn = VennTranscriptTurn & { start_sec?: number }

function makeBars(seed: string): number[] {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const bars: number[] = []
  for (let i = 0; i < BAR_COUNT; i++) {
    h ^= i + 17
    h = Math.imul(h, 16777619)
    const raw = (h >>> 0) % 100
    const wave = 0.25 + 0.75 * Math.sin(((i + 0.5) / BAR_COUNT) * Math.PI)
    bars.push(Math.max(18, Math.min(96, Math.round((28 + (raw % 68)) * (0.65 + 0.35 * wave)))))
  }
  return bars
}

function relativeDate(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days}d ago`
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function speakerName(turn: TimedTurn): string {
  return turn.speaker?.trim() || turn.who?.trim() || 'Host'
}

function computeTurnStarts(turns: TimedTurn[], totalDur: number): number[] {
  if (!turns.length) return []
  const hasExplicit = turns.some(
    t => typeof t.start_sec === 'number' && Number.isFinite(t.start_sec) && t.start_sec >= 0,
  )
  if (hasExplicit) {
    let last = 0
    return turns.map(t => {
      if (typeof t.start_sec === 'number' && Number.isFinite(t.start_sec) && t.start_sec >= 0) {
        last = t.start_sec
        return t.start_sec
      }
      return last
    })
  }
  // Backwards-compatible word-proportion fallback for older episodes without start_sec
  const weights = turns.map(t => Math.max(1, t.line.trim().split(/\s+/).filter(Boolean).length))
  const totalWords = weights.reduce((a, b) => a + b, 0)
  let acc = 0
  return weights.map(w => {
    const start = totalDur > 0 && totalWords > 0 ? (acc / totalWords) * totalDur : 0
    acc += w
    return start
  })
}

function readLoggedFlag(episodeId: string): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(`${LOGGED_STORAGE_PREFIX}${episodeId}`) === '1'
  } catch {
    return false
  }
}

function writeLoggedFlag(episodeId: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${LOGGED_STORAGE_PREFIX}${episodeId}`, '1')
    }
  } catch {
    // Ignore storage errors
  }
}

export function VennEpisodePlayer({
  episode,
  onDelete,
  defaultExpanded = false,
  focused = false,
  isLatest = false,
  nextUnlistened,
  onFollowUp,
  busyMaking = false,
}: {
  episode: VennEpisode
  onDelete?: (id: string) => void
  defaultExpanded?: boolean
  focused?: boolean
  isLatest?: boolean
  nextUnlistened?: VennEpisode | null
  onFollowUp?: () => void
  busyMaking?: boolean
}) {
  const { addToast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const activeEpisode = usePodcastPlayerStore(s => s.episode)
  const storeIsPlaying = usePodcastPlayerStore(s => s.isPlaying)
  const storeCurrentTime = usePodcastPlayerStore(s => s.currentTime)
  const storeDuration = usePodcastPlayerStore(s => s.duration)
  const playbackRate = usePodcastPlayerStore(s => s.playbackRate)
  const persistedEpisodeId = usePodcastPlayerStore(s => s.persistedEpisodeId)
  const persistedTime = usePodcastPlayerStore(s => s.persistedTime)
  const positions = usePodcastPlayerStore(s => s.positions)
  const listenedIds = usePodcastPlayerStore(s => s.listenedIds)
  const completedIds = usePodcastPlayerStore(s => s.completedIds)
  const latestUnlistened = usePodcastPlayerStore(s => s.latestUnlistened)
  const toggleEpisode = usePodcastPlayerStore(s => s.toggleEpisode)
  const seekTo = usePodcastPlayerStore(s => s.seekTo)
  const skipBy = usePodcastPlayerStore(s => s.skipBy)
  const cyclePlaybackRate = usePodcastPlayerStore(s => s.cyclePlaybackRate)

  const memories = useMemoryStore(s => s.memories)

  const isActive = activeEpisode?.id === episode.id
  const playing = isActive && storeIsPlaying
  const savedPos = positions[episode.id] ?? (persistedEpisodeId === episode.id ? persistedTime : 0)
  const current = isActive ? storeCurrentTime : savedPos
  const totalDur = (isActive && storeDuration > 0 ? storeDuration : episode.seconds) ?? 0
  const hasAudio = Boolean(episode.url) && !episode.audio_expired
  const isCompleted = completedIds.includes(episode.id) || listenedIds.includes(episode.id)
  const remainingSec = totalDur > 0 && current > 5 && current < totalDur - 5 ? totalDur - current : 0

  const [expanded, setExpanded] = useState(defaultExpanded || focused)
  const [transcriptOpen, setTranscriptOpen] = useState(false)
  const [talkOpen, setTalkOpen] = useState(false)
  const [talkAutoStart, setTalkAutoStart] = useState(false)
  const [talkText, setTalkText] = useState('')
  const [savingTalk, setSavingTalk] = useState(false)
  const [localTalkReply, setLocalTalkReply] = useState<string | null>(null)
  const [makeFirstOpen, setMakeFirstOpen] = useState(false)
  const [tinyMakeCreated, setTinyMakeCreated] = useState<{ id: string; title: string } | null>(null)
  const [sharing, setSharing] = useState(false)
  const [updateOpen, setUpdateOpen] = useState(false)
  const [takeawayLogged, setTakeawayLogged] = useState(() => readLoggedFlag(episode.id))
  const [clipping, setClipping] = useState(false)
  const [clippedTurns, setClippedTurns] = useState<Set<number>>(() => new Set())
  const [savedSources, setSavedSources] = useState<Set<string>>(() => new Set())
  const [savingSourceUrl, setSavingSourceUrl] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [walkMode, setWalkMode] = useState(false)

  const handleSaveSourceToReading = async (url: string, title: string) => {
    if (savingSourceUrl || savedSources.has(url)) return
    setSavingSourceUrl(url)
    try {
      await api.post('reading', { url, title })
      setSavedSources(prev => new Set(prev).add(url))
      addToast({ title: 'Saved to Taste → Reading', description: title, variant: 'success' })
    } catch {
      addToast({ title: "Couldn't save article", description: 'Try again in a moment.', variant: 'destructive' })
    } finally {
      setSavingSourceUrl(null)
    }
  }

  const waveformRef = useRef<HTMLDivElement | null>(null)
  const draggingRef = useRef(false)
  const activeTurnElRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (focused) setExpanded(true)
  }, [focused])

  // Hydrate persisted Talk Back reply for this episode across reloads.
  const persistedTalkBack = useMemo(() => {
    const epTitle = episode.title ?? 'Venn episode'
    const expectedTitle = `Reaction to "${epTitle}"`
    const epCreatedMs = Date.parse(episode.created_at) || 0
    return (memories ?? []).find(m => {
      if (!Array.isArray(m.tags) || !m.tags.includes('podcast-reaction')) return false
      if (m.tags.includes(`podcast-ep:${episode.id}`)) return true
      if (m.source_reference?.type === 'episode' && m.source_reference?.id === episode.id) return true
      if (m.title === expectedTitle && (Date.parse(m.created_at) || 0) >= epCreatedMs) return true
      return false
    }) ?? null
  }, [memories, episode.id, episode.title, episode.created_at])

  const talkReply = localTalkReply ?? persistedTalkBack?.body?.trim() ?? null
  const talkSaved = Boolean(talkReply)

  // Auto-reset delete confirmation after 4 seconds
  useEffect(() => {
    if (!confirmDelete) return
    const id = window.setTimeout(() => setConfirmDelete(false), 4000)
    return () => window.clearTimeout(id)
  }, [confirmDelete])

  // Auto-open Talk Back when arriving from the floating mini-player's mic button (/podcast?talk=1)
  useEffect(() => {
    if (searchParams.get('talk') !== '1') return
    const shouldHandle = isActive || (!activeEpisode && defaultExpanded)
    if (!shouldHandle) return
    usePodcastPlayerStore.getState().pause()
    setExpanded(true)
    setTalkOpen(true)
    setTalkAutoStart(true)
    const next = new URLSearchParams(searchParams)
    next.delete('talk')
    setSearchParams(next, { replace: true })
    window.requestAnimationFrame(() => {
      document.getElementById(`episode-${episode.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }, [searchParams, setSearchParams, isActive, activeEpisode, defaultExpanded, episode.id])

  // The takeaway is tried on one thing they're making: saying how it went is
  // an Update on that project, not a loose reaction.
  const carryProject = useProjectStore(s =>
    episode.project_id ? (s.allProjects ?? []).find(p => p.id === episode.project_id) ?? null : null,
  )

  // Most episodes now end on a question to think about, not a task.
  const isQuestion = !!episode.carry && /\?\s*$/.test(episode.carry)

  const bars = useMemo(() => makeBars(episode.id), [episode.id])
  const transcriptTurns = useMemo(
    () => (episode.script?.turns ?? []) as TimedTurn[],
    [episode.script?.turns],
  )
  const turnStarts = useMemo(
    () => computeTurnStarts(transcriptTurns, totalDur),
    [transcriptTurns, totalDur],
  )

  // Active transcript turn index while playing or scrubbed
  const activeTurnIdx = useMemo(() => {
    if (!transcriptTurns.length || (!isActive && current <= 0)) return -1
    if (current <= 0 && !playing) return -1
    let idx = 0
    for (let i = 0; i < turnStarts.length; i++) {
      if (turnStarts[i] <= current + 0.25) idx = i
      else break
    }
    return idx
  }, [transcriptTurns.length, turnStarts, isActive, current, playing])

  const safeFilenameBase = (episode.title ?? 'episode').replace(/[^\w\s-]/g, '').trim() || 'episode'

  const downloadEpisodeAudio = async () => {
    const cachedUrl = await readCachedVennAudio(episode.id)
    const targetUrl = cachedUrl ?? episode.url
    if (!targetUrl) return
    try {
      const ext = episode.url?.includes('.wav') ? 'wav' : 'mp3'
      const a = document.createElement('a')
      a.href = targetUrl
      a.download = `${safeFilenameBase}.${ext}`
      a.rel = 'noopener noreferrer'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      addToast({ title: `Downloading ${ext.toUpperCase()}` })
    } finally {
      if (cachedUrl) {
        window.setTimeout(() => URL.revokeObjectURL(cachedUrl), 10_000)
      }
    }
  }

  // Private "audience of one" link: signed token resolves fresh audio on /listen/:token.
  const handleShare = async () => {
    if (sharing) return
    setSharing(true)
    try {
      const res = await api.post('utilities?resource=share-link', {
        kind: 'episode',
        id: episode.id,
      }, { invalidateCache: false }) as { path?: string }
      if (!res?.path) throw new Error('No share link returned')

      const url = `${window.location.origin}${res.path}`
      const title = episode.title ?? 'A podcast from my notebook'
      const text = episode.summary?.trim() || title

      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({ title, text, url })
          return
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return
        }
      }

      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
        addToast({
          title: 'Link copied — anyone with it can listen',
          variant: 'success',
        })
        return
      }
    } catch {
      addToast({
        title: "Couldn't make a share link",
        description: 'Try again in a moment.',
        variant: 'destructive',
      })
    } finally {
      setSharing(false)
    }
  }

  const saveClip = async (turn?: TimedTurn, turnIdx?: number) => {
    if (clipping) return
    setClipping(true)
    try {
      const epTitle = episode.title ?? 'Venn episode'
      const stamp = formatDuration(
        turnIdx !== undefined && turnStarts[turnIdx] !== undefined ? turnStarts[turnIdx] : current,
      )
      const body = turn
        ? `“${turn.line}” — ${speakerName(turn)} (${stamp})`
        : `Clip from “${epTitle}” at ${stamp}`

      await useMemoryStore.getState().createMemory({
        title: `Clip from “${epTitle}” (${stamp})`,
        body,
        memory_type: 'quick-note',
        source_reference: carryProject
          ? {
              type: 'project',
              id: carryProject.id,
              title: epTitle.slice(0, 500),
            }
          : {
              type: 'episode',
              id: episode.id,
              title: epTitle.slice(0, 500),
            },
        tags: ['podcast-clip', `podcast-ep:${episode.id}`],
      })

      if (carryProject) {
        window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: carryProject.id } }))
      }
      if (turnIdx !== undefined) {
        setClippedTurns(prev => new Set(prev).add(turnIdx))
      }
      addToast({
        title: carryProject ? `Clipped to ${carryProject.title}` : 'Clipped to Notes',
        description: turn ? turn.line.slice(0, 90) : `Saved timestamp ${stamp}.`,
        variant: 'success',
      })
    } catch {
      addToast({
        title: "Couldn't save clip",
        description: 'Try again in a moment.',
        variant: 'destructive',
      })
    } finally {
      setClipping(false)
    }
  }

  const handleClipCurrentMoment = () => {
    if (activeTurnIdx >= 0 && transcriptTurns[activeTurnIdx]) {
      void saveClip(transcriptTurns[activeTurnIdx], activeTurnIdx)
    } else if (transcriptTurns.length > 0 && current <= 0) {
      void saveClip(transcriptTurns[0], 0)
    } else {
      void saveClip()
    }
  }

  const seekFromClientX = (clientX: number) => {
    const el = waveformRef.current
    if (!el || !totalDur) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    seekTo(frac * totalDur, episode)
  }

  const handleWaveformPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasAudio) return
    draggingRef.current = true
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Ignore synthetic events
    }
    seekFromClientX(e.clientX)
  }

  const handleWaveformPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return
    seekFromClientX(e.clientX)
  }

  const handleWaveformPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return
    draggingRef.current = false
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // Ignore
    }
  }

  const handleWaveformKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!hasAudio || !totalDur) return
    const step = e.shiftKey ? 15 : 5
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      skipBy(-step, episode)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      skipBy(step, episode)
    } else if (e.key === 'Home') {
      e.preventDefault()
      seekTo(0, episode)
    } else if (e.key === 'End') {
      e.preventDefault()
      seekTo(totalDur, episode)
    }
  }

  // Keep the active transcript line gently scrolled inside the transcript drawer (never hijacking page scroll).
  useEffect(() => {
    if (!transcriptOpen || activeTurnIdx < 0) return
    const el = activeTurnElRef.current
    const container = el?.parentElement
    if (!el || !container) return
    const elTop = el.offsetTop
    const elBottom = elTop + el.offsetHeight
    const viewTop = container.scrollTop
    const viewBottom = viewTop + container.clientHeight
    if (elTop < viewTop) {
      container.scrollTo({ top: Math.max(0, elTop - 8), behavior: 'smooth' })
    } else if (elBottom > viewBottom) {
      container.scrollTo({ top: elBottom - container.clientHeight + 8, behavior: 'smooth' })
    }
  }, [transcriptOpen, activeTurnIdx])

  const handleSaveTalkBack = async () => {
    const trimmed = talkText.trim()
    if (!trimmed || savingTalk) return
    setSavingTalk(true)
    try {
      await useMemoryStore.getState().createMemory({
        title: `Reaction to "${episode.title ?? 'Venn episode'}"`,
        // Only their words go in the body: the app's carry line rides in
        // source_reference, so no take can quote it back as theirs.
        body: trimmed,
        source_reference: carryProject
          ? {
              type: 'project',
              id: carryProject.id,
              title: (episode.carry ?? episode.title ?? 'Venn episode').slice(0, 500),
            }
          : {
              type: 'episode',
              id: episode.id,
              title: (episode.carry ?? episode.title ?? 'Venn episode').slice(0, 500),
            },
        tags: [
          'podcast-reaction',
          `podcast-ep:${episode.id}`,
          ...episode.threads
            .slice(0, 3)
            .map(t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)),
        ],
      })
      if (carryProject) {
        window.dispatchEvent(new CustomEvent('project-space-changed', { detail: { projectId: carryProject.id } }))
      }
      setTalkText('')
      setLocalTalkReply(trimmed)
      setTalkOpen(false)
      setTalkAutoStart(false)
    } catch {
      addToast({
        title: "Couldn't save your reply",
        description: 'Check your connection and try again.',
        variant: 'destructive',
      })
    } finally {
      setSavingTalk(false)
    }
  }

  const progress = totalDur > 0 ? Math.min(1, current / totalDur) : 0

  return (
    <article
      className="rounded-[16px] p-4 sm:p-5 space-y-3.5"
      style={{
        background: 'var(--raised)',
        border: '1.5px solid var(--edge-bold)',
        boxShadow: 'var(--shadow-offset)',
      }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          {!expanded && hasAudio && (
            <button
              type="button"
              onClick={() => toggleEpisode(episode)}
              aria-label={playing ? 'Pause episode' : 'Play episode'}
              className="mt-0.5 min-w-[40px] min-h-[40px] w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition-transform active:scale-95"
              style={{
                background: 'var(--peach)',
                color: 'var(--ink)',
                border: '1.5px solid var(--ink)',
                boxShadow: 'var(--shadow-offset)',
              }}
            >
              {playing ? (
                <Pause size={16} fill="currentColor" />
              ) : (
                <Play size={16} fill="currentColor" className="ml-0.5" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded(e => !e)}
            aria-expanded={expanded}
            className="min-w-0 flex-1 text-left space-y-1 rounded-lg py-0.5 transition-opacity"
          >
            <div
              className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em]"
              style={{ color: 'var(--mut)' }}
            >
              {!expanded && !isCompleted && remainingSec === 0 && (
                <span
                  className="inline-block w-2 h-2 rounded-full flex-shrink-0"
                  aria-label="Unplayed"
                  style={{
                    background: 'var(--peach)',
                    border: '1.5px solid var(--ink)',
                  }}
                />
              )}
              <span>{relativeDate(episode.created_at)}</span>
              {!expanded && remainingSec > 0 ? (
                <>
                  <span>·</span>
                  <span className="tabular-nums font-semibold" style={{ color: 'var(--txt)' }}>
                    {formatDuration(remainingSec)} left
                  </span>
                </>
              ) : !expanded && totalDur > 0 ? (
                <>
                  <span>·</span>
                  <span className="tabular-nums">{formatDuration(totalDur)}</span>
                </>
              ) : null}
            </div>
            <h3
              className="font-display text-[19px] sm:text-[21px] font-bold leading-snug"
              style={{ color: 'var(--txt)' }}
            >
              {episode.title ?? 'From the middle of your Venn'}
            </h3>
          </button>
        </div>

        <div className="flex items-center flex-shrink-0">
          {hasAudio && (
            <button
              type="button"
              onClick={() => {
                void downloadEpisodeAudio()
              }}
              aria-label="Download episode audio"
              title="Download MP3"
              className="hidden sm:flex min-w-[40px] min-h-[40px] rounded-lg items-center justify-center transition-colors hover:bg-[var(--raised-2)]"
              style={{ color: 'var(--mut)' }}
            >
              <Download size={16} />
            </button>
          )}
          {(hasAudio || episode.summary || episode.carry) && (
            <button
              type="button"
              disabled={sharing}
              onClick={() => {
                void handleShare()
              }}
              aria-label="Share episode"
              className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--raised-2)] disabled:opacity-40"
              style={{ color: 'var(--mut)' }}
            >
              <Share2 size={16} />
            </button>
          )}
          {onDelete && (
            confirmDelete ? (
              <button
                type="button"
                onClick={() => {
                  setConfirmDelete(false)
                  onDelete(episode.id)
                }}
                aria-label="Confirm delete episode"
                className="min-h-[36px] px-2.5 rounded-full text-[11px] font-semibold flex-shrink-0 transition-colors"
                style={{
                  background: 'var(--rose)',
                  color: 'var(--ink)',
                  border: '1.5px solid var(--ink)',
                }}
              >
                Tap again to delete
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete episode"
                className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--raised-2)] flex-shrink-0"
                style={{ color: 'var(--mut)' }}
              >
                <Trash2 size={16} />
              </button>
            )
          )}
          <button
            type="button"
            onClick={() => setExpanded(e => !e)}
            aria-label={expanded ? 'Collapse episode' : 'Expand episode'}
            aria-expanded={expanded}
            className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--raised-2)] flex-shrink-0"
            style={{ color: 'var(--mut)' }}
          >
            {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>
        </div>
      </div>

      {expanded && (
        <>
          {episode.summary && (
            <p className="text-[14px] leading-relaxed" style={{ color: 'var(--brand-text-secondary)' }}>
              {episode.summary}
            </p>
          )}

          {/* Tactile Two-Row Dictaphone Player */}
          {hasAudio ? (
            <div
              className="rounded-[12px] p-3 space-y-3"
              style={{
                background: 'var(--raised-2)',
                border: '1.5px solid var(--edge-bold)',
              }}
            >
              {/* Row 1: Full-width scrubbable 32-bar waveform + tabular timestamps */}
              <div className="w-full">
                <div
                  ref={waveformRef}
                  role="slider"
                  tabIndex={0}
                  aria-label="Seek audio"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(totalDur)}
                  aria-valuenow={Math.round(current)}
                  aria-valuetext={`${formatDuration(current)} of ${formatDuration(totalDur)}`}
                  onPointerDown={handleWaveformPointerDown}
                  onPointerMove={handleWaveformPointerMove}
                  onPointerUp={handleWaveformPointerUp}
                  onPointerCancel={handleWaveformPointerUp}
                  onKeyDown={handleWaveformKeyDown}
                  className="flex items-end gap-[3px] h-10 py-1 cursor-pointer select-none touch-none rounded-md"
                >
                  {bars.map((h, i) => {
                    const filled = i / BAR_COUNT <= progress
                    return (
                      <span
                        key={i}
                        aria-hidden="true"
                        className="flex-1 rounded-full transition-colors"
                        style={{
                          height: `${h}%`,
                          background: filled ? 'var(--txt)' : 'var(--edge-bold)',
                        }}
                      />
                    )
                  })}
                </div>
                <div
                  className="flex items-center justify-between mt-1 font-mono text-[11px] tabular-nums"
                  style={{ color: 'var(--mut)' }}
                >
                  <span>{formatDuration(current)}</span>
                  <span>{formatDuration(totalDur)}</span>
                </div>
              </div>

              {/* Row 2: Speed pill | Centered transport (-15s, peach Play/Pause, +15s) | Clip */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={cyclePlaybackRate}
                  className="min-h-[40px] min-w-[48px] px-2.5 rounded-full font-mono text-[11px] font-semibold flex-shrink-0 transition-colors hover:bg-[var(--raised)]"
                  style={{
                    border: '1.5px solid var(--edge-bold)',
                    background: 'var(--raised)',
                    color: 'var(--txt)',
                  }}
                  aria-label={`Change playback speed, currently ${playbackRate}x`}
                >
                  {playbackRate}×
                </button>

                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => skipBy(-15, episode)}
                    aria-label="Skip back 15 seconds"
                    className="min-w-[44px] min-h-[44px] rounded-full flex flex-col items-center justify-center flex-shrink-0 transition-colors hover:bg-[var(--raised)]"
                    style={{ color: 'var(--txt)' }}
                  >
                    <RotateCcw size={15} aria-hidden />
                    <span className="font-mono text-[11px] leading-none mt-0.5" style={{ color: 'var(--mut)' }}>
                      15
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleEpisode(episode)}
                    aria-label={playing ? 'Pause episode' : 'Play episode'}
                    className="on-pastel w-12 h-12 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center flex-shrink-0 transition-transform active:scale-95"
                    style={{
                      background: 'var(--peach)',
                      color: 'var(--ink)',
                      border: '1.5px solid var(--ink)',
                      boxShadow: 'var(--shadow-offset)',
                    }}
                  >
                    {playing ? (
                      <Pause size={19} fill="currentColor" />
                    ) : (
                      <Play size={19} fill="currentColor" className="ml-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => skipBy(15, episode)}
                    aria-label="Skip forward 15 seconds"
                    className="min-w-[44px] min-h-[44px] rounded-full flex flex-col items-center justify-center flex-shrink-0 transition-colors hover:bg-[var(--raised)]"
                    style={{ color: 'var(--txt)' }}
                  >
                    <RotateCw size={15} aria-hidden />
                    <span className="font-mono text-[11px] leading-none mt-0.5" style={{ color: 'var(--mut)' }}>
                      15
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (!playing) toggleEpisode(episode)
                    setWalkMode(true)
                  }}
                  aria-label="Open walk mode"
                  className="on-pastel inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-full text-[12px] font-bold flex-shrink-0 transition-transform active:scale-95"
                  style={{
                    border: '1.5px solid #11152a',
                    background: 'var(--butter)',
                    color: '#11152a',
                  }}
                >
                  <Headphones size={13} aria-hidden />
                  <span>Walk</span>
                </button>
              </div>
            </div>
          ) : (
            <div
              className="rounded-[12px] px-3.5 py-2.5 flex items-center gap-2 text-[13px]"
              style={{
                background: 'var(--raised-2)',
                border: '1px solid var(--edge)',
                color: 'var(--mut)',
              }}
            >
              <Headphones size={15} className="flex-shrink-0" />
              <span>The audio is no longer kept. The notes are below.</span>
            </div>
          )}

          {/* Outside lens & verified sources */}
          {(episode.outside_lens || (episode.sources && episode.sources.length > 0)) && (
            <div className="space-y-2">
              {episode.outside_lens && (
                <div
                  className="flex items-start gap-2 text-[13px] leading-snug"
                  style={{ color: 'var(--brand-text-secondary)' }}
                >
                  <Compass size={14} className="mt-0.5 flex-shrink-0" style={{ color: 'var(--mut)' }} />
                  <span>
                    <strong className="font-semibold" style={{ color: 'var(--txt)' }}>
                      Outside views:
                    </strong>{' '}
                    {episode.outside_lens}
                  </span>
                </div>
              )}
              {episode.sources && episode.sources.length > 0 && (
                <div className={`flex flex-wrap items-center gap-1.5 ${episode.outside_lens ? 'pl-5' : ''}`}>
                  {episode.sources.map((src, idx) => {
                    const isSaved = savedSources.has(src.url)
                    return (
                      <span
                        key={`${src.url}-${idx}`}
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px]"
                        style={{
                          background: 'var(--raised-2)',
                          border: '1px solid var(--edge-bold)',
                          color: 'var(--txt)',
                        }}
                      >
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium underline underline-offset-2 hover:opacity-80"
                          style={{ color: 'var(--txt)' }}
                        >
                          ↗ {src.title}
                        </a>
                        <button
                          type="button"
                          disabled={isSaved || savingSourceUrl === src.url}
                          onClick={() => { void handleSaveSourceToReading(src.url, src.title) }}
                          className="ml-1 pl-1.5 border-l inline-flex items-center gap-1 text-[11px] font-semibold transition-opacity hover:opacity-80 disabled:opacity-60"
                          style={{
                            borderColor: 'var(--edge-bold)',
                            color: isSaved ? 'rgb(var(--color-success-rgb))' : 'var(--mut)',
                          }}
                        >
                          {isSaved ? 'Saved' : savingSourceUrl === src.url ? <><Loader2 size={10} className="animate-spin" aria-hidden /> Saving…</> : '+ Reading'}
                        </button>
                      </span>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Quiet expandable Transcript divider */}
          {transcriptTurns.length > 0 && (
            <div className="pt-2 border-t" style={{ borderColor: 'var(--edge)' }}>
              <button
                type="button"
                onClick={() => setTranscriptOpen(o => !o)}
                aria-expanded={transcriptOpen}
                className="w-full min-h-[40px] py-1 flex items-center justify-between gap-2 text-left transition-opacity hover:opacity-80"
              >
                <span
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.1em]"
                  style={{ color: 'var(--mut)' }}
                >
                  <FileText size={13} aria-hidden />
                  Transcript · {transcriptTurns.length} lines
                </span>
                <span style={{ color: 'var(--mut)' }}>
                  {transcriptOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </span>
              </button>
              {transcriptOpen && (
                <div
                  className="pt-2 pb-1 max-h-72 overflow-y-auto space-y-1.5"
                >
                  {transcriptTurns.map((turn, i) => {
                    const who = speakerName(turn)
                    const isCurrent = i === activeTurnIdx
                    const isClipped = clippedTurns.has(i)
                    const turnStart = turnStarts[i] ?? 0
                    return (
                      <div
                        key={i}
                        ref={isCurrent ? activeTurnElRef : null}
                        className="rounded-[9px] px-2.5 py-2 transition-colors"
                        style={
                          isCurrent
                            ? {
                                background: 'var(--raised-2)',
                                border: '1px solid var(--edge-bold)',
                              }
                            : {
                                border: '1px solid transparent',
                              }
                        }
                      >
                        <button
                          type="button"
                          disabled={!hasAudio}
                          onClick={() => {
                            if (hasAudio) seekTo(turnStart, episode)
                          }}
                          className="w-full text-left text-[13px] leading-relaxed disabled:cursor-default"
                        >
                          <span
                            className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] mr-2"
                            style={{ color: isCurrent ? 'var(--txt)' : 'var(--mut)' }}
                          >
                            {who}
                          </span>
                          <span style={{ color: 'var(--txt)' }}>{turn.line}</span>
                        </button>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--mut)' }}>
                            {formatDuration(turnStart)}
                          </span>
                          <button
                            type="button"
                            disabled={clipping || isClipped}
                            onClick={() => {
                              void saveClip(turn, i)
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full transition-colors hover:bg-[var(--raised)] disabled:opacity-70"
                            style={{ color: isClipped ? 'rgb(var(--color-success-rgb))' : 'var(--mut)' }}
                          >
                            {isClipped ? (
                              <>
                                <Check size={12} aria-hidden /> Saved
                              </>
                            ) : clipping ? (
                              <>
                                <Loader2 size={11} className="animate-spin" aria-hidden /> Saving…
                              </>
                            ) : (
                              <>
                                <Bookmark size={11} aria-hidden /> Save this bit
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* A question to take away, plus Talk back */}
          {episode.carry && (
            <div
              className="pt-3.5 border-t space-y-2.5"
              style={{ borderColor: 'var(--edge)' }}
            >
              <p
                className="font-mono text-[11px] uppercase tracking-[0.12em]"
                style={{ color: 'var(--mut)' }}
              >
                {isQuestion ? (
                  <>
                    {isCompleted && !talkSaved ? 'Finished listening · Your turn' : 'To think about'}
                    {carryProject && (
                      <>
                        {' · on '}
                        <Link
                          to={`/projects/${carryProject.id}`}
                          className="underline underline-offset-2 font-semibold"
                          style={{ color: 'var(--txt)' }}
                        >
                          {carryProject.title}
                        </Link>
                      </>
                    )}
                  </>
                ) : carryProject ? (
                  <>
                    Try it on{' '}
                    <Link
                      to={`/projects/${carryProject.id}`}
                      className="underline underline-offset-2 font-semibold"
                      style={{ color: 'var(--txt)' }}
                    >
                      {carryProject.title}
                    </Link>
                  </>
                ) : (
                  'A 10-minute thing to try'
                )}
              </p>
              <p className="font-serif text-[15px] leading-snug" style={{ color: 'var(--txt)' }}>
                {episode.carry}
              </p>

              {takeawayLogged && carryProject && (
                <p
                  className="inline-flex items-center gap-1.5 text-[12px] font-medium"
                  style={{ color: 'rgb(var(--color-success-rgb))' }}
                >
                  <Check size={14} className="flex-shrink-0" />
                  <span>Logged on {carryProject.title} — future episodes will build on it</span>
                </p>
              )}

              {talkReply && (
                <div
                  className="rounded-[10px] p-2.5 space-y-1.5"
                  style={{
                    background: 'var(--raised)',
                    border: '1px solid var(--edge)',
                  }}
                >
                  <p
                    className="font-mono text-[11px] uppercase tracking-[0.1em]"
                    style={{ color: 'var(--mut)' }}
                  >
                    You talked back
                  </p>
                  <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--txt)' }}>
                    “{talkReply}”
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <span
                      className="inline-flex items-center gap-1.5 text-[12px] font-medium"
                      style={{ color: 'rgb(var(--color-success-rgb))' }}
                    >
                      <Check size={13} className="flex-shrink-0" />
                      {isLatest
                        ? 'Ana & Cal will pick this up next time'
                        : carryProject
                          ? `Saved on ${carryProject.title}`
                          : 'Saved to your thoughts'}
                    </span>
                    {isLatest && onFollowUp && (
                      <button
                        type="button"
                        disabled={busyMaking}
                        onClick={onFollowUp}
                        className="on-pastel inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-full text-[12px] font-bold transition-transform active:scale-95 disabled:opacity-50"
                        style={{
                          background: 'var(--peach)',
                          color: 'var(--ink)',
                          border: '1.5px solid var(--ink)',
                        }}
                      >
                        Hear their reply →
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="pt-0.5 flex flex-wrap items-center gap-2">
                {carryProject && !takeawayLogged && (
                  <button
                    type="button"
                    onClick={() => setUpdateOpen(true)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] text-[13px] font-semibold px-3.5 py-2 rounded-full transition-colors hover:bg-[var(--raised)]"
                    style={{
                      border: '1.5px solid var(--edge-bold)',
                      background: 'var(--raised)',
                      color: 'var(--txt)',
                    }}
                  >
                    <PenLine size={13} />{' '}
                    {isQuestion ? `Update ${carryProject.title}` : 'Tried it? Say how it went'}
                  </button>
                )}

                {!carryProject && !isQuestion && (
                  tinyMakeCreated ? (
                    <Link
                      to={`/projects/${tinyMakeCreated.id}`}
                      className="inline-flex items-center gap-1.5 min-h-[40px] text-[12px] font-semibold px-3.5 py-2 rounded-full underline underline-offset-2"
                      style={{ color: 'rgb(var(--color-success-rgb))' }}
                    >
                      <Check size={14} aria-hidden /> Started: {tinyMakeCreated.title}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setMakeFirstOpen(true)}
                      className="on-pastel inline-flex items-center gap-1.5 min-h-[40px] text-[13px] font-semibold px-3.5 py-2 rounded-full transition-transform active:scale-95"
                      style={{
                        border: '1.5px solid var(--ink)',
                        background: 'var(--peach)',
                        color: 'var(--ink)',
                        boxShadow: 'var(--shadow-offset)',
                      }}
                    >
                      <Plus size={14} aria-hidden />
                      Make the first bit now
                    </button>
                  )
                )}

                {!talkSaved && (
                  <button
                    type="button"
                    onClick={() => {
                      setTalkOpen(prev => {
                        const next = !prev
                        if (next) {
                          usePodcastPlayerStore.getState().pause()
                          if (isCompleted) setTalkAutoStart(true)
                        } else {
                          setTalkAutoStart(false)
                        }
                        return next
                      })
                    }}
                    className={
                      isCompleted && !talkOpen
                        ? 'on-pastel inline-flex items-center gap-1.5 min-h-[44px] text-[13px] font-bold px-4 py-2 rounded-full transition-transform active:scale-95'
                        : 'inline-flex items-center gap-1.5 min-h-[40px] text-[12px] font-semibold px-3.5 py-2 rounded-full transition-colors hover:bg-[var(--raised)]'
                    }
                    style={
                      isCompleted && !talkOpen
                        ? {
                            border: '1.5px solid var(--ink)',
                            background: 'var(--peach)',
                            color: 'var(--ink)',
                            boxShadow: 'var(--shadow-offset)',
                          }
                        : {
                            border: '1px solid var(--edge-bold)',
                            background: 'transparent',
                            color: 'var(--txt)',
                          }
                    }
                  >
                    <Mic size={14} />{' '}
                    {talkOpen
                      ? 'Close reply'
                      : isCompleted
                        ? 'Answer Ana & Cal'
                        : 'Talk back'}
                  </button>
                )}

                {isCompleted && !talkSaved && !talkOpen && (
                  <span className="text-[12px]" style={{ color: 'var(--mut)' }}>
                    Your reply shapes the next episode.
                  </span>
                )}
              </div>

              {updateOpen && carryProject && (
                <UpdateSheet
                  project={carryProject}
                  promptLine={episode.carry}
                  onSaved={() => {
                    writeLoggedFlag(episode.id)
                    setTakeawayLogged(true)
                  }}
                  onClose={() => setUpdateOpen(false)}
                />
              )}

              {!carryProject && !isQuestion && (
                <MakeFirstBitSheet
                  open={makeFirstOpen}
                  onClose={() => setMakeFirstOpen(false)}
                  prompt={episode.carry}
                  suggestedTitle={(episode.title ?? '10-minute make').trim().slice(0, 120)}
                  projectId={null}
                  onCreated={({ projectId, projectTitle }) => {
                    setTinyMakeCreated({ id: projectId, title: projectTitle })
                  }}
                />
              )}

              {talkOpen && !talkSaved && (
                <div className="pt-1 space-y-2">
                  <div className="relative">
                    <textarea
                      value={talkText}
                      onChange={e => setTalkText(e.target.value)}
                      rows={2}
                      placeholder={
                        carryProject
                          ? `Push back, or jot a thought for ${carryProject.title}…`
                          : 'Push back, or jot what this sparked…'
                      }
                      className="w-full rounded-[10px] px-3 py-2 pr-11 text-[14px] focus:outline-none"
                      style={{
                        background: 'var(--brand-bg)',
                        border: '1.5px solid var(--edge-bold)',
                        color: 'var(--txt)',
                      }}
                    />
                    <div
                      onClickCapture={() => {
                        usePodcastPlayerStore.getState().pause()
                      }}
                    >
                      <InFieldMic
                        autoStart={talkAutoStart}
                        onTranscript={t => setTalkText(prev => (prev ? `${prev} ${t}` : t))}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!talkText.trim() || savingTalk}
                      onClick={() => {
                        void handleSaveTalkBack()
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full text-[12px] font-semibold disabled:opacity-40 transition-transform active:scale-95"
                      style={{
                        background: 'var(--txt)',
                        color: 'var(--brand-bg)',
                      }}
                    >
                      {savingTalk ? <><Loader2 size={13} className="animate-spin" aria-hidden /> Saving…</> : 'Save reaction'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {walkMode && hasAudio && (
        <WalkPlayerOverlay
          episode={episode}
          carryProject={carryProject ? { id: carryProject.id, title: carryProject.title } : null}
          activeTurn={activeTurnIdx >= 0 ? transcriptTurns[activeTurnIdx] ?? null : null}
          current={current}
          totalDur={totalDur}
          nextUnlistened={
            nextUnlistened !== undefined
              ? nextUnlistened
              : latestUnlistened && latestUnlistened.id !== episode.id
                ? latestUnlistened
                : null
          }
          onClose={() => setWalkMode(false)}
        />
      )}
    </article>
  )
}
