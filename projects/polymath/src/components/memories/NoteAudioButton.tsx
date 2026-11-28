/**
 * A small play control for a note's kept recording. The signed URL is
 * fetched on the first tap (it lasts an hour), never on render, so a list
 * of notes costs no requests. Renders nothing for a note with no audio.
 */

import { useRef, useState } from 'react'
import { Play, Pause, Loader2 } from 'lucide-react'
import { noteAudioUrl } from '../../lib/voiceAudio'

interface Props {
  memoryId: string
  hasAudio: boolean
  /** "Play" next to the icon; off on a dense card. */
  label?: boolean
}

export function NoteAudioButton({ memoryId, hasAudio, label = true }: Props) {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'gone'>('idle')

  if (!hasAudio || state === 'gone') return null

  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (state === 'playing') { audio.current?.pause(); return }
    if (audio.current) { void audio.current.play(); return }
    setState('loading')
    const url = await noteAudioUrl(memoryId)
    if (!url) { setState('gone'); return }
    const el = new Audio(url)
    el.onplay = () => setState('playing')
    el.onpause = () => setState('paused')
    el.onended = () => setState('paused')
    el.onerror = () => setState('gone')
    audio.current = el
    try { await el.play() } catch { setState('paused') }
  }

  const Icon = state === 'loading' ? Loader2 : state === 'playing' ? Pause : Play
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
