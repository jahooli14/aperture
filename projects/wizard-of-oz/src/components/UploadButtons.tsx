import { motion } from 'framer-motion';
import { Camera, FolderOpen } from 'lucide-react';

interface UploadButtonsProps {
  onCameraClick: () => void;
  onGalleryClick: () => void;
}

export function UploadButtons({ onCameraClick, onGalleryClick }: UploadButtonsProps) {
  return (
    <div className="space-y-3">
      <motion.button
        type="button"
        onClick={onCameraClick}
        whileHover={{ scale: 1.01, y: -1 }}
        whileTap={{ scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 400, damping: 18 }}
        className="w-full bg-gradient-to-r from-primary-600 to-primary-500 hover:from-primary-700 hover:to-primary-600 active:from-primary-800 active:to-primary-700 text-white font-semibold py-4 px-6 rounded-2xl shadow-warm transition-all min-h-[52px] touch-manipulation flex items-center justify-center gap-2.5"
      >
        <Camera className="w-5 h-5" />
        <span>Take Photo</span>
      </motion.button>

      <motion.button
        type="button"
        onClick={onGalleryClick}
        whileHover={{ scale: 1.01 }}
        whileTap={{ scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 400, damping: 18 }}
        className="w-full bg-linen-50 hover:bg-linen-100 active:bg-linen-200/70 text-ink-900 font-medium py-3.5 px-6 rounded-2xl border border-linen-200 transition-colors min-h-[48px] touch-manipulation flex items-center justify-center gap-2.5 shadow-soft"
      >
        <FolderOpen className="w-5 h-5 text-ink-500" />
        <span>Choose from Gallery</span>
      </motion.button>
    </div>
  );
}
