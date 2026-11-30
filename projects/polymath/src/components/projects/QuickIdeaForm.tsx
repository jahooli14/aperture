/**
 * File an idea in one go: a name and, if you like, a few words. No chat, no
 * plan, no next move. It lands under Ideas (metadata.stage 'idea'), feeds
 * the takes, and is never nagged about.
 */

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useProjectStore } from '../../stores/useProjectStore'
import { useToast } from '../ui/toast'
import { newIdeaInput } from '../../lib/projectStage'
import { handleInputFocus } from '../../utils/keyboard'
import { InFieldMic } from '../VoiceInput'

export function QuickIdeaForm({ initialWords = '', onDone, onBuildInstead }: {
  initialWords?: string
  onDone: (projectId: string | null) => void
  onBuildInstead: () => void
}) {
  const [title, setTitle] = useState('')
  const [words, setWords] = useState(initialWords)
  const [saving, setSaving] = useState(false)
  const createProject = useProjectStore(s => s.createProject)
  const { addToast } = useToast()

  const save = async () => {
    if (!title.trim() || saving) return
    setSaving(true)
    try {
      const created = await createProject(newIdeaInput(title, words))
      addToast({ title: 'Filed under ideas', description: `"${title.trim()}"`, variant: 'success' })
      onDone(created?.id ?? null)
    } catch (e) {
      addToast({ title: "Couldn't save that", description: e instanceof Error ? e.message : 'Try again in a moment.', variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 pt-1 pb-[4.5rem]">
      <p className="eyebrow">An idea</p>
      <input
        value={title}
        onChange={e => setTitle(e.target.value)}
        onFocus={handleInputFocus}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void save() } }}
        placeholder="What is it?"
        autoComplete="off"
        data-autofocus
        aria-label="Idea name"
        className="w-full border-0 focus:outline-none focus:ring-0 bg-transparent appearance-none text-2xl"
        style={{ color: 'var(--brand-text-primary)', fontWeight: 700, lineHeight: '1.3' }}
      />
      <div className="relative">
        <textarea
          value={words}
          onChange={e => setWords(e.target.value)}
          onFocus={handleInputFocus}
          placeholder="The image, the mood, the constraint, or why it caught your eye…"
          aria-label="A few words about it"
          rows={3}
          className="w-full rounded-xl p-3 pr-12 text-[15px] bg-transparent focus:outline-none resize-none"
          style={{ color: 'var(--brand-text-primary)', border: '1px solid var(--edge-bold)' }}
        />
        <InFieldMic onTranscript={t => setWords(c => (c ? `${c} ${t}` : t))} maxDuration={90} />
      </div>
      <button
        type="button"
        onClick={() => void save()}
        disabled={saving || !title.trim()}
        className="neon-button w-full h-12 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-40"
      >
        {saving && <Loader2 className="h-4 w-4 animate-spin" />}
        {saving ? 'Saving…' : 'File it'}
      </button>
      <button
        type="button"
        onClick={onBuildInstead}
        className="text-[13px] mx-auto"
        style={{ color: 'var(--brand-text-muted)' }}
      >
        Or start building it
      </button>
    </div>
  )
}
