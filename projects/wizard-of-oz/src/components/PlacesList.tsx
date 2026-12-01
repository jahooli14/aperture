import { useEffect, useMemo, useState } from 'react';
import { MapPin, Plus, Trash2, Edit2, ChevronDown, ChevronUp } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { usePlaceStore } from '../stores/usePlaceStore';
import type { Database } from '../types/database';
import { AddVisitModal } from './AddVisitModal';
import { formatDateForDisplay } from '../lib/dateUtils';

type PlaceWithStats = Database['public']['Views']['places_with_stats']['Row'];

const CATEGORY_ICONS: Record<string, string> = {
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

const CATEGORY_LABELS: Record<string, string> = {
  pub: 'Pub',
  restaurant: 'Restaurant',
  cafe: 'Cafe',
  park: 'Park',
  beach: 'Beach',
  relative_house: "Relative's House",
  nursery: 'Nursery',
  playgroup: 'Playgroup',
  soft_play: 'Soft Play',
  attraction: 'Attraction',
  landmark: 'Landmark',
  other: 'Other',
};

interface PlacesListProps {
  onEditPlace?: (place: PlaceWithStats) => void;
}

export function PlacesList({ onEditPlace }: PlacesListProps) {
  const { placesWithStats, placeVisits, fetchPlacesWithStats, fetchPlaceVisits, deletePlaceVisit, loading } = usePlaceStore();
  const [selectedPlace, setSelectedPlace] = useState<PlaceWithStats | null>(null);
  const [showAddVisitModal, setShowAddVisitModal] = useState(false);
  const [sortBy, setSortBy] = useState<'first-visit' | 'name'>('first-visit');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [expandedPlaceId, setExpandedPlaceId] = useState<string | null>(null);

  useEffect(() => {
    fetchPlacesWithStats();
    fetchPlaceVisits();
  }, []);

  const handleDeleteVisit = async (visitId: string) => {
    if (!confirm('Are you sure you want to delete this visit?')) return;
    try {
      await deletePlaceVisit(visitId);
    } catch (error) {
      console.error('Error deleting visit:', error);
    }
  };

  // Memoize filter+sort so we don't recompute (and allocate) on every render
  // when the user expands a row or scrolls — those changes don't touch
  // placesWithStats/sortBy/selectedCategory.
  const sortedPlaces = useMemo(() => {
    const filtered = selectedCategory
      ? placesWithStats.filter((p) => p.category === selectedCategory)
      : placesWithStats;
    const copy = [...filtered];
    if (sortBy === 'name') {
      copy.sort((a, b) => a.name.localeCompare(b.name));
    } else {
      copy.sort((a, b) => {
        const dateA = a.first_visit_date ? new Date(a.first_visit_date).getTime() : Infinity;
        const dateB = b.first_visit_date ? new Date(b.first_visit_date).getTime() : Infinity;
        return dateA - dateB;
      });
    }
    return copy;
  }, [placesWithStats, selectedCategory, sortBy]);

  // Get unique categories from places — stable identity unless the underlying
  // list changes, otherwise the category chip row re-renders every keystroke.
  const availableCategories = useMemo(
    () => Array.from(new Set(placesWithStats.map((p) => p.category || 'other'))).sort(),
    [placesWithStats]
  );

  // Pre-bucket visits by place so each row's lookup is O(1) instead of an
  // O(n) filter + sort over the entire visit list.
  const visitsByPlace = useMemo(() => {
    const map = new Map<string, typeof placeVisits>();
    for (const pv of placeVisits) {
      const list = map.get(pv.place_id);
      if (list) list.push(pv);
      else map.set(pv.place_id, [pv]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => new Date(b.visit_date).getTime() - new Date(a.visit_date).getTime());
    }
    return map;
  }, [placeVisits]);

  const getPlaceVisits = (placeId: string) => visitsByPlace.get(placeId) ?? [];

  const formatDate = (dateString: string | null) => {
    return formatDateForDisplay(dateString);
  };

  if (loading && placesWithStats.length === 0) {
    return (
      <div className="flex items-center justify-center h-full py-16">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-2 border-primary-600 border-t-transparent mx-auto mb-4"></div>
          <p className="text-ink-500 text-sm">Loading places...</p>
        </div>
      </div>
    );
  }

  if (placesWithStats.length === 0) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="text-center max-w-md">
          <div className="w-16 h-16 rounded-full bg-linen-100 border border-linen-200 flex items-center justify-center mx-auto mb-4">
            <MapPin className="w-8 h-8 text-ink-400" />
          </div>
          <h2 className="font-serif text-xl font-semibold text-ink-900 mb-2">No Places Yet</h2>
          <p className="text-ink-500 text-sm">
            Start tracking special places you've visited with your baby!
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-linen-50">
      {/* Header & Filters */}
      <div className="border-b border-linen-200/80 px-5 py-4 sm:px-6 bg-linen-50">
        <div className="flex items-center justify-between mb-3.5">
          <div>
            <h2 className="font-serif text-lg sm:text-xl font-semibold text-ink-900 tracking-tight">
              Places Timeline
            </h2>
            <p className="text-xs sm:text-sm text-ink-500">Track visits to special locations</p>
          </div>
        </div>

        {/* Sort options */}
        <div className="flex gap-2 mb-3">
          <button
            type="button"
            onClick={() => setSortBy('first-visit')}
            className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-all ${
              sortBy === 'first-visit'
                ? 'bg-primary-600 text-white shadow-soft'
                : 'bg-white border border-linen-200 text-ink-700 hover:bg-linen-100'
            }`}
          >
            First Visit
          </button>
          <button
            type="button"
            onClick={() => setSortBy('name')}
            className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-all ${
              sortBy === 'name'
                ? 'bg-primary-600 text-white shadow-soft'
                : 'bg-white border border-linen-200 text-ink-700 hover:bg-linen-100'
            }`}
          >
            By Name
          </button>
        </div>

        {/* Category filter */}
        {availableCategories.length > 0 && (
          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedCategory(null)}
              className={`px-3 py-1 rounded-full text-xs sm:text-sm font-medium transition-all ${
                selectedCategory === null
                  ? 'bg-sage-600 text-white shadow-soft'
                  : 'bg-white border border-linen-200 text-ink-700 hover:bg-linen-100'
              }`}
            >
              All Places
            </button>
            {availableCategories.map((category) => (
              <button
                type="button"
                key={category}
                onClick={() => setSelectedCategory(category)}
                className={`px-3 py-1 rounded-full text-xs sm:text-sm font-medium transition-all flex items-center gap-1.5 ${
                  selectedCategory === category
                    ? 'bg-sage-600 text-white shadow-soft'
                    : 'bg-white border border-linen-200 text-ink-700 hover:bg-linen-100'
                }`}
              >
                <span>{CATEGORY_ICONS[category] || '📍'}</span>
                {CATEGORY_LABELS[category] || category}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Places List with Click to Expand */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        <div className="space-y-3">
          {sortedPlaces.map((place) => {
            const visits = getPlaceVisits(place.id);
            const isExpanded = expandedPlaceId === place.id;

            return (
              <motion.div
                key={place.id}
                layout
                initial={false}
                className="bg-white rounded-2xl border border-linen-200/80 shadow-soft hover:shadow-card transition-shadow overflow-hidden"
              >
                {/* Compact Row - Always Visible */}
                <button
                  type="button"
                  onClick={() => setExpandedPlaceId(isExpanded ? null : place.id)}
                  className="w-full flex items-center justify-between py-3.5 px-4 sm:px-5 hover:bg-linen-50/60 transition-colors text-left"
                >
                  <div className="flex items-center gap-3.5 flex-1 min-w-0">
                    <span className="w-11 h-11 rounded-xl bg-linen-50 border border-linen-200/80 flex items-center justify-center text-xl flex-shrink-0">
                      {CATEGORY_ICONS[place.category || 'other'] || '📍'}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="font-serif font-semibold text-ink-900 truncate text-base">
                        {place.name}
                      </p>
                      <p className="text-xs text-ink-500 tabular-nums mt-0.5">
                        {visits.length} {visits.length === 1 ? 'visit' : 'visits'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 flex-shrink-0 ml-2">
                    <span className="text-xs font-medium text-ink-500 bg-linen-100 border border-linen-200/70 px-2.5 py-1 rounded-full hidden sm:block">
                      {CATEGORY_LABELS[place.category || 'other'] || 'Other'}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="w-5 h-5 text-ink-400" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-ink-400" />
                    )}
                  </div>
                </button>

                {/* Expanded Content */}
                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden bg-linen-50/75 border-t border-linen-200/70"
                    >
                      <div className="px-4 sm:px-5 py-4 space-y-4">
                        {/* Place Info */}
                        <div className="space-y-3">
                          {place.description && (
                            <div>
                              <p className="text-xs font-medium text-ink-400 uppercase tracking-wider mb-1">
                                Description
                              </p>
                              <p className="text-sm text-ink-700 leading-relaxed">{place.description}</p>
                            </div>
                          )}
                          {place.first_visit_date && (
                            <div>
                              <p className="text-xs font-medium text-ink-400 uppercase tracking-wider mb-0.5">
                                First visited
                              </p>
                              <p className="text-sm text-ink-700 tabular-nums">
                                {formatDate(place.first_visit_date)}
                              </p>
                            </div>
                          )}
                          <div className="grid grid-cols-2 gap-2.5">
                            <div className="bg-white rounded-xl border border-linen-200/70 p-3">
                              <p className="text-xs text-ink-500">Visits</p>
                              <p className="text-xl font-serif font-semibold text-primary-600 tabular-nums mt-0.5">
                                {visits.length}
                              </p>
                            </div>
                            <div className="bg-white rounded-xl border border-linen-200/70 p-3">
                              <p className="text-xs text-ink-500">Photos</p>
                              <p className="text-xl font-serif font-semibold text-sage-600 tabular-nums mt-0.5">
                                {place.photo_count || 0}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Visits List */}
                        {visits.length > 0 && (
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-ink-400 uppercase tracking-wider">
                              Recent Visits
                            </p>
                            <div className="space-y-1.5">
                              {visits.slice(0, 5).map((visit) => (
                                <div
                                  key={visit.id}
                                  className="flex items-center justify-between text-sm bg-white border border-linen-200/70 rounded-xl px-3 py-2.5"
                                >
                                  <div className="flex-1 min-w-0">
                                    <p className="text-ink-900 font-medium tabular-nums">
                                      {formatDate(visit.visit_date)}
                                    </p>
                                    {visit.notes && (
                                      <p className="text-xs text-ink-500 truncate mt-0.5">
                                        {visit.notes}
                                      </p>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteVisit(visit.id);
                                    }}
                                    className="flex-shrink-0 p-1.5 text-ink-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors ml-2"
                                    aria-label="Delete visit"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              ))}
                              {visits.length > 5 && (
                                <p className="text-xs text-ink-400 text-center py-1 tabular-nums">
                                  +{visits.length - 5} more visits
                                </p>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Action Buttons */}
                        <div className="flex gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPlace(place);
                              setShowAddVisitModal(true);
                            }}
                            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-sm bg-primary-50 text-primary-700 border border-primary-200/80 hover:bg-primary-100 rounded-xl transition-colors font-semibold"
                          >
                            <Plus className="w-4 h-4" />
                            Add Visit
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditPlace?.(place);
                            }}
                            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-sm bg-white text-ink-700 border border-linen-200 hover:bg-linen-100 rounded-xl transition-colors font-medium"
                          >
                            <Edit2 className="w-4 h-4" />
                            Edit / Delete
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Add Visit Modal */}
      <AddVisitModal
        isOpen={showAddVisitModal}
        selectedPlace={selectedPlace}
        onClose={() => {
          setShowAddVisitModal(false);
          setSelectedPlace(null);
        }}
        onSuccess={() => {
          setShowAddVisitModal(false);
          setSelectedPlace(null);
          fetchPlaceVisits();
        }}
      />
    </div>
  );
}
