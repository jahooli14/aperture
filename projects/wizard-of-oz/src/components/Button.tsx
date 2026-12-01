import { motion, HTMLMotionProps } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { forwardRef } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'size'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: React.ReactNode;
  children: React.ReactNode;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-primary-600 text-white hover:bg-primary-700 active:bg-primary-800 shadow-warm disabled:bg-primary-300 disabled:shadow-none',
  secondary:
    'bg-white text-ink-700 border border-linen-200 hover:bg-linen-100 hover:border-linen-300 active:bg-linen-200/70 shadow-soft disabled:bg-linen-50 disabled:text-ink-400',
  danger:
    'bg-red-600 text-white hover:bg-red-700 active:bg-red-800 shadow-soft disabled:bg-red-300',
  ghost:
    'bg-transparent text-ink-700 hover:bg-linen-100 active:bg-linen-200/70 disabled:text-ink-400',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'px-3.5 py-2 text-sm min-h-[40px] rounded-xl',
  md: 'px-4.5 py-3 text-sm sm:text-base min-h-[46px] rounded-xl',
  lg: 'px-6 py-3.5 text-base min-h-[52px] rounded-2xl',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      icon,
      children,
      disabled,
      className = '',
      ...props
    },
    ref
  ) => {
    return (
      <motion.button
        ref={ref}
        whileTap={{ scale: disabled || loading ? 1 : 0.98 }}
        whileHover={{ scale: disabled || loading ? 1 : 1.01 }}
        transition={{ type: 'spring', stiffness: 420, damping: 24 }}
        disabled={disabled || loading}
        className={`
          ${variantStyles[variant]}
          ${sizeStyles[size]}
          font-semibold transition-all duration-150
          disabled:cursor-not-allowed disabled:opacity-60
          touch-manipulation flex items-center justify-center gap-2
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 focus-visible:ring-offset-linen-50
          ${className}
        `}
        {...props}
      >
        {loading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>{children}</span>
          </>
        ) : (
          <>
            {icon && <span className="flex-shrink-0">{icon}</span>}
            <span>{children}</span>
          </>
        )}
      </motion.button>
    );
  }
);

Button.displayName = 'Button';
