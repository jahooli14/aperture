/**
 * "A year ago today": one old note, in your own words, with its recording
 * if one was kept. The note is picked on the server (api/_lib/year-ago.ts);
 * when nothing qualifies this renders nothing.
 */

import { useEffect, useState } from 'react'
import { NoteAudioButton } from '../memories/NoteAudioButton'
import { api } from '../../lib/apiClient'

interface Pick { label: string; note: { id: string; title: string | null; body: string; created_at: string; has_audio: boolean } }

export function YearAgo() {
  const [pick, setPick] = useState<Pick | null>(null)

  useEffect(() => {
    let live = true
    api.get('memories?action=year-ago')
      .then((d: { label?: string; note?: Pick['note'] | null } | null) => {
        if (live && d?.note && d.label) setPick({ label: d.label, note: d.note })
      })
      .catch(() => {})
    return () => { live = false }
  }, [])

  if (!pick) return null
  const { note, label } = pick
  const [first, ...rest] = label.split(' ')
  return (
    <section>
      <h2 className="section-header">{first} <span>{rest.join(' ')}</span></h2>
      <div className="py-4 border-t border-b" style={{ borderColor: 'var(--edge)' }}>
        {note.title && (
          <p className="text-[15px] font-bold mb-1" style={{ color: 'var(--txt)' }}>{note.title}</p>
        )}
        <p
          className="text-[16px] leading-[1.55] line-clamp-8"
          style={{
            fontFamily: 'var(--brand-font-reading)',
            color: 'var(--txt)',
          }}
        >
          {note.body}
        </p>
        <div className="flex items-center gap-3 mt-3">
          <span className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>
            {new Date(note.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
          </span>
          <NoteAudioButton memoryId={note.id} hasAudio={note.has_audio} />
        </div>
      </div>
    </section>
  )
}
