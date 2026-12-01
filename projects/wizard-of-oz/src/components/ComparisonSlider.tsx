import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getPhotoDisplayUrl } from '../lib/photoUtils';
import type { Database } from '../types/database';

type Photo = Database['public']['Tables']['photos']['Row'];

interface ComparisonSliderProps {
  photo1: Photo;
  photo2: Photo;
  position: number; // 0-100
  onPositionChange: (pos: number) => void;
  age1?: string | null;
  age2?: string | null;
}

export function ComparisonSlider({
  photo1,
  photo2,
  position,
  onPositionChange,
  age1,
  age2,
}: ComparisonSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleInteractionStart = (clientX: number) => {
    setIsDragging(true);
    updatePosition(clientX);
  };

  const handleInteractionMove = (clientX: number) => {
    if (isDragging) {
      updatePosition(clientX);
    }
  };

  const handleInteractionEnd = () => {
    setIsDragging(false);
  };

  const updatePosition = (clientX: number) => {
    if (!containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const x = clientX - rect.left;
    const percentage = Math.max(0, Math.min(100, (x / rect.width) * 100));
    onPositionChange(percentage);
  };

  // Mouse events
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    handleInteractionStart(e.clientX);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) {
        handleInteractionMove(e.clientX);
      }
    };

    const handleMouseUp = () => {
      handleInteractionEnd();
    };

    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  // Touch events
  const handleTouchStart = (e: React.TouchEvent) => {
    handleInteractionStart(e.touches[0].clientX);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    handleInteractionMove(e.touches[0].clientX);
  };

  const handleTouchEnd = () => {
    handleInteractionEnd();
  };

  return (
    <div className="max-w-md mx-auto bg-white p-2 sm:p-3 rounded-3xl border border-linen-200 shadow-elevated">
      <div
        ref={containerRef}
        className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl bg-linen-100 cursor-ew-resize select-none touch-none"
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* Photo 2 (background - right side) */}
        <div className="absolute inset-0">
          <img
            src={getPhotoDisplayUrl(photo2)}
            alt={`Photo from ${photo2.upload_date}`}
            className="w-full h-full object-cover"
            draggable={false}
          />
          <div className="absolute top-3.5 right-3.5 px-2.5 py-1 bg-ink-900/60 backdrop-blur-md border border-white/15 rounded-full">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-linen-50">
              Now
            </span>
          </div>
          <div className="absolute bottom-3.5 right-3.5 px-3 py-1.5 bg-ink-900/65 backdrop-blur-md border border-white/15 rounded-full">
            <span className="text-linen-50 text-xs sm:text-sm font-medium tabular-nums">
              {age2
                ? `${age2} · ${new Date(photo2.upload_date + 'T00:00:00').toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                  })}`
                : new Date(photo2.upload_date + 'T00:00:00').toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                  })}
            </span>
          </div>
        </div>

        {/* Photo 1 (foreground - left side with clip) */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            clipPath: `inset(0 ${100 - position}% 0 0)`,
          }}
        >
          <img
            src={getPhotoDisplayUrl(photo1)}
            alt={`Photo from ${photo1.upload_date}`}
            className="w-full h-full object-cover"
            draggable={false}
          />
          <div className="absolute top-3.5 left-3.5 px-2.5 py-1 bg-ink-900/60 backdrop-blur-md border border-white/15 rounded-full">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-linen-50">
              Then
            </span>
          </div>
          <div className="absolute bottom-3.5 left-3.5 px-3 py-1.5 bg-ink-900/65 backdrop-blur-md border border-white/15 rounded-full">
            <span className="text-linen-50 text-xs sm:text-sm font-medium tabular-nums">
              {age1
                ? `${age1} · ${new Date(photo1.upload_date + 'T00:00:00').toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                  })}`
                : new Date(photo1.upload_date + 'T00:00:00').toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                  })}
            </span>
          </div>
        </div>

        {/* Slider Hairline & Tactile Handle */}
        <motion.div
          className="absolute top-0 bottom-0 w-px bg-white/95 shadow-[0_0_12px_rgba(31,28,24,0.4)] pointer-events-none"
          style={{
            left: `${position}%`,
            transform: 'translateX(-50%)',
          }}
          animate={{ opacity: isDragging ? 1 : 0.9 }}
        >
          {/* Warm Glass Handle Circle with Terracotta Arrows */}
          <div
            className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-11 h-11 bg-linen-50/95 backdrop-blur-md rounded-full border border-linen-200/90 shadow-elevated flex items-center justify-center pointer-events-auto cursor-ew-resize transition-transform ${
              isDragging ? 'scale-110 ring-2 ring-primary-400/50' : 'hover:scale-105'
            }`}
          >
            <div className="flex items-center -space-x-1 text-primary-600">
              <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
              <ChevronRight className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
