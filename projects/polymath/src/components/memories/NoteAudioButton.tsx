/**
 * A small play control for a note's kept recording. The signed URL is
 * fetched on the first tap (it lasts an hour), never on render, so a list
 * of notes costs no requests. Renders nothing for a note with no audio.
 */

import { useEffect, useRef, useState } from 'react'
import { Play, Pause, Loader2 } from 'lucide-react'
import { noteAudioUrl } from '../../lib/voiceAudio'

interface Props {
  memoryId: string
  hasAudio: boolean
  /** "Play" next to the icon; off on a dense card. */
  label?: boolean
  /** A round pastel button, for a list row. */
  round?: boolean
}

export function NoteAudioButton({ memoryId, hasAudio, label = true, round = false }: Props) {
  const audio = useRef<HTMLAudioElement | null>(null)
  const mounted = useRef(true)
  const activeIdRef = useRef(memoryId)
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'gone'>('idle')

  const clearAudio = () => {
    if (!audio.current) return
    audio.current.pause()
    audio.current.onplay = null
    audio.current.onpause = null
    audio.current.onended = null
    audio.current.onerror = null
    audio.current = null
  }

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      clearAudio()
    }
  }, [])

  useEffect(() => {
    activeIdRef.current = memoryId
    clearAudio()
    setState('idle')
  }, [memoryId])

  if (!hasAudio || state === 'gone') return null

  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (state === 'loading') return
    if (state === 'playing') { audio.current?.pause(); return }
    if (audio.current) {
      try { await audio.current.play() } catch { clearAudio(); if (mounted.current) setState('idle') }
      return
    }
    const targetId = memoryId
    setState('loading')
    const url = await noteAudioUrl(targetId)
    if (!mounted.current || activeIdRef.current !== targetId) return
    if (!url) { setState('gone'); return }
    const el = new Audio(url)
    el.onplay = () => { if (mounted.current) setState('playing') }
    el.onpause = () => { if (mounted.current) setState('paused') }
    el.onended = () => { if (mounted.current) setState('paused') }
    el.onerror = () => {
      // Signed URL may have expired (1h TTL) or network blipped; clear stale
      // element so the next tap fetches a fresh noteAudioUrl() instead of
      // permanently hiding the button.
      clearAudio()
      if (mounted.current) setState('idle')
    }
    audio.current = el
    try {
      await el.play()
    } catch {
      if (mounted.current) setState(audio.current ? 'paused' : 'idle')
    }
  }

  const Icon = state === 'loading' ? Loader2 : state === 'playing' ? Pause : Play
  if (round) {
    return (
      <button
        type="button"
        onPointerDown={e => e.stopPropagation()}
        onClick={toggle}
        className="flex items-center justify-center rounded-full flex-shrink-0 press-spring"
        style={{ width: 44, height: 44, background: 'transparent', border: '1px solid var(--edge)', color: 'var(--brand-text-secondary)' }}
        aria-label={state === 'playing' ? 'Pause the recording' : 'Play the recording'}
      >
        <Icon className={`h-4 w-4 ${state === 'loading' ? 'animate-spin' : ''}`} fill={state === 'playing' || state === 'loading' ? 'none' : 'currentColor'} />
      </button>
    )
  }
  return (
    <button
      type="button"
      onClick={toggle}
      className="quiet-pill inline-flex items-center gap-1.5 press-spring"
      style={{ minHeight: 32 }}
      aria-label={state === 'playing' ? 'Pause the recording' : 'Play the recording'}
    >
      <Icon className={`h-3.5 w-3.5 ${state === 'loading' ? 'animate-spin' : ''}`} />
      {label && <span className="text-[13px]">{state === 'playing' ? 'Pause' : 'Play'}</span>}
    </button>
  )
}
