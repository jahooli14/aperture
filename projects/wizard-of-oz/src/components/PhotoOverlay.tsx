import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  ZoomIn,
  Play,
  Pause,
  Download,
  Sparkles,
  Eye,
  EyeOff,
  Loader2,
  Film,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useGesture } from '@use-gesture/react';
import { getPhotoDisplayUrl } from '../lib/photoUtils';
import {
  parseLocalDate,
  formatDateForDisplay,
  formatShortDate,
} from '../lib/dateUtils';
import { calculateAge, formatAge } from '../lib/ageUtils';
import {
  exportGrowthVideo,
  shareOrDownloadBlob,
  type GrowthVideoPreset,
  type GrowthVideoPhoto,
} from '../lib/videoExport';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useMilestoneStore } from '../stores/useMilestoneStore';
import { milestones, type Milestone } from '../data/milestones';
import { useToast } from '../hooks/useToast';
import { Toast } from './Toast';
import type { Database } from '../types/database';

type Photo = Database['public']['Tables']['photos']['Row'];

interface PhotoOverlayProps {
  photos: Photo[];
  isOpen: boolean;
  onClose: () => void;
}

interface PlaybackPresetConfig {
  id: GrowthVideoPreset;
  label: string;
  intervalMs: number;
  speedLabel: string;
  fadeSeconds: number;
}

const PLAYBACK_PRESETS: PlaybackPresetConfig[] = [
  { id: 'morph', label: 'Morph', intervalMs: 200, speedLabel: '0.2s / frame', fadeSeconds: 0.12 },
  { id: 'story', label: 'Story', intervalMs: 500, speedLabel: '0.5s / frame', fadeSeconds: 0.24 },
  { id: 'savor', label: 'Savor', intervalMs: 1200, speedLabel: '1.2s / frame', fadeSeconds: 0.42 },
];

const MILESTONE_BY_ID = new Map<string, Milestone>(
  milestones.map((m) => [m.id, m])
);

function extractPhotoNoteMeta(photo: Photo): { note: string; emoji: string } {
  if (!photo.metadata || typeof photo.metadata !== 'object') {
    return { note: '', emoji: '' };
  }
  const metadata = photo.metadata as Record<string, unknown>;
  const note = typeof metadata.note === 'string' ? metadata.note.trim() : '';
  const emoji = typeof metadata.emoji === 'string' ? metadata.emoji.trim() : '';
  return { note, emoji };
}

function slugifyFilename(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'pupils';
}

export function PhotoOverlay({ photos, isOpen, onClose }: PhotoOverlayProps) {
  const { settings } = useSettingsStore();
  const { achievements } = useMilestoneStore();
  const { toast, showToast, hideToast } = useToast();

  const [currentIndex, setCurrentIndex] = useState(0);
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [showZoomHint, setShowZoomHint] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [preset, setPreset] = useState<GrowthVideoPreset>('story');
  const [showDetails, setShowDetails] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ pct: number; stage: string }>({
    pct: 0,
    stage: '',
  });

  const imageRef = useRef<HTMLDivElement>(null);
  const playIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const preloadedUrlsRef = useRef<Set<string>>(new Set());

  // Sort photos oldest to newest without mutating the incoming prop
  const sortedPhotos = useMemo(
    () => [...photos].sort((a, b) => a.upload_date.localeCompare(b.upload_date)),
    [photos]
  );

  const activePreset = useMemo(
    () => PLAYBACK_PRESETS.find((p) => p.id === preset) ?? PLAYBACK_PRESETS[1],
    [preset]
  );

  // Fast lookup for milestone badges by photo_id (preferred) or achieved_date
  const milestoneLookup = useMemo(() => {
    const byPhotoId = new Map<string, Milestone>();
    const byDate = new Map<string, Milestone>();

    for (const achievement of achievements) {
      const milestone = MILESTONE_BY_ID.get(achievement.milestone_id);
      if (!milestone) continue;
      if (achievement.photo_id && !byPhotoId.has(achievement.photo_id)) {
        byPhotoId.set(achievement.photo_id, milestone);
      }
      if (achievement.achieved_date && !byDate.has(achievement.achieved_date)) {
        byDate.set(achievement.achieved_date, milestone);
      }
    }

    return { byPhotoId, byDate };
  }, [achievements]);

  const getMilestoneForPhoto = useCallback(
    (photo: Photo): Milestone | undefined =>
      milestoneLookup.byPhotoId.get(photo.id) ??
      milestoneLookup.byDate.get(photo.upload_date),
    [milestoneLookup]
  );

  // Reset state when overlay opens or closes
  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(0);
      setScale(1);
      setPosition({ x: 0, y: 0 });
      setIsPlaying(false);
      setShowZoomHint(true);
      const timer = setTimeout(() => setShowZoomHint(false), 3000);
      return () => clearTimeout(timer);
    } else {
      setIsPlaying(false);
    }
  }, [isOpen]);

  // Clamp currentIndex if photos array shrinks
  useEffect(() => {
    if (sortedPhotos.length > 0 && currentIndex >= sortedPhotos.length) {
      setCurrentIndex(sortedPhotos.length - 1);
    }
  }, [sortedPhotos.length, currentIndex]);

  useEffect(() => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
  }, [currentIndex]);

  // Preload upcoming frames (+2 and +3) using lightweight Image objects
  useEffect(() => {
    if (!isOpen || sortedPhotos.length === 0) return;

    const preloadIndices = [currentIndex + 2, currentIndex + 3];
    for (const idx of preloadIndices) {
      if (idx >= 0 && idx < sortedPhotos.length) {
        const url = getPhotoDisplayUrl(sortedPhotos[idx]);
        if (url && !preloadedUrlsRef.current.has(url)) {
          preloadedUrlsRef.current.add(url);
          const img = new Image();
          img.decoding = 'async';
          img.src = url;
        }
      }
    }
  }, [isOpen, currentIndex, sortedPhotos]);

  // Auto-play functionality synced to active playback preset
  useEffect(() => {
    if (playIntervalRef.current) {
      clearInterval(playIntervalRef.current);
      playIntervalRef.current = null;
    }

    if (isPlaying && scale === 1 && isOpen && !isExporting && sortedPhotos.length > 1) {
      playIntervalRef.current = setInterval(() => {
        setCurrentIndex((prevIndex) =>
          prevIndex >= sortedPhotos.length - 1 ? prevIndex : prevIndex + 1
        );
      }, activePreset.intervalMs);
    }

    return () => {
      if (playIntervalRef.current) {
        clearInterval(playIntervalRef.current);
        playIntervalRef.current = null;
      }
    };
  }, [isPlaying, scale, isOpen, isExporting, sortedPhotos.length, activePreset.intervalMs]);

  // Stop playback when reaching the final photo
  useEffect(() => {
    if (isPlaying && sortedPhotos.length > 0 && currentIndex >= sortedPhotos.length - 1) {
      setIsPlaying(false);
    }
  }, [isPlaying, currentIndex, sortedPhotos.length]);

  // Pause when zooming
  useEffect(() => {
    if (scale > 1 && isPlaying) {
      setIsPlaying(false);
    }
  }, [scale, isPlaying]);

  const togglePlayback = useCallback(() => {
    if (sortedPhotos.length <= 1 || isExporting) return;
    if (isPlaying) {
      setIsPlaying(false);
    } else {
      if (currentIndex >= sortedPhotos.length - 1) {
        setCurrentIndex(0);
      }
      setIsPlaying(true);
    }
  }, [sortedPhotos.length, isExporting, isPlaying, currentIndex]);

  // Gesture handling
  const bind = useGesture(
    {
      onDragStart: ({ event }) => {
        const touch = (event as TouchEvent).touches?.[0];
        if (touch) {
          const edgeThreshold = 50;
          const isNearLeftEdge = touch.clientX < edgeThreshold;
          const isNearRightEdge = touch.clientX > window.innerWidth - edgeThreshold;

          if (scale <= 1 && (isNearLeftEdge || isNearRightEdge)) {
            return false;
          }
        }
      },
      onDrag: ({ offset: [x, y], cancel }) => {
        if (scale <= 1) {
          cancel();
          return;
        }
        setPosition({ x, y });
      },
      onPinch: ({ offset: [d], cancel }) => {
        if (d < 1 && scale <= 1) {
          cancel();
          return;
        }

        const newScale = Math.max(1, Math.min(4, d));
        setScale(newScale);

        if (newScale === 1) {
          setPosition({ x: 0, y: 0 });
        }
      },
      onDragEnd: ({ movement: [mx], direction: [dx], cancel, initial: [startX] }) => {
        if (scale > 1) {
          cancel();
          return;
        }

        const edgeThreshold = 50;
        const isNearLeftEdge = startX < edgeThreshold;
        const isNearRightEdge = startX > window.innerWidth - edgeThreshold;

        if (isNearLeftEdge || isNearRightEdge) {
          cancel();
          return;
        }

        if (Math.abs(mx) > 80) {
          setIsPlaying(false);
          if (dx > 0 && currentIndex > 0) {
            setCurrentIndex(currentIndex - 1);
          } else if (dx < 0 && currentIndex < sortedPhotos.length - 1) {
            setCurrentIndex(currentIndex + 1);
          }
        }
      },
    },
    {
      drag: { from: () => [position.x, position.y] },
      pinch: { from: () => [scale, 0], scaleBounds: { min: 1, max: 4 } },
    }
  );

  // Double-tap to zoom
  const handleDoubleTap = () => {
    if (scale === 1) {
      setScale(2);
      setShowZoomHint(false);
    } else {
      setScale(1);
      setPosition({ x: 0, y: 0 });
    }
  };

  // Keyboard navigation — Escape handled BEFORE scale > 1 guard
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (scale > 1) {
          setScale(1);
          setPosition({ x: 0, y: 0 });
        } else if (!isExporting) {
          onClose();
        }
        return;
      }

      if (scale > 1) return;

      if (e.key === 'ArrowLeft') {
        setIsPlaying(false);
        setCurrentIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'ArrowRight') {
        setIsPlaying(false);
        setCurrentIndex((prev) => Math.min(sortedPhotos.length - 1, prev + 1));
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePlayback();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, sortedPhotos.length, onClose, scale, togglePlayback, isExporting]);

  // Export Growth Movie
  const handleSaveMovie = async () => {
    if (isExporting || sortedPhotos.length === 0) return;

    setIsPlaying(false);
    setIsExporting(true);
    setExportProgress({ pct: 2, stage: 'Preparing photos…' });

    try {
      const videoPhotos: GrowthVideoPhoto[] = sortedPhotos.map((photo) => {
        const { note, emoji } = extractPhotoNoteMeta(photo);
        const milestone = getMilestoneForPhoto(photo);
        const ageLabel = settings?.baby_birthdate
          ? formatAge(calculateAge(settings.baby_birthdate, photo.upload_date))
          : undefined;

        return {
          url: getPhotoDisplayUrl(photo),
          date: photo.upload_date,
          ageLabel,
          note: note ? (emoji ? `${emoji} ${note}` : note) : undefined,
          milestoneTitle: milestone?.title,
        };
      });

      const result = await exportGrowthVideo({
        photos: videoPhotos,
        preset,
        showDate: showDetails,
        showAge: showDetails && Boolean(settings?.baby_birthdate),
        showNotes: showDetails,
        babyName: settings?.baby_name?.trim() || undefined,
        onProgress: (pct, stage) => {
          setExportProgress({ pct, stage });
        },
      });

      const baseName = slugifyFilename(settings?.baby_name?.trim() || 'pupils');
      const filename = `${baseName}-growth-movie.${result.extension}`;
      const shareTitle = settings?.baby_name?.trim()
        ? `${settings.baby_name.trim()} — Growth Movie`
        : 'Growth Movie';

      const outcome = await shareOrDownloadBlob(result.blob, filename, shareTitle);
      showToast(
        outcome === 'shared'
          ? 'Growth movie shared!'
          : 'Growth movie saved to your device!',
        'success'
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        // User cancelled the native share sheet
        return;
      }
      const message =
        error instanceof Error ? error.message : 'Could not export growth movie.';
      showToast(message, 'error');
    } finally {
      setIsExporting(false);
      setExportProgress({ pct: 0, stage: '' });
    }
  };

  if (sortedPhotos.length === 0) {
    return null;
  }

  const safeIndex = Math.min(currentIndex, sortedPhotos.length - 1);
  const currentPhoto = sortedPhotos[safeIndex];
  const currentMeta = extractPhotoNoteMeta(currentPhoto);
  const currentMilestone = getMilestoneForPhoto(currentPhoto);
  const currentAge = settings?.baby_birthdate
    ? formatAge(calculateAge(settings.baby_birthdate, currentPhoto.upload_date))
    : null;
  const babyName = settings?.baby_name?.trim() || '';

  // Window rendered images strictly to [currentIndex - 1, currentIndex, currentIndex + 1]
  const windowedIndices = [safeIndex - 1, safeIndex, safeIndex + 1].filter(
    (idx) => idx >= 0 && idx < sortedPhotos.length
  );

  const fullFormattedDate = parseLocalDate(currentPhoto.upload_date).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-[#12100E]/96 backdrop-blur-2xl flex flex-col"
          onClick={() => scale === 1 && !isExporting && onClose()}
        >
          {/* Top Studio Header Bar */}
          <div
            className="flex items-center justify-between gap-2 px-4 pt-4 pb-2 z-20"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-white/10 backdrop-blur-xl border border-white/15 shadow-soft">
                <Film className="w-4 h-4 text-gold-200 flex-shrink-0" />
                <span className="text-sm sm:text-base font-serif font-semibold tracking-tight text-linen-50 truncate">
                  {babyName ? `${babyName}'s Growth Movie` : 'Growth Movie Studio'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              {/* Details overlay toggle */}
              <button
                type="button"
                onClick={() => setShowDetails((prev) => !prev)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium backdrop-blur-xl border transition-all min-h-[40px] ${
                  showDetails
                    ? 'bg-white/15 border-white/25 text-linen-50'
                    : 'bg-white/5 border-white/10 text-white/60 hover:text-linen-50 hover:bg-white/10'
                }`}
                aria-pressed={showDetails}
                aria-label={showDetails ? 'Hide story details' : 'Show story details'}
              >
                {showDetails ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                <span>Details</span>
              </button>

              {/* Prominent Save Movie CTA */}
              <button
                type="button"
                onClick={handleSaveMovie}
                disabled={isExporting}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold bg-gradient-to-r from-primary-500 via-primary-400 to-gold-500 hover:from-primary-400 hover:via-primary-300 hover:to-gold-500 text-white shadow-warm ring-1 ring-white/20 transition-all disabled:opacity-60 disabled:cursor-not-allowed min-h-[40px]"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Exporting…</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Save Movie</span>
                  </>
                )}
              </button>

              {/* Close button */}
              <button
                type="button"
                onClick={onClose}
                disabled={isExporting}
                className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-xl border border-white/15 transition-all disabled:opacity-40 disabled:cursor-not-allowed min-w-[40px] min-h-[40px] flex items-center justify-center"
                aria-label="Close Growth Movie Studio"
              >
                <X className="w-5 h-5 text-linen-50" />
              </button>
            </div>
          </div>

          {/* Inline Export Progress Banner */}
          <AnimatePresence>
            {isExporting && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="px-4 pb-2 z-20"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="max-w-xl mx-auto bg-[#1C1815]/90 backdrop-blur-xl border border-gold-500/30 rounded-2xl px-4 py-3 shadow-[0_12px_36px_rgba(0,0,0,0.45)]">
                  <div className="flex items-center justify-between text-xs sm:text-sm mb-2">
                    <span className="text-gold-100 font-medium flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-gold-500" />
                      {exportProgress.stage || 'Preparing photos…'}
                    </span>
                    <span className="text-linen-200/80 font-medium tabular-nums text-xs">
                      {exportProgress.pct}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-primary-500 to-gold-500 rounded-full transition-all duration-200"
                      style={{ width: `${Math.max(4, exportProgress.pct)}%` }}
                    />
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Main Stage */}
          <div
            className="flex-1 min-h-0 flex flex-col items-center justify-center px-4 pb-4 pb-safe gap-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            {/* 4:5 Eye-Aligned Frame */}
            <div className="relative flex items-center justify-center w-full flex-1 min-h-0">
              {/* Desktop Prev / Next buttons */}
              {scale === 1 && sortedPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setCurrentIndex((prev) => Math.max(0, prev - 1));
                    }}
                    disabled={safeIndex === 0}
                    className="hidden md:flex items-center justify-center w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-25 disabled:pointer-events-none text-linen-50 backdrop-blur-xl border border-white/15 transition-all mr-4 flex-shrink-0"
                    aria-label="Previous photo"
                  >
                    <ChevronLeft className="w-6 h-6" />
                  </button>
                </>
              )}

              <div
                ref={imageRef}
                className="relative w-[min(calc(72vh*0.8),calc(100vw-2rem))] aspect-[4/5] touch-none select-none rounded-3xl overflow-hidden bg-[#1A1714] ring-1 ring-white/10 shadow-[0_24px_64px_rgba(0,0,0,0.65)]"
                onDoubleClick={handleDoubleTap}
              >
                {/* Zoom hint */}
                {showZoomHint && scale === 1 && !isExporting && (
                  <motion.div
                    initial={{ opacity: 0, y: -12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="absolute top-4 left-1/2 -translate-x-1/2 z-20 bg-[#12100E]/75 backdrop-blur-md border border-white/15 text-linen-100 px-3.5 py-1.5 rounded-full text-xs flex items-center gap-1.5 pointer-events-none whitespace-nowrap"
                  >
                    <ZoomIn className="w-3.5 h-3.5 text-gold-200" />
                    <span>Pinch or double-tap to zoom</span>
                  </motion.div>
                )}

                {/* Zoom / Pan gesture surface */}
                <div
                  {...(bind() as object)}
                  style={{
                    transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
                    touchAction: 'none',
                  }}
                  className="absolute inset-0 cursor-grab active:cursor-grabbing"
                >
                  {windowedIndices.map((idx) => {
                    const photo = sortedPhotos[idx];
                    const isActive = idx === safeIndex;
                    return (
                      <motion.img
                        key={photo.id}
                        src={getPhotoDisplayUrl(photo)}
                        alt={`Photo from ${formatDateForDisplay(photo.upload_date)}`}
                        className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                        initial={false}
                        animate={{ opacity: isActive ? 1 : 0 }}
                        transition={{ duration: activePreset.fadeSeconds, ease: 'easeInOut' }}
                        style={{ zIndex: isActive ? 2 : 1 }}
                      />
                    );
                  })}
                </div>

                {/* Editorial Story Overlay (toggleable via Details button) */}
                <AnimatePresence>
                  {showDetails && scale === 1 && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="absolute inset-0 pointer-events-none z-10 flex flex-col justify-end"
                    >
                      <div className="bg-gradient-to-t from-black/80 via-black/30 to-transparent px-5 pt-20 pb-5 space-y-2.5">
                        {currentMilestone && (
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gold-500/90 backdrop-blur-md border border-gold-200/60 text-gold-50 text-xs font-semibold shadow-[0_0_20px_rgba(201,144,44,0.45)] max-w-full">
                            <Sparkles className="w-3.5 h-3.5 flex-shrink-0 text-gold-100" />
                            <span className="truncate">
                              {currentMilestone.icon} {currentMilestone.title}
                            </span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {babyName && (
                              <span className="text-lg sm:text-xl font-serif font-semibold text-linen-50 drop-shadow-sm">
                                {babyName}
                              </span>
                            )}
                            {currentAge && (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-linen-50 text-xs font-medium tabular-nums">
                                {currentAge}
                              </span>
                            )}
                          </div>
                        </div>

                        <p className="text-xs sm:text-sm font-medium text-linen-200/90 tabular-nums tracking-wide">
                          {fullFormattedDate}
                        </p>

                        {(currentMeta.note || currentMeta.emoji) && (
                          <p className="text-xs sm:text-sm italic text-linen-50/95 leading-relaxed line-clamp-2 drop-shadow-sm">
                            {currentMeta.emoji && (
                              <span className="not-italic mr-1.5">{currentMeta.emoji}</span>
                            )}
                            {currentMeta.note}
                          </p>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Zoom level pill */}
                {scale > 1 && (
                  <div className="absolute bottom-3 right-3 z-20 px-3 py-1 rounded-full bg-[#12100E]/80 backdrop-blur-md border border-white/15 text-xs text-linen-100 font-medium tabular-nums pointer-events-none">
                    {scale.toFixed(1)}x · ESC to reset
                  </div>
                )}
              </div>

              {scale === 1 && sortedPhotos.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setCurrentIndex((prev) => Math.min(sortedPhotos.length - 1, prev + 1));
                  }}
                  disabled={safeIndex === sortedPhotos.length - 1}
                  className="hidden md:flex items-center justify-center w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-25 disabled:pointer-events-none text-linen-50 backdrop-blur-xl border border-white/15 transition-all ml-4 flex-shrink-0"
                  aria-label="Next photo"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              )}
            </div>

            {/* Playback & Scrubber Dock (hidden when zoomed) */}
            {scale === 1 && (
              <div className="w-full max-w-xl bg-white/[0.08] backdrop-blur-2xl rounded-3xl px-4 sm:px-5 py-3.5 border border-white/15 shadow-[0_16px_48px_rgba(0,0,0,0.5)] space-y-3 flex-shrink-0">
                {/* Row 1: Play/Pause + Presets + Frame Counter */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={togglePlayback}
                      disabled={sortedPhotos.length <= 1 || isExporting}
                      className="w-11 h-11 rounded-full bg-linen-50 text-ink-900 hover:bg-gold-50 active:scale-95 disabled:opacity-40 transition-all flex items-center justify-center shadow-elevated flex-shrink-0"
                      aria-label={isPlaying ? 'Pause growth movie' : 'Play growth movie'}
                    >
                      {isPlaying ? (
                        <Pause className="w-5 h-5" />
                      ) : (
                        <Play className="w-5 h-5 ml-0.5" />
                      )}
                    </button>

                    {/* 3 Playback Presets */}
                    <div
                      className="inline-flex items-center p-1 rounded-full bg-black/40 backdrop-blur-md border border-white/15"
                      role="group"
                      aria-label="Playback speed preset"
                    >
                      {PLAYBACK_PRESETS.map((p) => {
                        const isSelected = p.id === preset;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setPreset(p.id)}
                            disabled={isExporting}
                            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                              isSelected
                                ? 'bg-gradient-to-r from-primary-500 to-gold-500 text-white shadow-warm'
                                : 'text-linen-200/70 hover:text-linen-50'
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Frame counter & accurate speed readout */}
                  <div className="text-right">
                    <p className="text-xs sm:text-sm font-semibold text-linen-50 tabular-nums">
                      {safeIndex + 1} / {sortedPhotos.length}
                    </p>
                    <p className="text-[11px] text-linen-200/65 flex items-center justify-end gap-1.5 tabular-nums">
                      {isPlaying && (
                        <span className="w-1.5 h-1.5 rounded-full bg-gold-500 animate-pulse" />
                      )}
                      <span>
                        {isPlaying
                          ? `${activePreset.label} · ${activePreset.speedLabel}`
                          : activePreset.speedLabel}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Row 2: Timeline Scrubber */}
                <div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, sortedPhotos.length - 1)}
                    value={safeIndex}
                    disabled={sortedPhotos.length <= 1 || isExporting}
                    onChange={(e) => {
                      setIsPlaying(false);
                      setCurrentIndex(Number(e.target.value));
                    }}
                    aria-label="Growth movie timeline scrubber"
                    className="w-full h-1.5 bg-white/15 rounded-full appearance-none cursor-pointer accent-gold-500
                      [&::-webkit-slider-thumb]:appearance-none
                      [&::-webkit-slider-thumb]:w-4
                      [&::-webkit-slider-thumb]:h-4
                      [&::-webkit-slider-thumb]:rounded-full
                      [&::-webkit-slider-thumb]:bg-linen-50
                      [&::-webkit-slider-thumb]:cursor-pointer
                      [&::-webkit-slider-thumb]:shadow-[0_0_10px_rgba(201,144,44,0.5)]
                      [&::-webkit-slider-thumb]:border-2
                      [&::-webkit-slider-thumb]:border-gold-500
                      [&::-webkit-slider-thumb]:transition-transform
                      [&::-webkit-slider-thumb]:hover:scale-125
                      [&::-moz-range-thumb]:w-4
                      [&::-moz-range-thumb]:h-4
                      [&::-moz-range-thumb]:rounded-full
                      [&::-moz-range-thumb]:bg-linen-50
                      [&::-moz-range-thumb]:cursor-pointer
                      [&::-moz-range-thumb]:border-2
                      [&::-moz-range-thumb]:border-gold-500"
                  />
                  <div className="flex justify-between mt-1.5 text-[11px] text-linen-200/55 font-medium tabular-nums">
                    <span>{formatShortDate(sortedPhotos[0].upload_date)}</span>
                    <span className="hidden sm:inline text-linen-200/40 font-sans">
                      Swipe or ← → to step · Space to play · ESC to close
                    </span>
                    <span>
                      {formatShortDate(sortedPhotos[sortedPhotos.length - 1].upload_date)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          <Toast
            message={toast.message}
            type={toast.type}
            isVisible={toast.isVisible}
            onClose={hideToast}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
