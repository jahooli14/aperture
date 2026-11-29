/**
 * "A year ago today": one old note, in your own words, with its recording
 * if one was kept. The note is picked on the server (api/_lib/year-ago.ts);
 * when nothing qualifies this renders nothing.
 */

import { useEffect, useState } from 'react'
import { NoteAudioButton } from '../memories/NoteAudioButton'

interface Pick { label: string; note: { id: string; title: string | null; body: string; created_at: string; has_audio: boolean } }

export function YearAgo() {
  const [pick, setPick] = useState<Pick | null>(null)

  useEffect(() => {
    let live = true
    fetch('/api/memories?action=year-ago')
      .then(r => (r.ok ? r.json() : null))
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
    <section className="pb-6">
      <h2 className="section-header">{first} <span>{rest.join(' ')}</span></h2>
      <div className="pastel-panel on-pastel" style={{ background: 'var(--lilac)', marginBottom: 0 }}>
        {note.title && <p className="eyebrow mb-1.5">{note.title}</p>}
        <p className="text-[15px] leading-[1.5] line-clamp-8" style={{ color: 'var(--brand-text-primary)' }}>{note.body}</p>
        <div className="flex items-center gap-3 mt-3">
          <span className="text-[13px]" style={{ color: 'var(--brand-text-muted)' }}>
            {new Date(note.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
          </span>
          <NoteAudioButton memoryId={note.id} hasAudio={note.has_audio} />
        </div>
      </div>
    </section>
  )
}
