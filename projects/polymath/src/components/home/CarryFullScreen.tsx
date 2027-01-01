/**
 * The one calm full-screen view of the thing to carry. It replaces the old
 * bedtime Drift and Zen pages: nothing to do here except read it slowly.
 *
 * Seed then question: a thought experiment or an exercise shows its set-up
 * first, and the question only when you ask for it, so there is a beat to
 * hold the seed in mind. A fact or an idea shows all at once.
 *
 * "Carry this" closes it and marks the item as the one you are carrying, so
 * the card later asks, once, whether it showed up while you were out.
 */

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { splitSentences } from '../../lib/takeText'
import { splitSeed } from '../../lib/carrySeed'

interface Props {
  text: string
  form: string | null | undefined
  label: string
  projectTitle?: string | null
  stake?: string | null
  from: string
  onClose: () => void
  onCarry: () => void
  onSaySomething?: () => void
}

export function CarryFullScreen({ text, form, label, projectTitle, stake, from, onClose, onCarry, onSaySomething }: Props) {
  const { seed, question } = splitSeed(text, form)
  const [askShown, setAskShown] = useState(!question)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Portalled to the page: inside the pastel card it would inherit the card's dark-on-pastel colours.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Your thing to carry, full screen"
      data-hides-fab
      className="fixed inset-0 z-[200] flex flex-col px-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      style={{ background: 'var(--brand-bg)', color: 'var(--txt)' }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">{label}</p>
          {projectTitle && (
            <p className="text-[14px] font-semibold mt-1 truncate" style={{ color: 'var(--brand-text-secondary)' }}>
              {projectTitle}
            </p>
          )}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full shrink-0" style={{ color: 'var(--brand-text-secondary)' }}>
          <X className="h-6 w-6" />
        </button>
      </div>

      <div className="flex-1 flex flex-col justify-center max-w-xl mx-auto w-full">
        <p className="text-[28px] leading-[1.3]" style={{ fontFamily: 'var(--brand-font-display)', fontWeight: 500, color: 'var(--txt)', textWrap: 'pretty' }}>
          {splitSentences(seed).join(' ')}
        </p>
        {question && (askShown ? (
          <p className="mt-6 text-[26px] leading-[1.3]" style={{ fontFamily: 'var(--brand-font-display)', fontWeight: 500, fontStyle: 'italic', color: 'var(--peach-ink)', textWrap: 'pretty' }}>
            {question}
          </p>
        ) : (
          <button
            type="button"
            onClick={() => setAskShown(true)}
            className="mt-8 self-start min-h-[48px] px-6 rounded-2xl text-[16px] font-semibold border"
            style={{ borderColor: 'var(--peach-ink)', color: 'var(--peach-ink)' }}
          >
            Hold that. Now the question
          </button>
        ))}
        {stake && (
          <p className="mt-6 text-[15px] leading-[1.45]" style={{ color: 'var(--brand-text-secondary)', textWrap: 'pretty' }}>
            <span className="eyebrow mr-2">angle</span>{stake}
          </p>
        )}
        {from && (
          <p className="mt-4 text-[14px]" style={{ color: 'var(--brand-text-muted)' }}>
            <span className="eyebrow mr-2">from</span>{from}
          </p>
        )}
      </div>

      <div className="max-w-xl mx-auto w-full flex items-center gap-2.5">
        <button
          type="button"
          onClick={onCarry}
          className="flex-1 min-h-[52px] rounded-2xl text-[16px] font-bold"
          style={{ background: 'var(--peach)', color: 'var(--ink)' }}
        >
          Carry this
        </button>
        {onSaySomething && (
          <button
            type="button"
            onClick={onSaySomething}
            className="min-h-[52px] px-4 rounded-2xl text-[15px] font-semibold border"
            style={{ borderColor: 'var(--edge-bold)', color: 'var(--brand-text-primary)' }}
          >
            Say something
          </button>
        )}
        <button type="button" onClick={onClose} className="min-h-[52px] px-4 rounded-2xl text-[15px] border" style={{ borderColor: 'var(--edge-bold)', color: 'var(--brand-text-primary)' }}>
          Close
        </button>
      </div>
    </div>,
    document.body,
  )
}
