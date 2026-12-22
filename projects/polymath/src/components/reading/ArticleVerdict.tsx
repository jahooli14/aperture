import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Check, Headphones, Loader2, Mic, ThumbsDown, X } from 'lucide-react'
import type { ArticleResonance } from '../../types/reading'

interface ArticleVerdictProps {
  /** The verdict already on the article, if it has one. */
  resonance: ArticleResonance | null
  saving: boolean
  onChoose: (verdict: ArticleResonance) => void
  onUndo: () => void
  onCaptureThought: () => void
  onMakeEpisode?: () => void
  onDone: () => void
}

/**
 * The end of the article. One question, two answers.
 *
 * "This was good" is the ONLY way an article joins the corpus — it's what
 * lets a piece influence project ideas, and what earns it an embedding.
 * "Not for me" files it and makes sure it never does. Both file the
 * article, because answering IS finishing it; there's no separate archive
 * step to remember.
 *
 * Two buttons of equal weight, not a primary and an escape hatch: a
 * genuine question needs a genuine no. Undo is there because the tap is
 * one-way otherwise.
 */
export function ArticleVerdict({
  resonance,
  saving,
  onChoose,
  onUndo,
  onCaptureThought,
  onMakeEpisode,
  onDone,
}: ArticleVerdictProps) {
  const [pending, setPending] = useState<ArticleResonance | null>(null)

  const choose = (verdict: ArticleResonance) => {
    setPending(verdict)
    onChoose(verdict)
  }

  if (resonance) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="mt-16 pt-10 border-t border-[var(--edge)] flex flex-col items-center text-center"
      >
        <p
          className="text-[15px]"
          style={{ fontFamily: 'var(--brand-font-body)', color: 'var(--mut)' }}
        >
          {resonance === 'good'
            ? 'Filed. This one counts towards what you make next.'
            : 'Filed. It won’t come back.'}
        </p>

        <button
          onClick={onDone}
          className="neon-button mt-6 inline-flex items-center gap-2 min-h-[48px] px-7"
        >
          Back to your reading
        </button>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
          {resonance === 'good' && onMakeEpisode && (
            <button
              type="button"
              onClick={onMakeEpisode}
              className="text-[13px] font-semibold inline-flex items-center gap-1.5 min-h-[44px] underline underline-offset-2"
              style={{ color: 'var(--txt)' }}
            >
              <Headphones className="h-3.5 w-3.5" aria-hidden /> Talk it through on a walk
            </button>
          )}
          <button
            onClick={onCaptureThought}
            className="text-[13px] inline-flex items-center gap-1.5 min-h-[44px]"
            style={{ color: 'var(--brand-text-secondary)' }}
          >
            <Mic className="h-3.5 w-3.5" /> Sparked something? Say it
          </button>
          <button
            onClick={onUndo}
            className="text-[13px] min-h-[44px]"
            style={{ color: 'var(--brand-text-muted)' }}
          >
            Undo
          </button>
        </div>
      </motion.div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.5 }}
      className="mt-16 pt-10 border-t border-[var(--edge)] flex flex-col items-center text-center"
    >
      {/* The note comes first. What the app builds on is what you say, so
          anything that sparked an idea should be said now, while it's warm. */}
      <button
        onClick={onCaptureThought}
        className="neon-button inline-flex items-center justify-center gap-2 min-h-[48px] px-6"
      >
        <Mic className="h-4 w-4" /> Sparked something? Say it
      </button>
      <p
        className="text-[15px] mt-10 mb-5 max-w-sm"
        style={{ fontFamily: 'var(--brand-font-body)', color: 'var(--mut)' }}
      >
        Worth keeping? Only the good ones shape what the app suggests.
      </p>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full max-w-sm">
        <button
          onClick={() => choose('good')}
          disabled={saving}
          className="quiet-pill flex-1 inline-flex items-center justify-center gap-2 min-h-[48px] px-6 disabled:opacity-50"
        >
          <AnimatePresence mode="wait" initial={false}>
            {saving && pending === 'good' ? (
              <motion.span key="s" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <Loader2 className="h-4 w-4 animate-spin" />
              </motion.span>
            ) : (
              <motion.span key="i" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <Check className="h-4 w-4" />
              </motion.span>
            )}
          </AnimatePresence>
          This was good
        </button>

        <button
          onClick={() => choose('not_for_me')}
          disabled={saving}
          className="quiet-pill flex-1 inline-flex items-center justify-center gap-2 min-h-[48px] px-6 disabled:opacity-50"
        >
          {saving && pending === 'not_for_me' ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ThumbsDown className="h-4 w-4" />
          )}
          Not for me
        </button>
      </div>
    </motion.div>
  )
}

/** Small badge used in list surfaces so a verdict is visible from outside. */
export function ResonanceBadge({ resonance }: { resonance: ArticleResonance | null | undefined }) {
  if (!resonance) return null
  const good = resonance === 'good'
  return (
    <span
      className="inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.1em] font-semibold px-2 py-0.5 rounded-full"
      style={{
        background: good ? 'rgba(var(--brand-primary-rgb), 0.14)' : 'var(--raised-2)',
        color: good ? 'rgb(var(--brand-primary-rgb))' : 'var(--mut)',
      }}
    >
      {good ? <Check className="h-2.5 w-2.5" /> : <X className="h-2.5 w-2.5" />}
      {good ? 'Good' : 'Not for me'}
    </span>
  )
}
