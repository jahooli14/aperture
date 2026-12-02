import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, MapPin, Plus } from 'lucide-react';
import { usePlaceStore } from '../stores/usePlaceStore';
import { getTodayLocalDateString } from '../lib/dateUtils';
import type { Database } from '../types/database';

type PlaceWithStats = Database['public']['Views']['places_with_stats']['Row'];

interface AddVisitModalProps {
  isOpen: boolean;
  selectedPlace: PlaceWithStats | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function AddVisitModal({ isOpen, selectedPlace, onClose, onSuccess }: AddVisitModalProps) {
  const { placesWithStats, addPlaceVisit } = usePlaceStore();
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [visitDate, setVisitDate] = useState<string>(getTodayLocalDateString());
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen && selectedPlace) {
      setSelectedPlaceId(selectedPlace.id);
    }
  }, [isOpen, selectedPlace]);

  const handleSubmit = async () => {
    if (!selectedPlaceId || !visitDate) {
      setError('Please select a place and date');
      return;
    }

    try {
      setIsSubmitting(true);
      setError('');

      await addPlaceVisit({
        place_id: selectedPlaceId,
        visit_date: visitDate,
        notes: notes.trim() || null,
      });

      // Reset form
      setVisitDate(getTodayLocalDateString());
      setNotes('');
      setSelectedPlaceId(selectedPlace?.id || null);

      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add visit');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setError('');
    setNotes('');
    setSelectedPlaceId(selectedPlace?.id || null);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-ink-900/45 backdrop-blur-sm"
            onClick={handleClose}
          />

          {/* Modal */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="fixed inset-4 z-50 bg-white rounded-3xl border border-linen-200/80 shadow-elevated overflow-hidden flex flex-col max-w-md mx-auto my-auto"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-linen-200/80">
              <h2 className="font-serif text-xl font-semibold text-ink-900 tracking-tight">Add Visit</h2>
              <button
                onClick={handleClose}
                className="p-2 -mr-2 rounded-full text-ink-400 hover:text-ink-900 hover:bg-linen-100 transition-colors"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {error && (
                <div className="bg-red-50/90 border border-red-200 rounded-xl p-3.5">
                  <p className="text-sm text-red-700">{error}</p>
                </div>
              )}

              {/* Place Selection */}
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-2">
                  Select Place *
                </label>
                <select
                  value={selectedPlaceId || ''}
                  onChange={(e) => setSelectedPlaceId(e.target.value)}
                  className="w-full px-4 py-2.5 border border-linen-200 bg-linen-50/50 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-200 focus:border-primary-400 text-sm text-ink-900 transition-all"
                >
                  <option value="">-- Choose a place --</option>
                  {placesWithStats.map((place) => (
                    <option key={place.id} value={place.id}>
                      {place.name} {place.description ? `(${place.description})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Date Selection */}
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-2">
                  Date of Visit *
                </label>
                <input
                  type="date"
                  value={visitDate}
                  onChange={(e) => setVisitDate(e.target.value)}
                  className="w-full px-4 py-2.5 border border-linen-200 bg-linen-50/50 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-200 focus:border-primary-400 text-sm text-ink-900 transition-all"
                />
              </div>

              {/* Notes */}
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-2">
                  Notes (Optional)
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., First time, visited with grandma, great beer..."
                  className="w-full px-4 py-2.5 border border-linen-200 bg-linen-50/50 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-200 focus:border-primary-400 text-sm text-ink-900 placeholder:text-ink-400/70 transition-all resize-none h-20"
                />
              </div>

              {/* Selected place info */}
              {selectedPlaceId && placesWithStats.find((p) => p.id === selectedPlaceId) && (
                <div className="bg-primary-50/70 border border-primary-200/80 rounded-2xl p-4">
                  {(() => {
                    const place = placesWithStats.find((p) => p.id === selectedPlaceId);
                    return (
                      <>
                        <div className="flex items-start gap-3">
                          <MapPin className="w-5 h-5 text-primary-600 flex-shrink-0 mt-0.5" />
                          <div className="flex-1">
                            <p className="font-semibold text-ink-900">{place?.name}</p>
                            {place?.address && (
                              <p className="text-xs text-ink-700 mt-1">{place.address}</p>
                            )}
                            <p className="text-xs text-primary-700 font-medium mt-1">
                              {place?.visit_dates?.length || 0} visit{place?.visit_dates?.length === 1 ? '' : 's'} recorded
                            </p>
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="bg-linen-50/80 border-t border-linen-200/80 px-6 py-4 flex gap-3">
              <button
                onClick={handleClose}
                className="flex-1 px-4 py-2.5 bg-white border border-linen-200 text-ink-700 font-semibold rounded-xl hover:bg-linen-100 hover:border-linen-300 transition-colors min-h-[44px]"
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={isSubmitting || !selectedPlaceId || !visitDate}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-primary-600 hover:bg-primary-700 active:bg-primary-800 disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none text-white font-semibold rounded-xl shadow-warm transition-all min-h-[44px]"
              >
                <Plus className="w-4 h-4" />
                {isSubmitting ? 'Adding...' : 'Add Visit'}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
