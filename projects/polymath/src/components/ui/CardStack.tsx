/**
 * Tactile Card Stack (H1 Risograph Studio Print).
 *
 * Renders a crisp top card with two peeking card layers behind it
 * (`.riso-stack`), a monospace count pill (`3 CARDS`), and a circular `→`
 * affordance. Tapping the stack opens a clean Stack Detail sheet with a
 * `< Back` tactile button, title, count, and full interactive children.
 */

import React, { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { spring } from '../../lib/motion'

const deckVariants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.035,
    },
  },
}

const cardVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const },
  },
}

function renderStaggeredDeck(children: React.ReactNode) {
  const items = React.Children.toArray(children)
  if (
    items.length === 1 &&
    React.isValidElement<{ children?: React.ReactNode; className?: string; style?: React.CSSProperties }>(items[0]) &&
    items[0].type === 'div'
  ) {
    const innerItems = React.Children.toArray(items[0].props.children)
    if (innerItems.length > 1) {
      return (
        <motion.div
          className={items[0].props.className}
          style={items[0].props.style}
          variants={deckVariants}
          initial="hidden"
          animate="visible"
        >
          {innerItems.map((child, idx) => (
            <motion.div
              key={React.isValidElement(child) && child.key != null ? child.key : idx}
              variants={cardVariants}
            >
              {child}
            </motion.div>
          ))}
        </motion.div>
      )
    }
  }

  return (
    <motion.div variants={deckVariants} initial="hidden" animate="visible">
      {items.map((child, idx) => (
        <motion.div
          key={React.isValidElement(child) && child.key != null ? child.key : idx}
          variants={cardVariants}
        >
          {child}
        </motion.div>
      ))}
    </motion.div>
  )
}

export type CardStackAccent = 'ink' | 'mint' | 'lilac' | 'butter' | 'peach' | 'sky' | 'rose'

const PASTEL_VAR: Record<Exclude<CardStackAccent, 'ink'>, string> = {
  mint: 'var(--mint)',
  lilac: 'var(--lilac)',
  butter: 'var(--butter)',
  peach: 'var(--peach)',
  sky: 'var(--sky)',
  rose: 'var(--rose)',
}

export interface CardStackProps {
  title: string
  eyebrow?: string
  subtitle?: string
  preview?: React.ReactNode
  count: number
  countLabel?: string
  accent?: CardStackAccent
  footerHint?: string
  children: React.ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
  className?: string
  detailHeaderExtra?: React.ReactNode
}

export function CardStack({
  title,
  eyebrow,
  subtitle,
  preview,
  count,
  countLabel,
  accent = 'ink',
  footerHint = 'Tap to fan out',
  children,
  open: controlledOpen,
  onOpenChange,
  className = '',
  detailHeaderExtra,
}: CardStackProps) {
  const [internalOpen, setInternalOpen] = useState(false)
  const isControlled = controlledOpen !== undefined
  const isOpen = isControlled ? controlledOpen : internalOpen
  const headingId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const backButtonRef = useRef<HTMLButtonElement>(null)

  const setOpen = (next: boolean) => {
    if (!isControlled) setInternalOpen(next)
    onOpenChange?.(next)
  }

  useEffect(() => {
    if (!isOpen) return
    const previousFocus = document.activeElement as HTMLElement | null
    const focusTimer = window.requestAnimationFrame(() => {
      backButtonRef.current?.focus()
    })

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        return
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null)
        if (focusable.length === 0) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.cancelAnimationFrame(focusTimer)
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
      previousFocus?.focus?.()
    }
  }, [isOpen])

  const resolvedCountLabel = countLabel ?? `${count} ${count === 1 ? 'CARD' : 'CARDS'}`
  const isPastel = accent !== 'ink'

  const topCardStyle: React.CSSProperties = isPastel
    ? {
        background: PASTEL_VAR[accent],
        color: 'var(--ink)',
        border: '1.5px solid var(--ink)',
        boxShadow: '3px 3px 0 rgba(17, 21, 42, 0.35)',
      }
    : {
        background: 'var(--raised)',
        color: 'var(--txt)',
        border: '1.5px solid var(--edge-bold)',
        boxShadow: '3px 3px 0 rgba(0, 0, 0, 0.38)',
      }

  const layerStyle: React.CSSProperties = {
    borderRadius: 14,
    border: isPastel ? '1.5px solid rgba(17, 21, 42, 0.45)' : '1.5px solid var(--edge)',
    background: 'var(--raised-2)',
  }

  return (
    <>
      <div className={`riso-stack relative pb-3 ${className}`}>
        {/* Two clean peeking paper layers behind the top card */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 bottom-3 transition-transform duration-150"
          style={{
            ...layerStyle,
            transform: 'translateY(10px) scale(0.95)',
            opacity: 0.65,
            zIndex: 1,
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 bottom-3 transition-transform duration-150"
          style={{
            ...layerStyle,
            transform: 'translateY(5px) scale(0.975)',
            opacity: 0.88,
            zIndex: 2,
          }}
        />

        {/* Crisp interactive top card */}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`relative z-[3] w-full text-left rounded-[14px] p-4 transition-transform duration-150 active:translate-x-[2px] active:translate-y-[2px] focus-visible:outline-none focus-visible:ring-2 ${isPastel ? 'on-pastel focus-visible:ring-[var(--ink)]' : 'focus-visible:ring-[var(--soft-border-focus)]'}`}
          style={topCardStyle}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span
              className="text-[11px] font-medium uppercase tracking-[0.12em] truncate"
              style={{
                fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)',
                color: isPastel ? 'rgba(17, 21, 42, 0.72)' : 'var(--mut)',
              }}
            >
              {eyebrow ?? 'Card stack'}
            </span>
            <span
              className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
              style={{
                background: isPastel ? '#11152a' : 'var(--peach)',
                color: isPastel ? '#f7f3ea' : 'var(--ink)',
              }}
              aria-hidden="true"
            >
              <ArrowRight className="w-4 h-4" />
            </span>
          </div>

          <h3 className="card-title text-[20px] leading-snug">{title}</h3>

          {subtitle && (
            <p
              className="text-[14px] mt-1 line-clamp-2"
              style={{ color: isPastel ? 'rgba(17, 21, 42, 0.82)' : 'var(--brand-text-secondary)' }}
            >
              {subtitle}
            </p>
          )}

          {preview && <div className="mt-2">{preview}</div>}

          <div
            className="mt-3.5 pt-2.5 flex items-center justify-between gap-2 border-t border-dashed"
            style={{
              borderColor: isPastel ? 'rgba(17, 21, 42, 0.25)' : 'var(--edge-bold)',
            }}
          >
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-[0.08em] uppercase"
              style={{
                fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)',
                background: isPastel ? 'rgba(17, 21, 42, 0.1)' : 'var(--raised-2)',
                color: isPastel ? 'var(--ink)' : 'var(--txt)',
              }}
            >
              {resolvedCountLabel}
            </span>
            <span
              className="text-[12px]"
              style={{
                fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)',
                color: isPastel ? 'rgba(17, 21, 42, 0.72)' : 'var(--mut)',
              }}
            >
              {footerHint}
            </span>
          </div>
        </button>
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isOpen && (
              <div
                className="fixed inset-0 z-50 flex flex-col"
                style={{
                  paddingTop: 'calc(env(safe-area-inset-top, 0px) + var(--global-banner-h, 0px))',
                }}
                role="dialog"
                aria-modal="true"
                aria-labelledby={headingId}
              >
                {/* Backdrop */}
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  className="fixed inset-0 bg-black/70"
                  onClick={() => setOpen(false)}
                  aria-hidden="true"
                />

                {/* Tactile Stack Detail Sheet */}
                <motion.div
                  ref={dialogRef}
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 14 }}
                  transition={spring.gentle}
                  className="relative z-10 flex flex-col w-full h-full md:max-w-2xl md:mx-auto md:my-6 md:h-[calc(100%-3rem)] md:rounded-[18px] overflow-hidden"
                  style={{
                    background: 'var(--brand-bg)',
                    color: 'var(--txt)',
                    border: '1.5px solid var(--edge-bold)',
                    boxShadow: '4px 4px 0 rgba(0, 0, 0, 0.45)',
                  }}
                  onClick={e => e.stopPropagation()}
                >
                  <header
                    className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-2 px-4 py-3 border-b"
                    style={{
                      background: 'var(--raised)',
                      borderColor: 'var(--edge)',
                    }}
                  >
                    <button
                      ref={backButtonRef}
                      type="button"
                      onClick={() => setOpen(false)}
                      className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-full text-[13px] font-semibold flex-shrink-0 transition-transform active:translate-x-[1px] active:translate-y-[1px]"
                      style={{
                        background: 'var(--raised-2)',
                        color: 'var(--txt)',
                        border: '1.5px solid var(--edge-bold)',
                        boxShadow: '2px 2px 0 rgba(0, 0, 0, 0.35)',
                      }}
                    >
                      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                      <span>Back</span>
                    </button>

                    <h2 id={headingId} className="card-title text-[17px] text-left flex-1 min-w-0 truncate">
                      {title}
                    </h2>

                    <span
                      className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-[0.08em] uppercase flex-shrink-0"
                      style={{
                        fontFamily: 'var(--brand-font-mono, ui-monospace, monospace)',
                        background: isPastel ? PASTEL_VAR[accent] : 'var(--raised-2)',
                        color: isPastel ? 'var(--ink)' : 'var(--txt)',
                      }}
                    >
                      {resolvedCountLabel}
                    </span>

                    {detailHeaderExtra && (
                      <div className="w-full sm:w-auto flex items-center justify-end gap-2 flex-wrap">
                        {detailHeaderExtra}
                      </div>
                    )}
                  </header>

                  <div className="flex-1 overflow-y-auto px-[18px] py-5 pb-[max(3rem,env(safe-area-inset-bottom))]">
                    {renderStaggeredDeck(children)}
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  )
}
