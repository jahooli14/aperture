/**
 * "About something in particular": pick what an episode is about from their
 * own world (a project, a note), or say it in their own words.
 *
 * A project anchors the episode on it (mode venn + project_id); a note or
 * typed words become the episode's subject (mode custom + prompt), with the
 * takeaway still tried on something they're making now.
 */

import { useMemo, useState } from 'react'
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetHeader,
  BottomSheetTitle,
} from '../ui/bottom-sheet'
import type { Memory, Project } from '../../types'
import type { VennLength, VennMode } from '../../lib/vennPodcast'
import { topicChoices, noteTopicPrompt, type TopicChoice } from '../../lib/episodeTopic'

export interface TopicRequest { mode: VennMode; length?: VennLength; project_id?: string | null; prompt?: string | null }

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  projects: Project[]
  notes: Memory[]
  onPick: (req: TopicRequest) => void
}

export function EpisodeTopicSheet({ open, onOpenChange, projects, notes, onPick }: Props) {
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  const [selectedLength, setSelectedLength] = useState<VennLength>('quick')
  const choices = useMemo(() => topicChoices(projects, notes, query), [projects, notes, query])

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setQuery('')
      setSelectedLength('quick')
    }
    onOpenChange(nextOpen)
  }

  const pick = (c: TopicChoice) => {
    handleOpenChange(false)
    if (c.kind === 'project') onPick({ mode: 'project', length: selectedLength, project_id: c.id })
    else onPick({ mode: 'custom', length: selectedLength, prompt: noteTopicPrompt(c.text) })
  }
  const send = () => {
    const words = text.trim()
    if (!words) return
    handleOpenChange(false)
    setText('')
    onPick({ mode: 'custom', length: selectedLength, prompt: words.slice(0, 300) })
  }

  return (
    <BottomSheet open={open} onOpenChange={handleOpenChange}>
      <BottomSheetContent>
        <BottomSheetHeader>
          <BottomSheetTitle>What should it be about?</BottomSheetTitle>
        </BottomSheetHeader>

        <div className="space-y-6 pb-2">
          {/* Tucked length selector */}
          <div className="space-y-2.5">
            <div
              role="radiogroup"
              aria-label="Episode length"
              className="inline-flex rounded-full p-1 gap-1"
              style={{ background: 'var(--raised)', border: '1px solid var(--edge-bold)' }}
            >
              {([
                { value: 'quick', label: 'Quick · 3–4 min' },
                { value: 'deep', label: 'Deep · ~8 min' },
              ] as const).map(opt => {
                const active = selectedLength === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setSelectedLength(opt.value)}
                    className="min-h-[38px] px-3.5 rounded-full text-[13px] font-semibold transition-colors"
                    style={
                      active
                        ? { background: 'var(--txt)', color: 'var(--brand-bg)' }
                        : { color: 'var(--brand-text-secondary)' }
                    }
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>

            {selectedLength === 'deep' && !text.trim() && (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    onOpenChange(false)
                    onPick({ mode: 'venn', length: 'deep' })
                  }}
                  className="on-pastel inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-full text-[13px] font-bold transition-transform active:scale-95"
                  style={{
                    background: 'var(--peach)',
                    color: 'var(--ink)',
                    border: '1.5px solid var(--ink)',
                    boxShadow: 'var(--shadow-offset)',
                  }}
                >
                  Make an 8-minute surprise episode →
                </button>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <textarea
              value={text}
              onChange={e => setText(e.target.value)}
              rows={3}
              maxLength={300}
              placeholder="Say it in your own words. Like: why do I stop when a thing is nearly done?"
              className="w-full rounded-xl p-3 text-[15px] leading-relaxed resize-none"
              style={{ background: 'var(--raised)', border: '1px solid var(--edge)', color: 'var(--txt)' }}
            />
            <button
              type="button"
              disabled={!text.trim()}
              onClick={send}
              className="neon-button min-h-[44px] px-5 disabled:opacity-50"
            >
              Make it
            </button>
          </div>

          <div>
            <p className="eyebrow mb-2">Or start from one of yours</p>
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Find a project or note"
              className="w-full rounded-xl px-3 min-h-[44px] text-[15px] mb-2"
              style={{ background: 'var(--raised)', border: '1px solid var(--edge)', color: 'var(--txt)' }}
            />
            {choices.length === 0 ? (
              <p className="text-[13px] py-3" style={{ color: 'var(--brand-text-muted)' }}>Nothing matches that.</p>
            ) : (
              <ul>
                {choices.map(c => (
                  <li key={`${c.kind}-${c.id}`} className="border-b" style={{ borderColor: 'var(--edge)' }}>
                    <button
                      type="button"
                      onClick={() => pick(c)}
                      className="row-press w-full text-left py-3 min-h-[48px]"
                    >
                      <span className="block text-[15px] font-semibold leading-snug line-clamp-1" style={{ color: 'var(--txt)' }}>
                        {c.title}
                      </span>
                      <span className="block text-[13px] mt-0.5" style={{ color: 'var(--brand-text-muted)' }}>
                        {c.kind === 'project' ? 'Project' : 'Note'}{c.when ? ` · ${c.when}` : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </BottomSheetContent>
    </BottomSheet>
  )
}
