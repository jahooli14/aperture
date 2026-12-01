import { motion, HTMLMotionProps } from 'framer-motion';
import { forwardRef } from 'react';

interface CardProps extends HTMLMotionProps<'div'> {
  interactive?: boolean;
  children: React.ReactNode;
}

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ interactive = false, children, className = '', ...props }, ref) => {
    const interactionProps = interactive
      ? {
          whileHover: { scale: 1.01, y: -2 },
          whileTap: { scale: 0.99 },
          transition: { type: 'spring' as const, stiffness: 380, damping: 24 },
        }
      : {};

    return (
      <motion.div
        ref={ref}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className={`
          bg-white rounded-2xl border border-linen-200/80 shadow-card
          ${interactive ? 'cursor-pointer hover:shadow-elevated hover:border-linen-300 transition-all' : ''}
          ${className}
        `}
        {...interactionProps}
        {...props}
      >
        {children}
      </motion.div>
    );
  }
);

Card.displayName = 'Card';
