/**
 * ProjectDossierSheet — draws out the REAL project in the maker's head
 * without forms or homework:
 *   - `brief`: 60-second 3-question voice interview (vibe, live tension, taste DNA / anti-goals)
 *   - `steer`: 20-second quick correction when "How Theseus sees this" is slightly off
 *   - `reply`: 15-second voice reply to Ana & Cal's end-of-episode question
 *
 * After saving, immediately rewards the maker with their distilled dossier +
 * a 1-tap "Spin this into a walk episode →" button.
 */

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Headphones, Loader2 } from 'lucide-react'
import { Sheet } from '../made/Sheet'
import { InFieldMic } from '../VoiceInput'
import { api } from '../../lib/apiClient'
import { useProjectStore } from '../../stores/useProjectStore'
import { haptic } from '../../utils/haptics'
import type { Project } from '../../types'

export interface ProjectDossier {
  vision: string
  tension: string
  taste_anchors: string[]
  anti_goals: string[]
  host_question?: string | null
  host_question_at?: string | null
  updated_at: string
}

export type DossierSheetMode = 'brief' | 'steer' | 'reply'

const BRIEF_STEPS = [
  {
    key: 'vibe',
    eyebrow: 'Question 1 of 3 · The real soul',
    prompt: 'Forget the title — what does this actually feel like when it’s working?',
    placeholder: 'Tap the mic and ramble for 15 seconds…',
  },
  {
    key: 'tension',
    eyebrow: 'Question 2 of 3 · The live tension',
    prompt: 'What’s the choice or snag you haven’t cracked yet?',
    placeholder: 'What are you torn between right now?',
  },
  {
    key: 'dna',
    eyebrow: 'Question 3 of 3 · Taste & anti-goals',
    prompt: 'Name one artist, place, or reference that shares its DNA — or the cliché you refuse to do.',
    placeholder: 'Optional — skip if nothing comes to mind',
  },
] as const

export function ProjectDossierSheet({
  project,
  mode,
  existing,
  onSaved,
  onClose,
}: {
  project: Project
  mode: DossierSheetMode
  existing: ProjectDossier | null
  onSaved: (dossier: ProjectDossier) => void
  onClose: () => void
}) {
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<[string, string, string]>(['', '', ''])
  const [singleText, setSingleText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedDossier, setSavedDossier] = useState<ProjectDossier | null>(null)

  const currentBrief = BRIEF_STEPS[step]
  const currentAnswer = answers[step]

  const setAnswerAt = (idx: number, updater: string | ((prev: string) => string)) => {
    setAnswers(prev => {
      const next: [string, string, string] = [...prev] as [string, string, string]
      next[idx] = typeof updater === 'function' ? updater(prev[idx]) : updater
      return next
    })
  }

  const combinedBrief = [
    answers[0].trim() ? `What it feels like when working: ${answers[0].trim()}` : null,
    answers[1].trim() ? `Live tension I haven't cracked: ${answers[1].trim()}` : null,
    answers[2].trim() ? `Taste DNA / clichés to avoid: ${answers[2].trim()}` : null,
  ].filter(Boolean).join('\n')

  const payloadText = mode === 'brief' ? combinedBrief : singleText.trim()

  const handleSave = async () => {
    if (!payloadText || saving) return
    setSaving(true)
    setError(null)
    try {
      const res = await api.post('utilities?resource=studio-dossier', {
        project_id: project.id,
        mode,
        said: payloadText,
        ...(mode === 'reply' && existing?.host_question ? { question: existing.host_question } : {}),
      }, { timeout: 20_000 }) as { dossier?: ProjectDossier }

      if (!res?.dossier) throw new Error('Could not save brief right now.')
      const next = res.dossier

      // Patch local project store immediately so ProjectBrief and Home reflect it at once.
      const store = useProjectStore.getState()
      const patch = (list: Project[]) =>
        list.map(p =>
          p.id === project.id
            ? { ...p, metadata: { ...(p.metadata ?? {}), dossier: next }, last_active: next.updated_at }
            : p,
        )
      useProjectStore.setState({
        allProjects: patch(store.allProjects),
        projects: patch(store.projects),
      })

      haptic.success()
      setSavedDossier(next)
      onSaved(next)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save that — try again.")
    } finally {
      setSaving(false)
    }
  }

  const sheetTitle = savedDossier
    ? 'Hosts briefed'
    : mode === 'steer'
      ? 'Steer how Theseus sees this'
      : mode === 'reply'
        ? 'Reply to Ana & Cal'
        : 'Brief the hosts (60s)'

  return (
    <Sheet eyebrow={project.title} title={sheetTitle} onClose={onClose} busy={saving}>
      {savedDossier ? (
        <div className="space-y-4">
          <div
            className="on-pastel rounded-xl p-3.5 space-y-2"
            style={{ background: 'var(--mint)', color: '#11152a', border: '1px solid #11152a' }}
          >
            <p className="text-[11px] font-mono font-bold uppercase tracking-wider inline-flex items-center gap-1.5">
              <Check size={12} aria-hidden="true" /> How Theseus sees this now
            </p>
            {savedDossier.vision && (
              <p className="text-[14px] leading-snug font-medium">{savedDossier.vision}</p>
            )}
            {savedDossier.tension && (
              <p className="text-[13px] leading-snug opacity-85">
                <span className="font-bold">Live tension:</span> {savedDossier.tension}
              </p>
            )}
            {savedDossier.taste_anchors.length > 0 && (
              <p className="text-[12px] opacity-80">
                <span className="font-bold">DNA:</span> {savedDossier.taste_anchors.join(' · ')}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              onClose()
              navigate('/podcast', { state: { make: { mode: 'project', project_id: project.id } } })
            }}
            className="neon-button w-full py-3 rounded-xl font-semibold text-[15px] flex items-center justify-center gap-2"
          >
            <Headphones size={16} aria-hidden="true" />
            Spin this into a walk episode →
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 text-[13px] font-medium"
            style={{ color: 'var(--brand-text-secondary)' }}
          >
            Done for now
          </button>
        </div>
      ) : mode === 'brief' ? (
        <div className="space-y-3.5">
          <p className="text-[11px] font-mono uppercase tracking-wider" style={{ color: 'var(--brand-text-muted)' }}>
            {currentBrief.eyebrow}
          </p>
          <p className="text-[16px] font-medium leading-snug" style={{ color: 'var(--txt)' }}>
            {currentBrief.prompt}
          </p>
          <div className="relative">
            <textarea
              value={currentAnswer}
              onChange={e => setAnswerAt(step, e.target.value)}
              disabled={saving}
              rows={4}
              placeholder={currentBrief.placeholder}
              className="field w-full px-3 py-2.5 pr-12 text-[15px]"
              aria-label={currentBrief.prompt}
            />
            <InFieldMic key={step} onTranscript={t => setAnswerAt(step, c => (c ? `${c} ${t}` : t))} maxDuration={120} />
          </div>

          {error && <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>{error}</p>}

          <div className="flex items-center gap-2 pt-1">
            {step > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => setStep(s => s - 1)}
                className="quiet-pill px-4 min-h-[44px]"
              >
                Back
              </button>
            )}
            {step < BRIEF_STEPS.length - 1 ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => setStep(s => s + 1)}
                className="neon-button flex-1 py-3 rounded-xl font-semibold text-[15px]"
              >
                {currentAnswer.trim() ? 'Next question →' : 'Skip →'}
              </button>
            ) : (
              <button
                type="button"
                disabled={saving || !combinedBrief}
                onClick={() => { void handleSave() }}
                className="neon-button flex-1 py-3 rounded-xl font-semibold text-[15px] flex items-center justify-center gap-2 disabled:opacity-40"
              >
                {saving ? <><Loader2 size={15} className="animate-spin" /> Distilling brief…</> : 'Save brief'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3.5">
          {mode === 'reply' && existing?.host_question && (
            <div
              className="on-pastel rounded-xl p-3 text-[14px] leading-snug"
              style={{ background: 'var(--butter)', color: '#11152a', border: '1px solid #11152a' }}
            >
              “{existing.host_question}”
            </div>
          )}
          {mode === 'steer' && existing?.vision && (
            <div
              className="rounded-xl p-3 text-[13px] leading-snug"
              style={{ background: 'var(--brand-bg)', border: '1px solid var(--edge)', color: 'var(--brand-text-secondary)' }}
            >
              <span className="font-semibold" style={{ color: 'var(--txt)' }}>Currently:</span> {existing.vision}
              {existing.tension ? ` — ${existing.tension}` : ''}
            </div>
          )}
          <div className="relative">
            <textarea
              value={singleText}
              onChange={e => setSingleText(e.target.value)}
              disabled={saving}
              rows={4}
              placeholder={
                mode === 'reply'
                  ? 'Tap the mic and tell Ana & Cal what you think…'
                  : 'What’s off? Tell me what this project really is in your head…'
              }
              className="field w-full px-3 py-2.5 pr-12 text-[15px]"
              aria-label={mode === 'reply' ? 'Reply to the hosts' : 'Steer how Theseus sees this'}
            />
            <InFieldMic onTranscript={t => setSingleText(c => (c ? `${c} ${t}` : t))} maxDuration={120} />
          </div>

          {error && <p className="text-[13px]" style={{ color: 'var(--brand-text-secondary)' }}>{error}</p>}

          <button
            type="button"
            disabled={saving || !singleText.trim()}
            onClick={() => { void handleSave() }}
            className="neon-button w-full py-3 rounded-xl font-semibold text-[15px] flex items-center justify-center gap-2 disabled:opacity-40"
          >
            {saving ? <><Loader2 size={15} className="animate-spin" /> Updating…</> : mode === 'reply' ? 'Send reply & update dossier' : 'Update how Theseus sees this'}
          </button>
        </div>
      )}
    </Sheet>
  )
}
