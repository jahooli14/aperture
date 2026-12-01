import { useState, useMemo, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Upload, Sparkles, MapPin, Calendar, Clock, Plus } from 'lucide-react';
import { usePhotoStore } from '../stores/usePhotoStore';
import { useMilestoneStore } from '../stores/useMilestoneStore';
import { usePlaceStore } from '../stores/usePlaceStore';
import { getPhotoDisplayUrl } from '../lib/photoUtils';
import { getTodayLocalDateString, toLocalDateString } from '../lib/dateUtils';
import { milestones } from '../data/milestones';

interface CalendarViewProps {
  onUploadClick?: () => void;
  onUploadForDate?: (date: string) => void;
}

export function CalendarView({ onUploadClick, onUploadForDate }: CalendarViewProps = {}) {
  const { photos, fetchPhotos } = usePhotoStore();
  const { achievements, fetchAchievements } = useMilestoneStore();
  const { photoPlaces, places, placeVisits, fetchPhotoPlaces, fetchPlaces, fetchPlaceVisits } = usePlaceStore();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'calendar' | 'timeline'>('calendar');

  // Fetch photos, places, achievements, and visits on mount
  useEffect(() => {
    fetchPhotos();
    fetchPhotoPlaces();
    fetchPlaces();
    fetchAchievements();
    fetchPlaceVisits();
  }, [fetchPhotos, fetchPhotoPlaces, fetchPlaces, fetchAchievements, fetchPlaceVisits]);

  // Get milestones by date
  const milestonesByDate = useMemo(() => {
    const map = new Map<string, typeof achievements>();
    achievements.forEach(achievement => {
      const date = achievement.achieved_date;
      if (!map.has(date)) {
        map.set(date, []);
      }
      map.get(date)!.push(achievement);
    });
    return map;
  }, [achievements]);

  // Get photo map by date
  const photosByDate = useMemo(() => {
    const map = new Map<string, typeof photos[0]>();
    photos.forEach(photo => {
      map.set(photo.upload_date, photo);
    });
    return map;
  }, [photos]);

  // Get places by date (based on photo_places)
  const placesByDate = useMemo(() => {
    const map = new Map<string, typeof places>();
    photoPlaces.forEach(photoPlace => {
      const photo = photos.find(p => p.id === photoPlace.photo_id);
      if (photo) {
        const date = photo.upload_date;
        const place = places.find(p => p.id === photoPlace.place_id);
        if (place) {
          if (!map.has(date)) {
            map.set(date, []);
          }
          map.get(date)!.push(place);
        }
      }
    });
    return map;
  }, [photoPlaces, photos, places]);

  // Get visits by date
  const visitsByDate = useMemo(() => {
    const map = new Map<string, typeof placeVisits>();
    placeVisits.forEach(visit => {
      const date = visit.visit_date;
      if (!map.has(date)) {
        map.set(date, []);
      }
      map.get(date)!.push(visit);
    });
    return map;
  }, [placeVisits]);

  // Get calendar data for current month
  const calendarData = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startDayOfWeek = firstDay.getDay();

    const days: Array<{ date: number; dateString: string; hasPhoto: boolean } | null> = [];

    // Add empty slots for days before month starts
    for (let i = 0; i < startDayOfWeek; i++) {
      days.push(null);
    }

    // Add days of month
    for (let day = 1; day <= daysInMonth; day++) {
      // Create date string directly to avoid timezone issues
      // Database stores YYYY-MM-DD format, so we should match that exactly
      const dateString = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      days.push({
        date: day,
        dateString,
        hasPhoto: photosByDate.has(dateString),
      });
    }

    return days;
  }, [currentDate, photosByDate]);

  const monthName = currentDate.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric'
  });

  const goToPreviousMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1));
    setSelectedDate(null);
  };

  const goToNextMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1));
    setSelectedDate(null);
  };

  const goToToday = () => {
    setCurrentDate(new Date());
    setSelectedDate(null);
  };

  const today = getTodayLocalDateString();
  const minUploadDate = useMemo(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 5);
    return toLocalDateString(d);
  }, []);

  const handleDateClick = (dateString: string) => {
    if (photosByDate.has(dateString)) {
      setSelectedDate(selectedDate === dateString ? null : dateString);
    } else if (onUploadForDate && dateString <= today && dateString >= minUploadDate) {
      onUploadForDate(dateString);
    }
  };

  const selectedPhoto = selectedDate ? photosByDate.get(selectedDate) : null;
  const hasTodayPhoto = photosByDate.has(today);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-4 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h2 className="text-2xl sm:text-3xl font-serif font-semibold text-ink-900">
          {viewMode === 'calendar' ? 'Calendar' : 'Journal'}
        </h2>
        <div className="flex items-center gap-2.5">
          {/* Warm Pill View Toggle */}
          <div className="flex gap-1 bg-linen-100 p-1 rounded-full border border-linen-200/80">
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-all flex items-center gap-1.5 ${
                viewMode === 'calendar'
                  ? 'bg-white text-ink-900 shadow-soft'
                  : 'text-ink-500 hover:text-ink-900'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              Calendar
            </button>
            <button
              type="button"
              onClick={() => setViewMode('timeline')}
              className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-all flex items-center gap-1.5 ${
                viewMode === 'timeline'
                  ? 'bg-white text-ink-900 shadow-soft'
                  : 'text-ink-500 hover:text-ink-900'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              Timeline
            </button>
          </div>

          <button
            type="button"
            onClick={goToToday}
            className="text-xs sm:text-sm text-primary-700 hover:text-primary-800 bg-linen-100 hover:bg-linen-200/70 border border-linen-200/80 px-3.5 py-1.5 rounded-full font-medium whitespace-nowrap transition-colors"
          >
            Today
          </button>
        </div>
      </div>

      {/* Upload Today's Photo Banner - show if no photo for today */}
      {!hasTodayPhoto && onUploadClick && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          className="mb-6 bg-gradient-to-br from-primary-50/90 via-linen-50 to-gold-50/60 border border-primary-200/70 rounded-2xl p-4 sm:p-5 shadow-soft"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex-1 min-w-0">
              <h3 className="text-lg font-serif font-semibold text-ink-900 mb-0.5">
                Today's Portrait
              </h3>
              <p className="text-xs sm:text-sm text-ink-500 tabular-nums">
                {new Date().toLocaleDateString('en-US', {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric'
                })}
              </p>
            </div>
            <motion.button
              type="button"
              onClick={onUploadClick}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              className="flex items-center gap-2 bg-primary-600 hover:bg-primary-700 text-white px-4 sm:px-5 py-2.5 rounded-full font-semibold text-sm shadow-warm transition-colors flex-shrink-0"
            >
              <Upload className="w-4 h-4" />
              <span className="hidden sm:inline">Upload Photo</span>
              <span className="sm:hidden">Upload</span>
            </motion.button>
          </div>
        </motion.div>
      )}

      {viewMode === 'calendar' ? (
        <>
          {/* Month Navigation */}
          <div className="flex items-center justify-between mb-5">
            <button
              type="button"
              onClick={goToPreviousMonth}
              className="p-2 text-ink-700 hover:bg-linen-100 rounded-full transition-colors border border-transparent hover:border-linen-200"
              aria-label="Previous month"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>

            <h3 className="text-lg sm:text-xl font-serif font-semibold text-ink-900">
              {monthName}
            </h3>

            <button
              type="button"
              onClick={goToNextMonth}
              className="p-2 text-ink-700 hover:bg-linen-100 rounded-full transition-colors border border-transparent hover:border-linen-200"
              aria-label="Next month"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>

          {/* Calendar Grid */}
          <div className="mb-6">
            {/* Day headers */}
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-2">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                <div
                  key={day}
                  className="text-center text-[11px] font-semibold uppercase tracking-wider text-ink-400 py-1.5"
                >
                  {day}
                </div>
              ))}
            </div>

            {/* Calendar days */}
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
              {calendarData.map((day, index) => {
                if (!day) {
                  return <div key={`empty-${index}`} className="aspect-square" />;
                }

                const isToday = day.dateString === today;
                const isSelected = day.dateString === selectedDate;
                const dayPhoto = photosByDate.get(day.dateString);
                const hasPhoto = Boolean(dayPhoto);
                const canUploadEmpty =
                  !hasPhoto &&
                  !!onUploadForDate &&
                  day.dateString <= today &&
                  day.dateString >= minUploadDate;
                const hasMilestone = milestonesByDate.has(day.dateString);
                const hasPlace = placesByDate.has(day.dateString);

                return (
                  <motion.button
                    key={day.dateString}
                    type="button"
                    onClick={() => handleDateClick(day.dateString)}
                    disabled={!hasPhoto && !canUploadEmpty}
                    whileHover={hasPhoto || canUploadEmpty ? { scale: 1.04 } : {}}
                    whileTap={hasPhoto || canUploadEmpty ? { scale: 0.96 } : {}}
                    aria-label={
                      canUploadEmpty
                        ? `Add photo for ${day.dateString}`
                        : `${day.dateString}${hasPhoto ? ' (has photo)' : ''}`
                    }
                    title={canUploadEmpty ? 'Tap to add a photo for this day' : undefined}
                    className={`
                      aspect-square rounded-xl text-xs sm:text-sm font-medium tabular-nums transition-all relative group overflow-hidden flex items-center justify-center
                      ${isSelected ? 'ring-2 ring-primary-600 ring-offset-2 ring-offset-white shadow-warm' : ''}
                      ${isToday && !isSelected ? 'ring-2 ring-primary-400/80 ring-offset-1 ring-offset-white' : ''}
                      ${hasPhoto ? 'bg-linen-100 shadow-soft cursor-pointer' : ''}
                      ${canUploadEmpty ? 'text-ink-500 border border-dashed border-linen-200 hover:border-primary-300 hover:bg-primary-50/40 hover:text-primary-700 cursor-pointer' : ''}
                      ${!hasPhoto && !canUploadEmpty ? 'text-ink-400/45 cursor-default bg-linen-50/40' : ''}
                    `}
                  >
                    {dayPhoto ? (
                      <>
                        <img
                          src={getPhotoDisplayUrl(dayPhoto)}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <div
                          className={`absolute inset-0 transition-colors ${
                            isSelected
                              ? 'bg-primary-900/25'
                              : 'bg-gradient-to-t from-ink-900/55 via-ink-900/10 to-transparent'
                          }`}
                        />
                        <span className="relative z-10 mt-auto mb-1 px-1.5 py-0.5 rounded-full bg-ink-900/55 backdrop-blur-xs text-[11px] font-semibold text-linen-50 leading-none">
                          {day.date}
                        </span>
                      </>
                    ) : (
                      <span>{day.date}</span>
                    )}

                    {canUploadEmpty && (
                      <span className="absolute bottom-1 right-1 opacity-40 group-hover:opacity-100 transition-opacity text-primary-600">
                        <Plus className="w-3 h-3" />
                      </span>
                    )}

                    {/* Delicate gold / sage indicator dots */}
                    {(hasMilestone || hasPlace) && (
                      <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1">
                        {hasMilestone && (
                          <span
                            className="w-2 h-2 rounded-full bg-gold-500 ring-2 ring-white/90 shadow-sm"
                            aria-hidden="true"
                          />
                        )}
                        {hasPlace && (
                          <span
                            className="w-2 h-2 rounded-full bg-sage-500 ring-2 ring-white/90 shadow-sm"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                    )}
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Selected Photo Display */}
          {selectedPhoto && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="border-t border-linen-200 pt-5"
            >
              <div className="bg-linen-50/75 border border-linen-200/90 rounded-2xl p-4 sm:p-5">
                <div className="flex items-start gap-4">
                  <div className="flex-shrink-0 w-24 sm:w-28 aspect-[4/5] rounded-2xl overflow-hidden bg-linen-100 ring-1 ring-linen-200 shadow-soft">
                    <img
                      src={getPhotoDisplayUrl(selectedPhoto)}
                      alt={`Photo from ${selectedPhoto.upload_date}`}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <h4 className="font-serif font-semibold text-base sm:text-lg text-ink-900">
                        {new Date(selectedPhoto.upload_date + 'T00:00:00').toLocaleDateString('en-US', {
                          weekday: 'long',
                          month: 'long',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </h4>
                      <button
                        type="button"
                        onClick={() => setSelectedDate(null)}
                        className="p-1 text-ink-400 hover:text-ink-700 hover:bg-linen-200/60 rounded-full transition-colors"
                        aria-label="Close selected photo details"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>

                    <div className="space-y-2 text-sm text-ink-500">
                      {selectedPhoto.eye_coordinates && (
                        <p className="flex items-center gap-1.5 text-xs sm:text-sm text-sage-700">
                          <span className="w-4 h-4 rounded-full bg-sage-100 text-sage-600 inline-flex items-center justify-center text-[10px] font-bold">
                            ✓
                          </span>
                          Eyes detected and aligned
                        </p>
                      )}
                      {!selectedPhoto.eye_coordinates && (
                        <p className="flex items-center gap-1.5 text-xs sm:text-sm text-ink-500">
                          <span>📷</span>
                          Original photo (no alignment)
                        </p>
                      )}
                      {milestonesByDate.has(selectedPhoto.upload_date) && (
                        <div className="mt-3 p-3 bg-gold-50/90 border border-gold-200/80 rounded-xl">
                          <p className="flex items-center gap-1.5 text-xs font-semibold text-gold-600 uppercase tracking-wider mb-1">
                            <Sparkles className="w-3.5 h-3.5" fill="currentColor" />
                            Milestones Achieved
                          </p>
                          <ul className="text-xs sm:text-sm text-ink-700 space-y-0.5">
                            {milestonesByDate.get(selectedPhoto.upload_date)!.map(achievement => {
                              const milestone = milestones.find(m => m.id === achievement.milestone_id);
                              return (
                                <li key={achievement.id}>
                                  {milestone?.icon} {milestone?.title || achievement.milestone_id}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}
                      {placesByDate.has(selectedPhoto.upload_date) && (
                        <div className="mt-3 p-3 bg-sage-50/90 border border-sage-200/80 rounded-xl">
                          <p className="flex items-center gap-1.5 text-xs font-semibold text-sage-700 uppercase tracking-wider mb-1">
                            <MapPin className="w-3.5 h-3.5" fill="currentColor" />
                            Places
                          </p>
                          <ul className="text-xs sm:text-sm text-ink-700 space-y-0.5">
                            {placesByDate.get(selectedPhoto.upload_date)!.map(place => (
                              <li key={place.id}>
                                📍 {place.name}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* Stats */}
          <div className="mt-6 pt-4 border-t border-linen-200/80">
            <div className="flex items-center justify-between text-xs sm:text-sm tabular-nums">
              <span className="text-ink-500">
                <strong className="font-semibold text-ink-900">{photosByDate.size}</strong>{' '}
                {photosByDate.size === 1 ? 'portrait' : 'portraits'} in total
              </span>
              <span className="text-ink-500">
                <strong className="font-semibold text-ink-900">
                  {calendarData.filter(d => d?.hasPhoto).length}
                </strong>{' '}
                this month
              </span>
            </div>
          </div>
        </>
      ) : (
        // Timeline view
        <TimelineView
          photosByDate={photosByDate}
          milestonesByDate={milestonesByDate}
          placesByDate={placesByDate}
          visitsByDate={visitsByDate}
          places={places}
          onUploadClick={onUploadClick}
        />
      )}
    </motion.div>
  );
}

// Timeline view component
function TimelineView({
  photosByDate,
  milestonesByDate,
  placesByDate,
  visitsByDate,
  places,
  onUploadClick,
}: {
  photosByDate: Map<string, any>;
  milestonesByDate: Map<string, any>;
  placesByDate: Map<string, any>;
  visitsByDate: Map<string, any>;
  places: any[];
  onUploadClick?: () => void;
}) {
  // Extract memory note / custom day icon from a photo's metadata
  const getPhotoMemory = (photo: any): { note: string; emoji: string } | null => {
    if (!photo?.metadata || typeof photo.metadata !== 'object') return null;
    const meta = photo.metadata as Record<string, unknown>;
    const note = typeof meta.note === 'string' ? meta.note.trim() : '';
    const rawEmoji = typeof meta.emoji === 'string' ? meta.emoji.trim() : '';
    const hasCustomEmoji = rawEmoji.length > 0 && rawEmoji !== '💬';
    if (!note && !hasCustomEmoji) return null;
    return { note, emoji: rawEmoji || '💬' };
  };

  // Get all unique dates with milestones, places, visits, OR photo memory notes/day icons
  const allDates = useMemo(() => {
    const dateSet = new Set<string>();
    milestonesByDate.forEach((_, date) => dateSet.add(date));
    placesByDate.forEach((_, date) => dateSet.add(date));
    visitsByDate.forEach((_, date) => dateSet.add(date));
    photosByDate.forEach((photo, date) => {
      if (getPhotoMemory(photo)) {
        dateSet.add(date);
      }
    });
    return Array.from(dateSet).sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
  }, [milestonesByDate, placesByDate, visitsByDate, photosByDate]);


  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr + 'T00:00:00');
    return date.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const getCategoryIcon = (category: string) => {
    const icons: Record<string, string> = {
      pub: '🍺',
      restaurant: '🍽️',
      cafe: '☕',
      park: '🌳',
      beach: '🏖️',
      relative_house: '👨‍👩‍👧',
      nursery: '👶',
      playgroup: '🎨',
      soft_play: '🎪',
      attraction: '🎡',
      landmark: '🏛️',
      other: '📍',
    };
    return icons[category] || '📍';
  };

  // Helper function to count photos between two dates
  const getPhotoCountBetweenDates = (fromDate: string, toDate: string): number => {
    const from = new Date(fromDate).getTime();
    const to = new Date(toDate).getTime();

    return Array.from(photosByDate.keys()).filter(photoDate => {
      const photoTime = new Date(photoDate).getTime();
      return photoTime > from && photoTime < to;
    }).length;
  };

  return (
    <div className="relative">
      {allDates.length === 0 ? (
        <div className="text-center py-14 px-4 bg-linen-50/70 rounded-2xl border border-linen-200/80">
          <p className="font-serif text-lg text-ink-900 mb-1">Your journal is waiting</p>
          <p className="text-sm text-ink-500">
            No memory notes, visits, or milestones recorded yet.
          </p>
          {onUploadClick && (
            <button
              type="button"
              onClick={onUploadClick}
              className="mt-4 px-5 py-2 rounded-full bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold shadow-warm transition-colors"
            >
              Upload your first photo
            </button>
          )}
        </div>
      ) : (
        <div className="relative space-y-6">
          {/* Subtle vertical linen hairline */}
          <div className="absolute left-4 sm:left-5 top-2 bottom-2 border-l border-linen-200" />

          {allDates.map((date, index) => {
            // Calculate photos between this date and the next one
            const nextDate = allDates[index + 1];
            const photoCount = nextDate ? getPhotoCountBetweenDates(nextDate, date) : 0;
            // Cap per-row stagger at 8 rows so a long history doesn't make the
            // timeline take seconds to finish entering. After row 8 every entry
            // animates together.
            const rowDelay = Math.min(index, 8) * 0.03;

            return (
              <motion.div key={date}>
                <motion.div
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: rowDelay, duration: 0.18, ease: 'easeOut' }}
                  className="relative pl-11 sm:pl-14"
                >
                  {/* Serene editorial timeline node */}
                  <div className="absolute left-[11px] sm:left-[15px] top-1.5 flex items-center justify-center">
                    <div className="w-2.5 h-2.5 bg-primary-500 rounded-full ring-4 ring-linen-50 shadow-sm" />
                  </div>

                  {/* Date heading */}
                  <h3 className="font-serif font-semibold text-ink-900 text-base sm:text-lg mb-3 flex items-center gap-2 tabular-nums">
                    {formatDate(date)}
                  </h3>

                  {/* Items for this date - grouped in serene card */}
                  <div className="bg-linen-50/50 rounded-2xl border border-linen-200/90 shadow-soft hover:shadow-card transition-shadow overflow-hidden">
                    <div className="divide-y divide-linen-200/70">

                      {/* Visits */}
                      {visitsByDate.has(date) &&
                        visitsByDate.get(date).map((visit: any, visitIndex: number) => {
                          const place = places.find((p) => p.id === visit.place_id);
                          return (
                            <motion.div
                              key={visit.id}
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              transition={{ delay: Math.min(visitIndex, 4) * 0.02, duration: 0.15 }}
                              className="px-4 py-3.5 bg-white/70 hover:bg-sage-50/40 transition-colors"
                            >
                              <div className="flex items-start gap-3">
                                <span className="text-xl leading-none mt-0.5">
                                  {place ? getCategoryIcon(place.category) : '📍'}
                                </span>
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-semibold text-ink-900">
                                    {place?.name || 'Unknown place'}
                                  </p>
                                  {visit.notes && (
                                    <p className="text-xs sm:text-sm text-ink-500 mt-1 italic">
                                      "{visit.notes}"
                                    </p>
                                  )}
                                </div>
                              </div>
                            </motion.div>
                          );
                        })}

                      {/* Places from photos */}
                      {placesByDate.has(date) &&
                        !visitsByDate.has(date) &&
                        placesByDate.get(date).map((place: any, placeIndex: number) => (
                          <motion.div
                            key={place.id}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: Math.min(placeIndex, 4) * 0.02, duration: 0.15 }}
                            className="px-4 py-3.5 bg-white/70 hover:bg-sage-50/40 transition-colors"
                          >
                            <div className="flex items-start gap-3">
                              <span className="text-xl leading-none mt-0.5">
                                {getCategoryIcon(place.category)}
                              </span>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-ink-900">{place.name}</p>
                                <p className="text-xs text-sage-600 mt-0.5">Photographed</p>
                              </div>
                            </div>
                          </motion.div>
                        ))}

                      {/* Photo Memory Note / Day Icon */}
                      {(() => {
                        const photo = photosByDate.get(date);
                        const memory = getPhotoMemory(photo);
                        if (!photo || !memory) return null;
                        return (
                          <div className="px-4 py-3.5 bg-white/80 hover:bg-white transition-colors">
                            <div className="flex items-start gap-3.5">
                              <img
                                src={getPhotoDisplayUrl(photo)}
                                alt={`Photo from ${date}`}
                                className="w-12 aspect-[4/5] rounded-xl object-cover shrink-0 bg-linen-100 ring-1 ring-linen-200/80 shadow-soft"
                                loading="lazy"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-base leading-none">{memory.emoji}</span>
                                  <span className="text-[11px] font-semibold text-ink-400 uppercase tracking-[0.12em]">
                                    Memory Note
                                  </span>
                                </div>
                                {memory.note && (
                                  <p className="text-sm text-ink-700 mt-1.5 italic leading-relaxed whitespace-pre-wrap">
                                    {memory.note}
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Milestones */}
                      {milestonesByDate.has(date) &&
                        milestonesByDate.get(date)!.map((achievement: any, milestoneIndex: number) => {
                          const milestone = milestones.find((m) => m.id === achievement.milestone_id);
                          return (
                            <motion.div
                              key={achievement.id}
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              transition={{ delay: Math.min(milestoneIndex, 4) * 0.02, duration: 0.15 }}
                              className="px-4 py-3.5 bg-gold-50/75 hover:bg-gold-50 transition-colors"
                            >
                              <div className="flex items-center gap-3">
                                <span className="text-xl leading-none">{milestone?.icon}</span>
                                <div className="min-w-0">
                                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gold-600">
                                    Milestone
                                  </p>
                                  <p className="text-sm font-semibold text-ink-900">
                                    {milestone?.title || achievement.milestone_id}
                                  </p>
                                </div>
                              </div>
                            </motion.div>
                          );
                        })}
                    </div>
                  </div>
                </motion.div>

                {/* Photo count between dates */}
                {photoCount > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: rowDelay + 0.08, duration: 0.15 }}
                    className="relative pl-11 sm:pl-14 my-3.5"
                  >
                    <div className="flex items-center gap-3 text-xs text-ink-400">
                      <div className="flex-1 h-px bg-gradient-to-r from-linen-200 to-transparent" />
                      <span className="px-3 py-1 bg-linen-100/90 border border-linen-200/80 rounded-full text-xs font-medium text-ink-500 tabular-nums">
                        {photoCount} {photoCount === 1 ? 'portrait' : 'portraits'}
                      </span>
                      <div className="flex-1 h-px bg-gradient-to-l from-linen-200 to-transparent" />
                    </div>
                  </motion.div>
                )}
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
