import React from 'react'
import { motion, HTMLMotionProps } from 'framer-motion'

interface GlassCardProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode
  variant?: 'vibrant' | 'muted'
  onClick?: () => void
  onMouseEnter?: (event: React.MouseEvent<HTMLDivElement, MouseEvent>) => void
  onMouseLeave?: (event: React.MouseEvent<HTMLDivElement, MouseEvent>) => void
  className?: string
  style?: React.CSSProperties
  isInteractive?: boolean // Whether it has hover/tap animations
}

export const GlassCard = React.forwardRef<HTMLDivElement, GlassCardProps>(
  ({ children, variant = 'vibrant', onClick, onMouseEnter, onMouseLeave, className, style, isInteractive = true, ...rest }, ref) => {
    const cardStyles: React.CSSProperties = {
      border: 'none',
      ...style,
    }

    const vibrantBg = 'var(--brand-glass-bg)'
    const vibrantHoverBg = 'var(--glass-surface)'
    const mutedBg = 'transparent'
    const mutedHoverBg = 'var(--raised)'

    const currentBg = variant === 'vibrant' ? vibrantBg : mutedBg
    const currentHoverBg = variant === 'vibrant' ? vibrantHoverBg : mutedHoverBg

    const commonProps = {
      onClick,
      className: `group glass-card rounded-xl p-4 sm:p-5 transition-all relative overflow-hidden ${isInteractive ? 'cursor-pointer' : ''} ${className || ''}`,
      style: {
        ...cardStyles,
        background: currentBg,
      },
      onMouseEnter: isInteractive
        ? (e: React.MouseEvent<HTMLDivElement, MouseEvent>) => {
          (e.currentTarget as HTMLElement).style.background = currentHoverBg
          onMouseEnter?.(e)
        }
        : onMouseEnter,
      onMouseLeave: isInteractive
        ? (e: React.MouseEvent<HTMLDivElement, MouseEvent>) => {
          (e.currentTarget as HTMLElement).style.background = currentBg
          onMouseLeave?.(e)
        }
        : onMouseLeave,
    }

    const interactiveProps = isInteractive
      ? {
        whileHover: { scale: 1.01 },
        whileTap: { scale: 0.98 },
        transition: {
          type: 'spring' as const,
          stiffness: 400,
          damping: 28,
          mass: 0.6,
          opacity: { duration: 0.3 },
          scale: { duration: 0.3 },
        },
      }
      : {}

    return (
      <motion.div ref={ref} {...commonProps} {...interactiveProps} {...rest}>
        {children}
      </motion.div>
    )
  }
)

GlassCard.displayName = 'GlassCard'
