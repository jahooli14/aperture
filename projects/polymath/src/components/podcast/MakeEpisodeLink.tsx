/**
 * The one way into an episode from anywhere else in the app: a single line
 * that opens the podcast page and starts an episode built on this idea.
 * Listening, waiting and the shelf all live on /podcast.
 */

import { useNavigate } from 'react-router-dom'
import { Headphones } from 'lucide-react'

export interface EpisodeRequest {
  mode: 'custom' | 'project'
  prompt?: string | null
  project_id?: string | null
  project_ids?: string[]
}

export function MakeEpisodeLink({ request, label = 'Make it an episode', className }: { request: EpisodeRequest; label?: string; className?: string }) {
  const navigate = useNavigate()
  return (
    <button
      type="button"
      onClick={() => navigate('/podcast', { state: { make: request } })}
      className={className ?? 'inline-flex items-center gap-1.5 text-[13px] font-semibold underline underline-offset-2 text-[#11152a] hover:opacity-80'}
    >
      {!className && <Headphones size={14} aria-hidden />}
      {label}
    </button>
  )
}
