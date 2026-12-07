/**
 * Context Menu — mobile-first action sheet.
 * Triggered by long-press on a card. Portaled to body so it escapes any
 * ancestor `transform` (e.g. Framer Motion `layout`) that would otherwise
 * trap a fixed-position sheet inside a grid column.
 */

import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'

export interface ContextMenuItem {
  label: string
  icon?: React.ReactNode
  onClick: () => void
  variant?: 'default' | 'destructive'
  disabled?: boolean
}

interface ContextMenuProps {
  items: ContextMenuItem[]
  isOpen: boolean
  onClose: () => void
  title?: string
}

export function ContextMenu({ items, isOpen, onClose, title }: ContextMenuProps) {
  useEffect(() => {
    if (!isOpen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  const destructive = items.filter(i => i.variant === 'destructive')
  const regular = items.filter(i => i.variant !== 'destructive')

  const content = (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title || 'Actions'}
          className="fixed inset-0 z-[25000] flex items-end"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 modal-backdrop"
            onClick={onClose}
          />

          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 420, mass: 0.6 }}
            className="sheet-surface relative w-full z-10 overflow-hidden"
            style={{
              paddingBottom: 'env(safe-area-inset-bottom, 16px)',
              maxHeight: '85vh',
            }}
          >
            {/* Drag handle */}
            <div className="flex justify-center pt-3 pb-1">
              <div className="w-10 h-1 rounded-full bg-[var(--raised-2)]" />
            </div>

            {/* Header */}
            {title && (
              <div className="px-5 pt-3 pb-3">
                <p
                  className="text-[11px] font-semibold uppercase tracking-[0.14em] mb-1"
                  style={{ color: 'var(--brand-text-muted)', opacity: 0.81 }}
                >
                  Actions
                </p>
                <h3
                  className="text-sm font-semibold truncate"
                  style={{ color: 'var(--brand-text-primary)' }}
                  title={title}
                >
                  {title}
                </h3>
              </div>
            )}

            {/* Actions */}
            <div className="px-3 pt-1 pb-2 space-y-1">
              {regular.map((item, i) => (
                <ActionRow key={i} item={item} onClose={onClose} />
              ))}
            </div>

            {/* Destructive actions — visually separated */}
            {destructive.length > 0 && (
              <>
                <div className="mx-5 my-2 h-px bg-[var(--raised-2)]" />
                <div className="px-3 pb-2 space-y-1">
                  {destructive.map((item, i) => (
                    <ActionRow key={i} item={item} onClose={onClose} />
                  ))}
                </div>
              </>
            )}

            {/* Cancel */}
            <div className="px-3 pt-1 pb-3">
              <button
                onClick={onClose}
                className="w-full h-12 rounded-xl text-sm font-semibold transition-colors active:scale-[0.98]"
                style={{
                  background: 'var(--raised-2)',
                  color: 'var(--brand-text-muted)',
                }}
              >
                Cancel
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )

  if (typeof document === 'undefined') return null
  return createPortal(content, document.body)
}

function ActionRow({ item, onClose }: { item: ContextMenuItem; onClose: () => void }) {
  const isDestructive = item.variant === 'destructive'
  return (
    <button
      onClick={() => {
        if (item.disabled) return
        item.onClick()
        onClose()
      }}
      disabled={item.disabled}
      className="w-full flex items-center gap-3 h-12 px-3 rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98]"
      style={{
        background: isDestructive ? 'var(--rose)' : 'var(--raised-2)',
        color: isDestructive ? 'var(--ink)' : 'var(--brand-text-primary)',
      }}
    >
      {item.icon && (
        <span
          className="flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center"
          style={{
            background: isDestructive ? 'rgba(17,21,42,0.12)' : 'var(--raised)',
          }}
        >
          {item.icon}
        </span>
      )}
      <span className="text-sm font-medium truncate">{item.label}</span>
    </button>
  )
}
