import { useEffect, useState } from 'react'
import { BookmarkMinus, Check, Loader2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog'
import type { ListType, ReturnLikelihood } from '../../types'

const QUICK_REASONS = [
  'Wrong moment',
  'Slow middle',
  'Too dense right now',
  'Got what I needed',
  'Not for me',
]

const LIKELIHOOD_OPTIONS: Array<{
  value: ReturnLikelihood
  label: string
  hint: string
}> = [
  { value: 'likely', label: 'Yes, later', hint: 'Moves back to your shelf as paused' },
  { value: 'maybe', label: 'Maybe', hint: 'Moves to Put down' },
  { value: 'no', label: 'No, done', hint: 'Moves to Put down' },
]

function actionVerbForType(listType?: ListType): string {
  switch (listType) {
    case 'film':
      return 'watching'
    case 'music':
      return 'listening to'
    case 'game':
      return 'playing'
    case 'place':
    case 'event':
      return 'going to'
    default:
      return 'reading'
  }
}

interface PutDownModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  itemTitle: string
  listType?: ListType
  initialLikelihood?: ReturnLikelihood
  initialReason?: string
  initialNote?: string
  onConfirm: (result: {
    return_likelihood: ReturnLikelihood
    stopped_reason?: string
    stopped_note?: string
    nextStatus: 'pending' | 'abandoned'
  }) => Promise<void> | void
}

export function PutDownModal({
  open,
  onOpenChange,
  itemTitle,
  listType,
  initialLikelihood = 'maybe',
  initialReason = '',
  initialNote = '',
  onConfirm,
}: PutDownModalProps) {
  const [likelihood, setLikelihood] = useState<ReturnLikelihood>(initialLikelihood)
  const [reason, setReason] = useState(initialReason)
  const [note, setNote] = useState(initialNote)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setLikelihood(initialLikelihood)
      setReason(initialReason)
      setNote(initialNote)
    }
  }, [open, initialLikelihood, initialReason, initialNote])

  const verb = actionVerbForType(listType)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    try {
      const nextStatus: 'pending' | 'abandoned' =
        likelihood === 'likely' ? 'pending' : 'abandoned'
      await onConfirm({
        return_likelihood: likelihood,
        stopped_reason: reason.trim() || undefined,
        stopped_note: note.trim() || undefined,
        nextStatus,
      })
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-md rounded-2xl p-6"
        style={{
          background: 'var(--raised)',
          border: '1.5px solid var(--edge-bold)',
          boxShadow: '4px 4px 0 rgba(17, 21, 42, 0.28)',
        }}
      >
        <DialogHeader>
          <p className="eyebrow flex items-center gap-1.5" style={{ color: 'var(--mut)' }}>
            <BookmarkMinus className="w-3.5 h-3.5" aria-hidden />
            Stopped {verb}
          </p>
          <DialogTitle
            className="text-[22px] leading-tight mt-1"
            style={{ fontFamily: 'var(--brand-font-display)', fontWeight: 600, color: 'var(--txt)' }}
          >
            {itemTitle}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5 mt-2">
          <div>
            <p className="eyebrow mb-2" style={{ color: 'var(--mut)' }}>
              Will you pick it back up?
            </p>
            <div className="grid grid-cols-3 gap-2">
              {LIKELIHOOD_OPTIONS.map((opt) => {
                const active = likelihood === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setLikelihood(opt.value)}
                    aria-pressed={active}
                    className="min-h-[44px] px-2.5 py-2 rounded-xl text-[13px] font-semibold transition-all flex items-center justify-center gap-1"
                    style={{
                      background: active ? 'var(--butter)' : 'var(--raised-2)',
                      color: active ? '#11152a' : 'var(--txt)',
                      border: active ? '1.5px solid #11152a' : '1.5px solid var(--edge-bold)',
                      boxShadow: active ? '2px 2px 0 #11152a' : 'none',
                    }}
                  >
                    {active && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden />}
                    <span>{opt.label}</span>
                  </button>
                )
              })}
            </div>
            <p className="text-[12px] mt-1.5" style={{ color: 'var(--brand-text-muted)' }}>
              {LIKELIHOOD_OPTIONS.find((o) => o.value === likelihood)?.hint}
            </p>
          </div>

          <div>
            <p className="eyebrow mb-2" style={{ color: 'var(--mut)' }}>
              Why did you stop? <span className="font-normal opacity-75">(optional)</span>
            </p>
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {QUICK_REASONS.map((chip) => {
                const selected = reason === chip
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setReason(selected ? '' : chip)}
                    aria-pressed={selected}
                    className="px-3 py-1.5 rounded-full text-[12px] font-medium transition-colors"
                    style={{
                      background: selected ? 'var(--peach)' : 'var(--raised-2)',
                      color: selected ? '#11152a' : 'var(--txt)',
                      border: selected ? '1.5px solid #11152a' : '1.5px solid var(--edge)',
                    }}
                  >
                    {chip}
                  </button>
                )
              })}
            </div>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="A quick line on why it didn’t stick (or what mood it needs)…"
              aria-label="Why you stopped"
              className="field w-full px-3.5 py-2.5 rounded-xl text-[14px] resize-none"
              style={{ border: '1.5px solid var(--edge-bold)', color: 'var(--txt)' }}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="min-h-[44px] px-4 rounded-xl text-[14px] font-medium"
              style={{ color: 'var(--brand-text-secondary)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 rounded-xl text-[14px] font-bold inline-flex items-center justify-center gap-2 transition-transform active:translate-x-[1px] active:translate-y-[1px] disabled:opacity-60"
              style={{
                background: '#11152a',
                color: '#f7f3ea',
                border: '1.5px solid #11152a',
                boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.3)',
              }}
            >
              {saving ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Saving…</> : likelihood === 'likely' ? 'Pause for later' : 'Put it down'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
