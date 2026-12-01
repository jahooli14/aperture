import { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, AlertCircle, CheckCircle, Info } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastProps {
  message: string;
  type: ToastType;
  isVisible: boolean;
  onClose: () => void;
  duration?: number;
  actionLabel?: string;
  onAction?: () => void;
}

export function Toast({ message, type, isVisible, onClose, duration = 5000, actionLabel, onAction }: ToastProps) {
  useEffect(() => {
    if (isVisible && duration > 0) {
      const timer = setTimeout(onClose, duration);
      return () => clearTimeout(timer);
    }
  }, [isVisible, duration, onClose]);

  const icons = {
    success: CheckCircle,
    error: AlertCircle,
    info: Info,
  };

  const colors = {
    success: 'bg-sage-50 border-sage-200 text-sage-700',
    error: 'bg-red-50 border-red-200 text-red-800',
    info: 'bg-white border-linen-200 text-ink-900',
  };

  const iconColors = {
    success: 'text-sage-600',
    error: 'text-red-600',
    info: 'text-primary-600',
  };

  const Icon = icons[type];

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={{ opacity: 0, y: -32 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -32 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="fixed top-4 left-1/2 transform -translate-x-1/2 z-50 max-w-md w-[calc(100%-2rem)]"
        >
          <div className={`${colors[type]} border rounded-2xl px-4 py-3 shadow-elevated flex items-center gap-3`}>
            <Icon className={`w-5 h-5 flex-shrink-0 ${iconColors[type]}`} />
            <p className="flex-1 text-sm font-medium leading-snug">{message}</p>
            {actionLabel && onAction && (
              <button
                type="button"
                onClick={() => {
                  onAction();
                  onClose();
                }}
                className="flex-shrink-0 text-sm font-semibold underline hover:no-underline transition-all min-h-[44px] px-2"
              >
                {actionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex-shrink-0 text-ink-400 hover:text-ink-700 transition-colors min-h-[40px] min-w-[40px] -mr-1.5 flex items-center justify-center rounded-full hover:bg-ink-900/5"
              aria-label="Close notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
