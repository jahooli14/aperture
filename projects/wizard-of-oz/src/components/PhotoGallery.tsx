import { useEffect, useState, lazy, Suspense, useMemo, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeftRight, Sparkles, Play } from 'lucide-react';
import { lazyRetry } from '../lib/lazyRetry';
import { usePhotoStore } from '../stores/usePhotoStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { triggerHaptic } from '../lib/haptics';
import { logger } from '../lib/logger';
import { PhotoSkeleton } from './PhotoSkeleton';
import { getPhotoDisplayUrl } from '../lib/photoUtils';
import { formatRelativeDate, formatShortDate, getTodayLocalDateString } from '../lib/dateUtils';
import { calculateAge, formatAge } from '../lib/ageUtils';
import { currentStreak } from '../lib/streak';
import { findGrowthSpotlight } from '../lib/onThisDay';
import type { Database } from '../types/database';
import type { ToastType } from './Toast';

// Image loading with retry logic
interface ImageWithRetryProps {
  src: string;
  alt: string;
  className: string;
  privacyMode: boolean;
}

function ImageWithRetry({ src, alt, className, privacyMode }: ImageWithRetryProps) {
  const [retryCount, setRetryCount] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const MAX_RETRIES = 3;
  const RETRY_DELAYS = [1000, 2000, 4000];

  useEffect(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    setRetryCount(0);
    setIsLoaded(false);
    setHasError(false);

    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [src]);

  // Generate a unique key to force image reload on retry
  const imageSrc = retryCount > 0 ? `${src}${src.includes('?') ? '&' : '?'}_retry=${retryCount}` : src;

  const handleError = useCallback(() => {
    if (retryCount < MAX_RETRIES) {
      logger.warn('Image load failed, retrying', { src, attempt: retryCount + 1 }, 'ImageWithRetry');
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
      }
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null;
        setRetryCount(prev => prev + 1);
      }, RETRY_DELAYS[retryCount]);
    } else {
      setHasError(true);
      logger.error('Image load failed after retries', { src }, 'ImageWithRetry');
    }
  }, [retryCount, src]);

  const handleLoad = useCallback(() => {
    setIsLoaded(true);
    setHasError(false);
  }, []);

  if (hasError) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-linen-100">
        <div className="text-center text-ink-400 text-xs p-2">
          <div className="text-2xl mb-1">📷</div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setHasError(false);
              setRetryCount(0);
            }}
            className="text-primary-600 font-medium hover:underline"
          >
            Tap to retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <img
      src={imageSrc}
      alt={alt}
      className={`${className} ${isLoaded ? 'opacity-100' : 'opacity-0'} ${privacyMode ? 'blur-2xl' : ''}`}
      loading="lazy"
      decoding="async"
      onLoad={handleLoad}
      onError={handleError}
    />
  );
}

// Lazy load PhotoOverlay since it's only shown on user interaction
const PhotoOverlay = lazy(lazyRetry(() => import('./PhotoOverlay').then(m => ({ default: m.PhotoOverlay }))));

// PhotoBottomSheet pulls in EyeAdjust + AddPlaceModal + place store — defer it
// until the user actually taps a photo so the initial Watch tab is lighter.
const PhotoBottomSheet = lazy(lazyRetry(() => import('./PhotoBottomSheet').then(m => ({ default: m.PhotoBottomSheet }))));

// DeleteConfirmModal only renders after a delete action — no need to ship it
// on first paint.
const DeleteConfirmModal = lazy(lazyRetry(() => import('./DeleteConfirmModal').then(m => ({ default: m.DeleteConfirmModal }))));

type Photo = Database['public']['Tables']['photos']['Row'];

interface PhotoGalleryProps {
  showToast?: (message: string, type?: ToastType, actionLabel?: string, onAction?: () => void) => void;
  onComparePair?: (photo1Id: string, photo2Id: string) => void;
}

const PRIVACY_MODE_KEY = 'wizard-privacy-mode';
const PAGE_SIZE = 24;

export function PhotoGallery({ showToast, onComparePair }: PhotoGalleryProps = {}) {
  const { photos, loading, fetchError, fetchPhotos, deletePhoto, softHidePhoto, restorePhoto, deleting, reAlignBacklog } = usePhotoStore();
  const { getJoinedAccount, settings } = useSettingsStore();
  const [realignState, setRealignState] = useState<{ done: number; total: number } | null>(null);
  const [isOverlayOpen, setIsOverlayOpen] = useState(false);
  const [photoToDelete, setPhotoToDelete] = useState<Photo | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<Photo | null>(null);
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState(false);
  const [isConnectedToAlbum, setIsConnectedToAlbum] = useState<boolean | null>(null);
  const [privacyMode, setPrivacyMode] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const pendingDeleteRef = useRef<{ photo: Photo; timer: ReturnType<typeof setTimeout> } | null>(null);

  // Flush any pending soft-deleted photo if the component unmounts before the 5s undo window expires
  useEffect(() => {
    return () => {
      const pending = pendingDeleteRef.current;
      if (pending) {
        clearTimeout(pending.timer);
        pendingDeleteRef.current = null;
        void deletePhoto(pending.photo.id).catch((err) => {
          logger.error('Failed to flush pending photo delete on unmount', {
            error: err instanceof Error ? err.message : String(err),
            photoId: pending.photo.id,
          }, 'PhotoGallery');
        });
      }
    };
  }, [deletePhoto]);

  // Load privacy mode setting
  useEffect(() => {
    const savedPrivacyMode = localStorage.getItem(PRIVACY_MODE_KEY) === 'true';
    setPrivacyMode(savedPrivacyMode);
  }, []);

  // Check if user is connected to a shared album
  useEffect(() => {
    async function checkConnection() {
      try {
        const joined = await getJoinedAccount();
        setIsConnectedToAlbum(joined !== null);
      } catch {
        setIsConnectedToAlbum(false);
      }
    }
    checkConnection();
  }, [getJoinedAccount]);

  // Fetch photos on mount (guard with ref so empty albums never loop)
  const hasAttemptedInitialFetch = useRef(false);
  useEffect(() => {
    if (!hasAttemptedInitialFetch.current && photos.length === 0 && !loading && !fetchError) {
      hasAttemptedInitialFetch.current = true;
      fetchPhotos();
    }
  }, [photos.length, loading, fetchError, fetchPhotos]);

  // All photos are displayed without filtering
  const filteredPhotos = useMemo(() => {
    return photos;
  }, [photos]);


  const handlePhotoClick = (photo: Photo, e: React.MouseEvent | React.KeyboardEvent) => {
    e.preventDefault();
    // Click opens photo details
    setSelectedPhoto(photo);
    setIsBottomSheetOpen(true);
    triggerHaptic('selection');
  };

  const handleViewAll = () => {
    setIsOverlayOpen(true);
  };

  // Photos the current pipeline hasn't aligned yet (legacy uploads + any that
  // were committed before detection succeeded). These are the ones that don't
  // stack in the timeline.
  const unalignedCount = useMemo(
    () => photos.filter((p) => !p.alignment_transform).length,
    [photos]
  );

  // Consecutive-day capture streak — gently reinforces the one-a-day habit.
  // Must be computed here, ABOVE the early returns below: hooks can't sit after
  // a conditional `return` or the hook count changes between the loading render
  // and the loaded render, which crashes the whole tree (white screen).
  const streak = useMemo(
    () => currentStreak(photos.map((p) => p.upload_date)),
    [photos]
  );

  const todayStr = getTodayLocalDateString();

  const spotlight = useMemo(
    () => findGrowthSpotlight(photos, todayStr),
    [photos, todayStr]
  );

  const handleFixAlignment = async () => {
    if (realignState) return;
    setRealignState({ done: 0, total: unalignedCount });
    try {
      const res = await reAlignBacklog(
        settings?.baby_birthdate ?? null,
        (done, total) => setRealignState({ done, total })
      );
      if (showToast) {
        const msg = res.failed > 0
          ? `Aligned ${res.aligned}. ${res.failed} couldn't be auto-detected — tap those to place the eyes by hand.`
          : `Aligned ${res.aligned} photo${res.aligned === 1 ? '' : 's'}. The timeline now stacks.`;
        showToast(msg, res.failed > 0 ? 'info' : 'success');
      }
    } catch (err) {
      if (showToast) {
        showToast(err instanceof Error ? err.message : 'Re-align failed', 'error');
      }
    } finally {
      setRealignState(null);
    }
  };

  if (fetchError) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="bg-rose-50 border border-rose-200 rounded-3xl p-6 shadow-soft"
      >
        <h3 className="font-serif text-rose-900 font-semibold text-lg mb-2">Error Loading Photos</h3>
        <pre className="text-xs text-rose-800 whitespace-pre-wrap font-mono bg-white/90 p-4 rounded-2xl border border-rose-200/80 overflow-auto max-h-96">
          {fetchError}
        </pre>
        <button
          type="button"
          onClick={() => fetchPhotos()}
          className="mt-4 bg-primary-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-primary-700 shadow-warm transition-colors"
        >
          Retry
        </button>
      </motion.div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="h-8 w-48 bg-linen-200 rounded-xl animate-shimmer bg-gradient-to-r from-linen-100 via-linen-200 to-linen-100 bg-[length:200%_100%]" />
          <div className="h-7 w-24 bg-linen-200 rounded-full animate-shimmer bg-gradient-to-r from-linen-100 via-linen-200 to-linen-100 bg-[length:200%_100%]" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 md:gap-4">
          <PhotoSkeleton count={8} />
        </div>
      </div>
    );
  }

  if (photos.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-6 sm:p-8 text-center max-w-lg mx-auto space-y-5"
      >
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-linen-100 border border-linen-200/80 text-3xl mx-auto">
          📸
        </div>
        <div>
          <h3 className="font-serif text-2xl font-semibold text-ink-900 mb-2">
            Start Your Keepsake
          </h3>
          <p className="text-sm text-ink-500 leading-relaxed max-w-sm mx-auto">
            Capture one portrait each day and watch your baby grow into a seamless, eye-aligned timelapse.
          </p>
        </div>

        {/* Shared Album Notice - show if user is not connected */}
        {isConnectedToAlbum === false && (
          <div className="bg-gold-50/80 border border-gold-200/80 rounded-2xl p-4 text-left">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 w-5 h-5 mt-0.5">
                <svg className="w-5 h-5 text-gold-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-semibold text-ink-900 mb-1">Join a Shared Album?</p>
                <p className="text-xs text-ink-700 leading-relaxed">
                  If your partner has already uploaded photos, ask them for their invite code. Go to <strong>Settings</strong> and enter the code under "Join Shared Album" to see their photos.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Privacy Indicator */}
        <div className="bg-sage-50/80 border border-sage-200/80 rounded-2xl p-4 text-left">
          <div className="flex items-start gap-3">
            <div className="flex-shrink-0 w-5 h-5 mt-0.5">
              <svg className="w-5 h-5 text-sage-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>
            <div>
              <p className="text-sm font-semibold text-ink-900 mb-1">Your Photos Are Private</p>
              <p className="text-xs text-sage-700 leading-relaxed">
                Only you can see your photos. They're securely stored and never shared with anyone.
              </p>
            </div>
          </div>
        </div>

        <div className="bg-linen-50 border border-linen-200/80 rounded-2xl p-4 text-left">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-500 mb-2">
            Tips for a great timelapse
          </p>
          <ul className="text-xs text-ink-700 space-y-1.5 leading-relaxed">
            <li>• Use soft, natural lighting for the clearest portraits</li>
            <li>• Keep your baby's face visible and facing forward</li>
            <li>• Photos align automatically with eye detection</li>
            <li>• One photo per day builds an unforgettable keepsake</li>
          </ul>
        </div>
      </motion.div>
    );
  }

  // Check if we have any photos for the overlay
  const hasPhotos = photos.length > 0;

  // Baby's age today, shown in the header for emotional context.
  const ageToday = settings?.baby_birthdate
    ? formatAge(calculateAge(settings.baby_birthdate, todayStr))
    : null;

  const babyName = settings?.baby_name?.trim() || null;
  const visiblePhotos = filteredPhotos.slice(0, visibleCount);
  const remainingCount = Math.max(0, filteredPhotos.length - visibleCount);

  const spotlightThenAge =
    spotlight && settings?.baby_birthdate
      ? formatAge(calculateAge(settings.baby_birthdate, spotlight.thenPhoto.upload_date))
      : null;
  const spotlightNowAge =
    spotlight && settings?.baby_birthdate
      ? formatAge(calculateAge(settings.baby_birthdate, spotlight.nowPhoto.upload_date))
      : null;

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-ink-900 tracking-tight">
              {babyName ? `${babyName}'s Journey` : 'Your Journey'}
            </h2>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-linen-100 border border-linen-200/80 text-xs font-semibold text-ink-700 tabular-nums">
                {filteredPhotos.length} {filteredPhotos.length === 1 ? 'day' : 'days'} captured
              </span>
              {ageToday && (
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-white border border-linen-200/80 text-xs font-medium text-ink-500 tabular-nums">
                  {ageToday} old
                </span>
              )}
              {streak >= 2 && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gold-50 text-gold-600 border border-gold-200/80 text-xs font-semibold tabular-nums">
                  <span className="leading-none">🔥</span>
                  <span>{streak} day streak</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {hasPhotos && photos.length > 1 && (
          <motion.button
            onClick={handleViewAll}
            whileHover={{ scale: 1.01, y: -1 }}
            whileTap={{ scale: 0.985 }}
            className="w-full py-3.5 px-6 bg-gradient-to-r from-primary-600 to-primary-500 hover:from-primary-700 hover:to-primary-600 text-white font-semibold rounded-2xl transition-all shadow-warm flex items-center justify-center gap-2.5 min-h-[52px]"
          >
            <span className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center">
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            </span>
            <span className="text-base">
              {babyName ? `Watch ${babyName} Grow` : 'Watch Their Growth'}
            </span>
          </motion.button>
        )}

        {hasPhotos && unalignedCount > 0 && (
          <button
            onClick={handleFixAlignment}
            disabled={!!realignState}
            className="w-full py-3 px-5 bg-white hover:bg-linen-50 border border-linen-200 text-ink-700 text-sm font-medium rounded-2xl shadow-soft transition-colors disabled:opacity-60"
          >
            {realignState
              ? `Re-aligning ${realignState.done}/${realignState.total}…`
              : `Fix alignment on ${unalignedCount} photo${unalignedCount === 1 ? '' : 's'}`}
          </button>
        )}
      </div>

      {/* "On This Day" / Growth Spotlight Card */}
      {spotlight && (
        <div className="bg-gradient-to-br from-white via-linen-50 to-gold-50/60 border border-linen-200 shadow-card rounded-3xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-gold-100/90 text-gold-600 border border-gold-200/70">
                <Sparkles className="w-3.5 h-3.5" />
                {spotlight.headline}
              </span>
              <span className="text-xs text-ink-500 font-medium tabular-nums">
                {spotlight.sublabel}
              </span>
            </div>
          </div>

          {babyName && (
            <h3 className="font-serif text-lg sm:text-xl font-semibold text-ink-900 mb-4">
              Look how much {babyName} has grown
            </h3>
          )}

          <div className="grid grid-cols-2 gap-3 sm:gap-5 mb-5 sm:px-2">
            <div className="bg-white rounded-2xl p-2 sm:p-2.5 border border-linen-200/90 shadow-soft sm:-rotate-1 hover:rotate-0 transition-transform duration-300">
              <div className="aspect-[4/5] rounded-xl overflow-hidden bg-linen-100 mb-2">
                <img
                  src={getPhotoDisplayUrl(spotlight.thenPhoto)}
                  alt={`Photo from ${spotlight.thenPhoto.upload_date}`}
                  className={`w-full h-full object-cover ${privacyMode ? 'blur-2xl' : ''}`}
                  loading="lazy"
                />
              </div>
              <div className="px-0.5">
                <p className="text-xs font-semibold text-ink-900 truncate tabular-nums">
                  {formatShortDate(spotlight.thenPhoto.upload_date)}
                </p>
                {spotlightThenAge && (
                  <p className="text-[11px] text-ink-500 truncate tabular-nums">{spotlightThenAge} old</p>
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl p-2 sm:p-2.5 border border-linen-200/90 shadow-soft sm:rotate-1 hover:rotate-0 transition-transform duration-300">
              <div className="aspect-[4/5] rounded-xl overflow-hidden bg-linen-100 mb-2">
                <img
                  src={getPhotoDisplayUrl(spotlight.nowPhoto)}
                  alt={`Photo from ${spotlight.nowPhoto.upload_date}`}
                  className={`w-full h-full object-cover ${privacyMode ? 'blur-2xl' : ''}`}
                  loading="lazy"
                />
              </div>
              <div className="px-0.5">
                <p className="text-xs font-semibold text-ink-900 truncate tabular-nums">
                  {formatRelativeDate(spotlight.nowPhoto.upload_date, todayStr)}
                </p>
                {spotlightNowAge && (
                  <p className="text-[11px] text-ink-500 truncate tabular-nums">{spotlightNowAge} old</p>
                )}
              </div>
            </div>
          </div>

          {onComparePair && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onComparePair(spotlight.thenPhoto.id, spotlight.nowPhoto.id);
                }}
                className="w-full sm:w-auto py-2.5 px-6 bg-primary-50 hover:bg-primary-100/90 active:bg-primary-100 border border-primary-200 text-primary-700 font-semibold text-sm rounded-full transition-colors flex items-center justify-center gap-2 shadow-soft min-h-[44px]"
              >
                <ArrowLeftRight className="w-4 h-4" />
                <span>Compare Side-by-Side</span>
              </button>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 md:gap-4">
        {visiblePhotos.map((photo) => {
          // Comment chip metadata — computed inline so we don't churn the JSX
          // object identity per render.
          let chipEmoji = '';
          if (photo.metadata && typeof photo.metadata === 'object') {
            const metadata = photo.metadata as Record<string, unknown>;
            const note = ('note' in metadata && metadata.note) ? String(metadata.note) : '';
            if (note.trim()) {
              chipEmoji = ('emoji' in metadata && metadata.emoji) ? String(metadata.emoji) : '💬';
            }
          }

          // Plain <div role="button"> with CSS transitions instead of framer-motion per
          // tile (and avoiding nested <button> with ImageWithRetry's retry control).
          const isToday = photo.upload_date === todayStr;
          const photoAgeLabel = settings?.baby_birthdate
            ? formatAge(calculateAge(settings.baby_birthdate, photo.upload_date))
            : null;

          return (
            <div
              key={photo.id}
              role="button"
              tabIndex={0}
              aria-label={`View photo from ${formatShortDate(photo.upload_date)}`}
              onClick={(e) => handlePhotoClick(photo, e)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  handlePhotoClick(photo, e);
                }
              }}
              className={`relative aspect-[4/5] rounded-2xl overflow-hidden bg-linen-100 shadow-soft hover:shadow-elevated active:scale-[0.98] hover:-translate-y-0.5 transition-all duration-200 cursor-pointer group select-none touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                isToday ? 'ring-2 ring-primary-500 ring-offset-2 ring-offset-linen-50' : ''
              }`}
            >
              {/* Smooth warm linen placeholder */}
              <div className="absolute inset-0 bg-linen-100" />

              <ImageWithRetry
                src={getPhotoDisplayUrl(photo)}
                alt={`Photo from ${photo.upload_date}`}
                className="relative w-full h-full object-cover transition-opacity duration-300"
                privacyMode={privacyMode}
              />

              {chipEmoji && (
                <div className="absolute top-2.5 right-2.5 bg-white/95 border border-linen-200/80 text-ink-900 px-2 py-0.5 rounded-full flex items-center shadow-soft">
                  <span className="text-sm leading-snug">{chipEmoji}</span>
                </div>
              )}

              {/* Soft bottom gradient scrim for legible white date/age captions */}
              <div className="absolute inset-0 bg-gradient-to-t from-ink-900/75 via-ink-900/15 to-transparent transition-opacity pointer-events-none">
                <div className="absolute bottom-0 left-0 right-0 p-2.5 md:p-3 text-left">
                  <p className="text-white text-xs md:text-sm font-semibold tabular-nums leading-tight drop-shadow-sm">
                    {formatRelativeDate(photo.upload_date)}
                  </p>
                  {photoAgeLabel && (
                    <p className="text-white/80 text-[11px] tabular-nums leading-tight mt-0.5 truncate">
                      {photoAgeLabel}
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {remainingCount > 0 && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
            className="px-6 py-3 bg-white hover:bg-linen-50 active:bg-linen-100 border border-linen-200 rounded-2xl text-sm font-semibold text-ink-700 shadow-soft transition-colors min-h-[44px] tabular-nums"
          >
            Show more photos ({remainingCount} remaining)
          </button>
        </div>
      )}

      {/* Photo Overlay - Lazy loaded */}
      {isOverlayOpen && (
        <Suspense fallback={null}>
          <PhotoOverlay
            photos={photos}
            isOpen={isOverlayOpen}
            onClose={() => setIsOverlayOpen(false)}
          />
        </Suspense>
      )}

      {/* Photo Bottom Sheet — lazy: only mounts after the first photo click */}
      {(isBottomSheetOpen || selectedPhoto) && (
        <Suspense fallback={null}>
          <PhotoBottomSheet
            photo={selectedPhoto}
            isOpen={isBottomSheetOpen}
            onClose={() => {
              setIsBottomSheetOpen(false);
              setSelectedPhoto(null);
            }}
            onDelete={() => {
              if (selectedPhoto) {
                setPhotoToDelete(selectedPhoto);
              }
            }}
          />
        </Suspense>
      )}

      {/* Delete Confirmation Modal — lazy: only mounts after a delete tap */}
      {photoToDelete && (
        <Suspense fallback={null}>
          <DeleteConfirmModal
            photo={photoToDelete}
            isOpen={!!photoToDelete}
            onClose={() => setPhotoToDelete(null)}
            onConfirm={async () => {
              if (!photoToDelete) return;

              // If another photo was still in its 5s undo window, commit it now.
              if (pendingDeleteRef.current) {
                const prev = pendingDeleteRef.current;
                clearTimeout(prev.timer);
                pendingDeleteRef.current = null;
                void deletePhoto(prev.photo.id).catch((err) => {
                  logger.error('Failed to commit previous pending delete', {
                    error: err instanceof Error ? err.message : String(err),
                    photoId: prev.photo.id,
                  }, 'PhotoGallery');
                  restorePhoto(prev.photo);
                });
              }

              const photoToRestore = photoToDelete;
              const photoDate = formatRelativeDate(photoToRestore.upload_date);

              // Optimistically hide immediately; real DELETE fires after 5s unless undone.
              softHidePhoto(photoToRestore.id);
              setPhotoToDelete(null);
              triggerHaptic('warning');

              const timer = setTimeout(async () => {
                if (pendingDeleteRef.current?.photo.id === photoToRestore.id) {
                  pendingDeleteRef.current = null;
                }
                try {
                  await deletePhoto(photoToRestore.id);
                } catch (error) {
                  logger.error('Failed to delete photo', {
                    error: error instanceof Error ? error.message : String(error),
                    photoId: photoToRestore.id,
                  }, 'PhotoGallery');
                  restorePhoto(photoToRestore);
                  if (showToast) {
                    showToast('Failed to delete photo — restored to gallery', 'error');
                  }
                }
              }, 5000);

              pendingDeleteRef.current = { photo: photoToRestore, timer };

              if (showToast) {
                showToast(
                  `Photo from ${photoDate} deleted`,
                  'info',
                  'UNDO',
                  () => {
                    if (pendingDeleteRef.current?.photo.id === photoToRestore.id) {
                      clearTimeout(pendingDeleteRef.current.timer);
                      pendingDeleteRef.current = null;
                      restorePhoto(photoToRestore);
                      triggerHaptic('success');
                    }
                  }
                );
              }
            }}
            deleting={deleting}
          />
        </Suspense>
      )}
    </div>
  );
}
