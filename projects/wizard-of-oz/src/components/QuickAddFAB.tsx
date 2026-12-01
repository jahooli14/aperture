import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, X, Camera, MapPin, Star } from 'lucide-react';

interface QuickAddFABProps {
  onAddPhoto: () => void;
  onAddPlace: () => void;
  onAddMilestone: () => void;
  bottomOffsetClass?: string;
}

export function QuickAddFAB({
  onAddPhoto,
  onAddPlace,
  onAddMilestone,
  bottomOffsetClass = 'bottom-6',
}: QuickAddFABProps) {
  const [isOpen, setIsOpen] = useState(false);
  const fabRef = useRef<HTMLDivElement>(null);

  // Close when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (fabRef.current && !fabRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen]);

  const handleAction = (action: () => void) => {
    setIsOpen(false);
    action();
  };

  return (
    <div
      ref={fabRef}
      className={`fixed ${bottomOffsetClass} right-6 z-50 flex flex-col items-end gap-3`}
    >
      {/* Action buttons - appear when FAB is open */}
      <AnimatePresence>
        {isOpen && (
          <>
            {/* Add Milestone */}
            <motion.button
              initial={{ opacity: 0, scale: 0.85, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.85, y: 12 }}
              transition={{ duration: 0.15, delay: 0.08 }}
              onClick={() => handleAction(onAddMilestone)}
              className="flex items-center gap-2.5 pl-3 pr-4 py-2.5 bg-white/95 backdrop-blur-md hover:bg-linen-50 text-ink-900 border border-linen-200/90 rounded-full shadow-elevated text-sm font-medium transition-colors"
            >
              <span className="w-7 h-7 rounded-full bg-gold-100 text-gold-600 flex items-center justify-center">
                <Star className="w-4 h-4" />
              </span>
              <span>Milestone</span>
            </motion.button>

            {/* Add Place */}
            <motion.button
              initial={{ opacity: 0, scale: 0.85, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.85, y: 12 }}
              transition={{ duration: 0.15, delay: 0.04 }}
              onClick={() => handleAction(onAddPlace)}
              className="flex items-center gap-2.5 pl-3 pr-4 py-2.5 bg-white/95 backdrop-blur-md hover:bg-linen-50 text-ink-900 border border-linen-200/90 rounded-full shadow-elevated text-sm font-medium transition-colors"
            >
              <span className="w-7 h-7 rounded-full bg-sage-100 text-sage-600 flex items-center justify-center">
                <MapPin className="w-4 h-4" />
              </span>
              <span>Place</span>
            </motion.button>

            {/* Add Photo */}
            <motion.button
              initial={{ opacity: 0, scale: 0.85, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.85, y: 12 }}
              transition={{ duration: 0.15 }}
              onClick={() => handleAction(onAddPhoto)}
              className="flex items-center gap-2.5 pl-3 pr-4 py-2.5 bg-white/95 backdrop-blur-md hover:bg-linen-50 text-ink-900 border border-linen-200/90 rounded-full shadow-elevated text-sm font-medium transition-colors"
            >
              <span className="w-7 h-7 rounded-full bg-primary-100 text-primary-600 flex items-center justify-center">
                <Camera className="w-4 h-4" />
              </span>
              <span>Photo</span>
            </motion.button>
          </>
        )}
      </AnimatePresence>

      {/* Main FAB button */}
      <motion.button
        onClick={() => setIsOpen(!isOpen)}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        animate={{ rotate: isOpen ? 45 : 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 17 }}
        className={`
          w-14 h-14 rounded-full flex items-center justify-center
          transition-colors touch-manipulation
          ${isOpen
            ? 'bg-ink-900 hover:bg-ink-700 shadow-elevated'
            : 'bg-primary-600 hover:bg-primary-700 shadow-warm'
          }
        `}
        aria-label={isOpen ? 'Close quick add menu' : 'Open quick add menu'}
      >
        {isOpen ? (
          <X className="w-6 h-6 text-white" />
        ) : (
          <Plus className="w-6 h-6 text-white" />
        )}
      </motion.button>
    </div>
  );
}
