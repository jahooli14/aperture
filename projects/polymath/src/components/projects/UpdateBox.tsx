/**
 * The Update box on a project's page: type, or tap the mic and say it,
 * right where you are. It was a button that opened a sheet and started
 * recording at once, so typing meant stopping a recording first.
 *
 * Saving hands off to the background like the sheet does
 * (useUpdateSave.ts): the box empties at once, and what comes back (one
 * thing noticed, update-insight.ts) shows under their words in the brief.
 */

import { Loader2 } from 'lucide-react'
import { InFieldMic } from '../VoiceInput'
import { projectShape } from '../../lib/projectShape'
import { updateWords, useUpdateSave } from './useUpdateSave'
import type { Project } from '../../types'

export function UpdateBox({ project, label, onAddMade }: {
  project: Project
  /** The question above the box. */
  label?: string
  onAddMade?: () => void
}) {
  const { heading, example } = updateWords(projectShape(project))
  // The brief around this box shows what comes back, so no toast for it.
  const { text, setText, handOff, saving } = useUpdateSave(project, onAddMade, { inPlace: true })
  const online = typeof navigator === 'undefined' || navigator.onLine

  return (
    <div className="space-y-2">
      <label htmlFor={`update-${project.id}`} className="eyebrow block">{label ?? heading}</label>
      <div className="relative">
        <textarea
          id={`update-${project.id}`}
          value={text}
          onChange={e => setText(e.target.value)}
          rows={text.length > 120 ? 5 : 3}
          placeholder={`Type, or tap the mic. ${example}`}
          className="field w-full px-3 py-2.5 pr-12 text-[15px]"
        />
        <InFieldMic onTranscript={t => setText(c => (c ? `${c} ${t}` : t))} maxDuration={120} />
      </div>
      {saving && !text.trim() && (
        <p className="flex items-center gap-2 text-[13px]" style={{ color: 'var(--brand-text-secondary)' }} aria-live="polite">
          <Loader2 size={13} className="animate-spin" /> Saved. Reading it against what you said before…
        </p>
      )}
      {text.trim() && (
        <button
          onClick={() => { handOff() }}
          disabled={!online}
          className="neon-button w-full py-3 rounded-xl text-[15px] font-semibold disabled:opacity-40"
        >
          {online ? 'Save update' : 'Offline: it’s kept here till you’re back'}
        </button>
      )}
    </div>
  )
}
