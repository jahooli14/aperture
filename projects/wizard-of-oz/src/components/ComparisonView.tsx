import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeftRight,
  Calendar,
  Baby,
  Share2,
  Loader2,
  ChevronDown,
  ChevronUp,
  Check,
  Sparkles,
} from 'lucide-react';
import { usePhotoStore } from '../stores/usePhotoStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { ComparisonSlider } from './ComparisonSlider';
import { getPhotoDisplayUrl } from '../lib/photoUtils';
import { calculateAge, formatAge, formatAgeCompact } from '../lib/ageUtils';
import {
  parseLocalDate,
  formatDateForDisplay,
  formatShortDate,
  formatDuration,
} from '../lib/dateUtils';
import { exportComparisonCard, shareOrDownloadBlob } from '../lib/videoExport';
import { useToast } from '../hooks/useToast';
import { Toast } from './Toast';
import type { Database } from '../types/database';

type Photo = Database['public']['Tables']['photos']['Row'];

interface ComparisonViewProps {
  initialPhoto1Id?: string;
  initialPhoto2Id?: string;
}

interface QuickPreset {
  id: string;
  label: string;
  photo1: Photo;
  photo2: Photo;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

function calculateDaysBetween(photo1: Photo, photo2: Photo): number {
  const date1 = parseLocalDate(photo1.upload_date);
  const date2 = parseLocalDate(photo2.upload_date);
  const diffTime = Math.abs(date2.getTime() - date1.getTime());
  return Math.round(diffTime / MS_PER_DAY);
}

function slugifyFilename(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'pupils';
}

export function ComparisonView({
  initialPhoto1Id,
  initialPhoto2Id,
}: ComparisonViewProps = {}) {
  const { photos } = usePhotoStore();
  const { settings } = useSettingsStore();
  const { toast, showToast, hideToast } = useToast();

  const [selectedPhoto1, setSelectedPhoto1] = useState<Photo | null>(null);
  const [selectedPhoto2, setSelectedPhoto2] = useState<Photo | null>(null);
  const [sliderPosition, setSliderPosition] = useState(50);
  const [activePickerSlot, setActivePickerSlot] = useState<'then' | 'now' | null>(null);
  const [isExportingCard, setIsExportingCard] = useState(false);

  // Oldest -> Newest for preset calculations
  const sortedAsc = useMemo(
    () => [...photos].sort((a, b) => a.upload_date.localeCompare(b.upload_date)),
    [photos]
  );

  // Newest -> Oldest for visual thumbnail picker
  const sortedDesc = useMemo(() => [...sortedAsc].reverse(), [sortedAsc]);

  // Apply initialPhoto1Id / initialPhoto2Id when provided, or default to oldest vs newest
  useEffect(() => {
    if (sortedAsc.length < 2) return;

    const match1 = initialPhoto1Id
      ? sortedAsc.find((p) => p.id === initialPhoto1Id) ?? null
      : null;
    const match2 = initialPhoto2Id
      ? sortedAsc.find((p) => p.id === initialPhoto2Id) ?? null
      : null;

    if (match1 || match2) {
      setSelectedPhoto1(match1 ?? sortedAsc[0]);
      setSelectedPhoto2(match2 ?? sortedAsc[sortedAsc.length - 1]);
      return;
    }

    setSelectedPhoto1((prev) => {
      if (prev && sortedAsc.some((p) => p.id === prev.id)) return prev;
      return sortedAsc[0];
    });
    setSelectedPhoto2((prev) => {
      if (prev && sortedAsc.some((p) => p.id === prev.id)) return prev;
      return sortedAsc[sortedAsc.length - 1];
    });
  }, [sortedAsc, initialPhoto1Id, initialPhoto2Id]);

  // Compute Quick-Compare preset chips (only rendering chips that yield two distinct photos)
  const quickPresets = useMemo<QuickPreset[]>(() => {
    if (sortedAsc.length < 2) return [];

    const oldest = sortedAsc[0];
    const latest = sortedAsc[sortedAsc.length - 1];
    if (oldest.id === latest.id) return [];

    const presets: QuickPreset[] = [
      {
        id: 'first-vs-latest',
        label: 'First vs Latest',
        photo1: oldest,
        photo2: latest,
      },
    ];

    const latestMs = parseLocalDate(latest.upload_date).getTime();
    const oldestMs = parseLocalDate(oldest.upload_date).getTime();
    const totalSpanDays = Math.round((latestMs - oldestMs) / MS_PER_DAY);

    const offsets: Array<{ id: string; label: string; days: number }> = [
      { id: '1m', label: '1 Month Ago', days: 30 },
      { id: '3m', label: '3 Months Ago', days: 90 },
      { id: '6m', label: '6 Months Ago', days: 180 },
      { id: '1y', label: '1 Year Ago', days: 365 },
    ];

    for (const { id, label, days } of offsets) {
      // Only offer this preset once the album spans at least ~70% of the requested window
      if (totalSpanDays < Math.round(days * 0.7)) continue;

      const targetMs = latestMs - days * MS_PER_DAY;
      let closest: Photo | null = null;
      let bestDiff = Infinity;

      for (const candidate of sortedAsc) {
        if (candidate.id === latest.id) continue;
        const diff = Math.abs(parseLocalDate(candidate.upload_date).getTime() - targetMs);
        if (diff < bestDiff) {
          bestDiff = diff;
          closest = candidate;
        }
      }

      if (closest && closest.id !== latest.id) {
        presets.push({
          id,
          label,
          photo1: closest,
          photo2: latest,
        });
      }
    }

    return presets;
  }, [sortedAsc]);

  const handleSwapPhotos = () => {
    setSelectedPhoto1(selectedPhoto2);
    setSelectedPhoto2(selectedPhoto1);
  };

  const handleShareKeepsakeCard = async () => {
    if (!selectedPhoto1 || !selectedPhoto2 || isExportingCard) return;

    setIsExportingCard(true);
    try {
      const days = calculateDaysBetween(selectedPhoto1, selectedPhoto2);
      const durationLabel = days === 0 ? 'Same day' : `${formatDuration(days)} apart`;

      const age1 = settings?.baby_birthdate
        ? formatAge(calculateAge(settings.baby_birthdate, selectedPhoto1.upload_date))
        : undefined;
      const age2 = settings?.baby_birthdate
        ? formatAge(calculateAge(settings.baby_birthdate, selectedPhoto2.upload_date))
        : undefined;

      const blob = await exportComparisonCard({
        photo1Url: getPhotoDisplayUrl(selectedPhoto1),
        photo2Url: getPhotoDisplayUrl(selectedPhoto2),
        date1: selectedPhoto1.upload_date,
        date2: selectedPhoto2.upload_date,
        age1,
        age2,
        durationLabel,
        babyName: settings?.baby_name?.trim() || undefined,
      });

      const baseName = slugifyFilename(settings?.baby_name?.trim() || 'pupils');
      const filename = `${baseName}-then-vs-now.png`;
      const shareTitle = settings?.baby_name?.trim()
        ? `${settings.baby_name.trim()} — Then & Now`
        : 'Then & Now';

      const outcome = await shareOrDownloadBlob(blob, filename, shareTitle);
      showToast(
        outcome === 'shared'
          ? 'Keepsake card shared!'
          : 'Keepsake card saved to your device!',
        'success'
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      const message =
        error instanceof Error ? error.message : 'Could not create keepsake card.';
      showToast(message, 'error');
    } finally {
      setIsExportingCard(false);
    }
  };

  const babyName = settings?.baby_name?.trim() || '';
  const headingText = babyName ? `See how ${babyName} has grown` : 'Compare Photos';

  const getAgeLabel = (photo: Photo | null): string | null => {
    if (!photo || !settings?.baby_birthdate) return null;
    return formatAge(calculateAge(settings.baby_birthdate, photo.upload_date));
  };

  const handleSelectFromStrip = (photo: Photo) => {
    if (activePickerSlot === 'then') {
      setSelectedPhoto1(photo);
    } else if (activePickerSlot === 'now') {
      setSelectedPhoto2(photo);
    }
    setActivePickerSlot(null);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-5 sm:p-7"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-600 mb-1">
            Then vs Now
          </p>
          <h2 className="text-2xl sm:text-3xl font-serif font-semibold text-ink-900">
            {headingText}
          </h2>
        </div>

        {selectedPhoto1 && selectedPhoto2 && (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleSwapPhotos}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-linen-100 hover:bg-linen-200/80 text-ink-700 border border-linen-200 rounded-full transition-colors text-sm font-medium min-h-[40px]"
            >
              <ArrowLeftRight className="w-4 h-4 text-ink-500" />
              <span>Swap</span>
            </button>

            <button
              type="button"
              onClick={handleShareKeepsakeCard}
              disabled={isExportingCard}
              className="flex items-center gap-2 px-4 sm:px-5 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-full shadow-warm transition-all text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed min-h-[40px]"
            >
              {isExportingCard ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creating…</span>
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4" />
                  <span>Share Keepsake Card</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {photos.length < 2 ? (
        <div className="text-center py-14 px-4 bg-linen-50/70 rounded-2xl border border-linen-200/80">
          <div className="text-5xl mb-4">📸</div>
          <h3 className="text-xl font-serif font-semibold text-ink-900 mb-2">
            Not enough photos yet
          </h3>
          <p className="text-sm text-ink-500 max-w-sm mx-auto">
            Add at least two portraits to compare moments side by side and create keepsake cards.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Quick-Compare Preset Chips */}
          {quickPresets.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
              <Sparkles className="w-4 h-4 text-gold-500 flex-shrink-0" />
              {quickPresets.map((preset) => {
                const isActive =
                  selectedPhoto1?.id === preset.photo1.id &&
                  selectedPhoto2?.id === preset.photo2.id;

                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setSelectedPhoto1(preset.photo1);
                      setSelectedPhoto2(preset.photo2);
                      setActivePickerSlot(null);
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-all border ${
                      isActive
                        ? 'bg-primary-600 text-white border-primary-600 shadow-warm'
                        : 'bg-white text-ink-700 border-linen-200 hover:border-primary-300 shadow-soft'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Compact Selected-Photo Cards (Then & Now) */}
          <div className="grid grid-cols-2 gap-3">
            {/* Then Card */}
            <button
              type="button"
              onClick={() =>
                setActivePickerSlot((prev) => (prev === 'then' ? null : 'then'))
              }
              className={`flex items-center gap-3 p-2.5 sm:p-3.5 rounded-2xl border text-left transition-all ${
                activePickerSlot === 'then'
                  ? 'border-primary-500 bg-primary-50/50 ring-2 ring-primary-200/80 shadow-soft'
                  : 'border-linen-200 bg-linen-50/70 hover:border-primary-300 hover:bg-linen-50'
              }`}
              aria-expanded={activePickerSlot === 'then'}
            >
              {selectedPhoto1 ? (
                <img
                  src={getPhotoDisplayUrl(selectedPhoto1)}
                  alt={`Then photo from ${formatDateForDisplay(selectedPhoto1.upload_date)}`}
                  className="w-12 aspect-[4/5] rounded-xl object-cover flex-shrink-0 shadow-soft bg-linen-100 ring-1 ring-linen-200/80"
                />
              ) : (
                <div className="w-12 aspect-[4/5] rounded-xl bg-linen-200/70 flex-shrink-0" />
              )}

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-primary-600">
                    Then
                  </span>
                  {activePickerSlot === 'then' ? (
                    <ChevronUp className="w-4 h-4 text-primary-600 flex-shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-ink-400 flex-shrink-0" />
                  )}
                </div>
                <p className="text-xs sm:text-sm font-semibold text-ink-900 truncate mt-0.5 tabular-nums">
                  {selectedPhoto1
                    ? formatDateForDisplay(selectedPhoto1.upload_date)
                    : 'Choose photo'}
                </p>
                {getAgeLabel(selectedPhoto1) && (
                  <p className="text-[11px] text-ink-500 truncate tabular-nums">
                    {getAgeLabel(selectedPhoto1)}
                  </p>
                )}
              </div>
            </button>

            {/* Now Card */}
            <button
              type="button"
              onClick={() =>
                setActivePickerSlot((prev) => (prev === 'now' ? null : 'now'))
              }
              className={`flex items-center gap-3 p-2.5 sm:p-3.5 rounded-2xl border text-left transition-all ${
                activePickerSlot === 'now'
                  ? 'border-primary-500 bg-primary-50/50 ring-2 ring-primary-200/80 shadow-soft'
                  : 'border-linen-200 bg-linen-50/70 hover:border-primary-300 hover:bg-linen-50'
              }`}
              aria-expanded={activePickerSlot === 'now'}
            >
              {selectedPhoto2 ? (
                <img
                  src={getPhotoDisplayUrl(selectedPhoto2)}
                  alt={`Now photo from ${formatDateForDisplay(selectedPhoto2.upload_date)}`}
                  className="w-12 aspect-[4/5] rounded-xl object-cover flex-shrink-0 shadow-soft bg-linen-100 ring-1 ring-linen-200/80"
                />
              ) : (
                <div className="w-12 aspect-[4/5] rounded-xl bg-linen-200/70 flex-shrink-0" />
              )}

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gold-600">
                    Now
                  </span>
                  {activePickerSlot === 'now' ? (
                    <ChevronUp className="w-4 h-4 text-primary-600 flex-shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-ink-400 flex-shrink-0" />
                  )}
                </div>
                <p className="text-xs sm:text-sm font-semibold text-ink-900 truncate mt-0.5 tabular-nums">
                  {selectedPhoto2
                    ? formatDateForDisplay(selectedPhoto2.upload_date)
                    : 'Choose photo'}
                </p>
                {getAgeLabel(selectedPhoto2) && (
                  <p className="text-[11px] text-ink-500 truncate tabular-nums">
                    {getAgeLabel(selectedPhoto2)}
                  </p>
                )}
              </div>
            </button>
          </div>

          {/* Expandable Visual Thumbnail Strip Picker */}
          <AnimatePresence>
            {activePickerSlot && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <div className="rounded-2xl p-3.5 border border-linen-200 bg-linen-50/90 shadow-soft">
                  <div className="flex items-center justify-between mb-2.5 px-1">
                    <p className="text-xs font-semibold text-ink-700">
                      Pick a photo for{' '}
                      <span className="uppercase tracking-wider text-primary-600">
                        {activePickerSlot === 'then' ? 'Then (Left)' : 'Now (Right)'}
                      </span>{' '}
                      <span className="text-ink-400 font-normal tabular-nums">
                        · {sortedDesc.length} photos
                      </span>
                    </p>
                    <button
                      type="button"
                      onClick={() => setActivePickerSlot(null)}
                      className="text-xs font-semibold text-primary-600 hover:text-primary-700 px-2 py-0.5 rounded-full hover:bg-primary-50 transition-colors"
                    >
                      Done
                    </button>
                  </div>

                  <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-2 pt-0.5 px-0.5 snap-x">
                    {sortedDesc.map((photo) => {
                      const isCurrentSlotSelected =
                        activePickerSlot === 'then'
                          ? selectedPhoto1?.id === photo.id
                          : selectedPhoto2?.id === photo.id;
                      const compactAge = settings?.baby_birthdate
                        ? formatAgeCompact(
                            calculateAge(settings.baby_birthdate, photo.upload_date)
                          )
                        : null;

                      return (
                        <button
                          key={photo.id}
                          type="button"
                          onClick={() => handleSelectFromStrip(photo)}
                          className={`group flex-shrink-0 w-20 sm:w-22 snap-start rounded-2xl p-1.5 transition-all text-left ${
                            isCurrentSlotSelected
                              ? 'bg-primary-600 text-white shadow-warm ring-2 ring-primary-300'
                              : 'bg-white hover:bg-linen-50 text-ink-700 border border-linen-200 hover:border-primary-300 shadow-soft'
                          }`}
                        >
                          <div className="relative aspect-[4/5] w-full rounded-xl overflow-hidden bg-linen-100">
                            <img
                              src={getPhotoDisplayUrl(photo)}
                              alt={`Photo from ${formatDateForDisplay(photo.upload_date)}`}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover"
                            />
                            {isCurrentSlotSelected && (
                              <div className="absolute top-1 right-1 w-5 h-5 rounded-full bg-white text-primary-600 flex items-center justify-center shadow">
                                <Check className="w-3 h-3 stroke-[3]" />
                              </div>
                            )}
                          </div>
                          <div className="mt-1.5 px-0.5">
                            <p
                              className={`text-[11px] font-semibold truncate tabular-nums ${
                                isCurrentSlotSelected ? 'text-white' : 'text-ink-900'
                              }`}
                            >
                              {formatShortDate(photo.upload_date)}
                            </p>
                            {compactAge && (
                              <p
                                className={`text-[10px] truncate tabular-nums ${
                                  isCurrentSlotSelected
                                    ? 'text-primary-100'
                                    : 'text-ink-500'
                                }`}
                              >
                                {compactAge}
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Comparison Slider & Metadata */}
          {selectedPhoto1 && selectedPhoto2 ? (
            <div className="space-y-5 pt-1">
              <ComparisonSlider
                photo1={selectedPhoto1}
                photo2={selectedPhoto2}
                position={sliderPosition}
                onPositionChange={setSliderPosition}
                age1={getAgeLabel(selectedPhoto1)}
                age2={getAgeLabel(selectedPhoto2)}
              />

              {/* Metadata Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Time Difference */}
                <div className="flex items-center gap-3.5 p-4 bg-linen-50/80 rounded-2xl border border-linen-200/90">
                  <div className="flex-shrink-0 w-10 h-10 bg-primary-50 border border-primary-100 rounded-full flex items-center justify-center">
                    <Calendar className="w-5 h-5 text-primary-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">
                      Time Between Photos
                    </p>
                    <p className="text-base font-serif font-semibold text-ink-900 mt-0.5 tabular-nums">
                      {(() => {
                        const days = calculateDaysBetween(selectedPhoto1, selectedPhoto2);
                        return days === 0 ? 'Same day' : `${formatDuration(days)} apart`;
                      })()}
                    </p>
                  </div>
                </div>

                {/* Age Comparison - only show if birthdate is set */}
                {settings?.baby_birthdate && (() => {
                  const age1 = calculateAge(
                    settings.baby_birthdate,
                    selectedPhoto1.upload_date
                  );
                  const age2 = calculateAge(
                    settings.baby_birthdate,
                    selectedPhoto2.upload_date
                  );

                  return (
                    <div className="flex items-start gap-3.5 p-4 bg-linen-50/80 rounded-2xl border border-linen-200/90">
                      <div className="flex-shrink-0 w-10 h-10 bg-gold-50 border border-gold-200/80 rounded-full flex items-center justify-center">
                        <Baby className="w-5 h-5 text-gold-600" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500">
                          Ages in Photos
                        </p>
                        <div className="grid grid-cols-2 gap-2 mt-1">
                          <div className="min-w-0">
                            <p className="text-[11px] text-ink-400">Then</p>
                            <p className="text-sm font-semibold text-ink-900 truncate tabular-nums">
                              {formatAge(age1)}
                            </p>
                          </div>
                          <div className="min-w-0">
                            <p className="text-[11px] text-ink-400">Now</p>
                            <p className="text-sm font-semibold text-ink-900 truncate tabular-nums">
                              {formatAge(age2)}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Instructions */}
              <div className="text-center pt-1">
                <p className="text-xs sm:text-sm text-ink-400">
                  Drag the slider or tap anywhere on the portrait to compare
                </p>
              </div>
            </div>
          ) : (
            <div className="text-center py-12 border-2 border-dashed border-linen-200 rounded-2xl bg-linen-50/40">
              <div className="text-4xl mb-3">👆</div>
              <p className="text-sm text-ink-500">
                Select two photos above to start comparing
              </p>
            </div>
          )}
        </div>
      )}

      <Toast
        message={toast.message}
        type={toast.type}
        isVisible={toast.isVisible}
        onClose={hideToast}
      />
    </motion.div>
  );
}
