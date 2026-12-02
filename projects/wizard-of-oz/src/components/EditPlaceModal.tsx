import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Trash2 } from 'lucide-react';
import { usePlaceStore } from '../stores/usePlaceStore';
import type { Database } from '../types/database';

type PlaceWithStats = Database['public']['Views']['places_with_stats']['Row'];

interface EditPlaceModalProps {
  isOpen: boolean;
  place: PlaceWithStats | null;
  onClose: () => void;
  onSuccess: () => void;
}

const CATEGORIES = [
  { value: 'pub', label: '🍺 Pub' },
  { value: 'restaurant', label: '🍽️ Restaurant' },
  { value: 'cafe', label: '☕ Cafe' },
  { value: 'park', label: '🌳 Park' },
  { value: 'beach', label: '🏖️ Beach' },
  { value: 'relative_house', label: '👨‍👩‍👧 Relative\'s House' },
  { value: 'nursery', label: '👶 Nursery' },
  { value: 'playgroup', label: '🎨 Playgroup' },
  { value: 'soft_play', label: '🎪 Soft Play' },
  { value: 'attraction', label: '🎡 Attraction' },
  { value: 'landmark', label: '🏛️ Landmark' },
  { value: 'other', label: '📍 Other' },
];

export function EditPlaceModal({ isOpen, place, onClose, onSuccess }: EditPlaceModalProps) {
  const { updatePlace, deletePlace } = usePlaceStore();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>('other');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  useEffect(() => {
    if (place) {
      setName(place.name);
      setDescription(place.description || '');
      setCategory(place.category || 'other');
      setError('');
    }
  }, [place, isOpen]);

  const handleSubmit = async () => {
    if (!name.trim()) {
      setError('Place name is required');
      return;
    }

    try {
      setIsSubmitting(true);
      setError('');

      console.log('[EditPlaceModal] Submitting place update:', {
        id: place!.id,
        name: name.trim(),
        description: description.trim() || null,
        category,
      });

      await updatePlace(place!.id, {
        name: name.trim(),
        description: description.trim() || null,
        category: category as any,
      });

      console.log('[EditPlaceModal] Place updated successfully');
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update place');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    setError('');
    setShowDeleteConfirm(false);
    onClose();
  };

  const handleDelete = async () => {
    if (!place) return;

    try {
      setIsSubmitting(true);
      setError('');
      await deletePlace(place.id);
      setShowDeleteConfirm(false);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete place');
      setShowDeleteConfirm(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen || !place) return null;

  return (
    <AnimatePresence>
      {isOpen && place && (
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
              <h2 className="font-serif text-xl font-semibold text-ink-900 tracking-tight">Edit Place</h2>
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

              {/* Name */}
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-2">
                  Place Name *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={100}
                  className="w-full px-4 py-2.5 border border-linen-200 bg-linen-50/50 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-200 focus:border-primary-400 text-sm text-ink-900 transition-all"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-2">
                  Description (optional)
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={300}
                  rows={3}
                  className="w-full px-4 py-2.5 border border-linen-200 bg-linen-50/50 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-200 focus:border-primary-400 text-sm text-ink-900 transition-all resize-none"
                />
              </div>

              {/* Category */}
              <div>
                <label className="block text-sm font-medium text-ink-700 mb-2">
                  Type of Place
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-4 py-2.5 border border-linen-200 bg-linen-50/50 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-200 focus:border-primary-400 text-sm text-ink-900 transition-all"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Address (read-only) */}
              {place.address && (
                <div>
                  <label className="block text-sm font-medium text-ink-700 mb-2">
                    Address
                  </label>
                  <p className="text-sm text-ink-700 bg-linen-50 border border-linen-200/80 px-3.5 py-2.5 rounded-xl">
                    {place.address}
                  </p>
                </div>
              )}

              {/* Stats */}
              <div className="grid grid-cols-2 gap-3.5 pt-2">
                <div className="bg-sage-50 border border-sage-200/80 rounded-2xl p-3.5">
                  <p className="text-xs text-sage-700 font-medium">Visits</p>
                  <p className="font-serif text-xl font-semibold text-ink-900 tabular-nums">{place.visit_count || 0}</p>
                </div>
                <div className="bg-gold-50 border border-gold-200/80 rounded-2xl p-3.5">
                  <p className="text-xs text-gold-600 font-medium">Photos</p>
                  <p className="font-serif text-xl font-semibold text-ink-900 tabular-nums">{place.photo_count || 0}</p>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="bg-linen-50/80 border-t border-linen-200/80 px-6 py-4 space-y-3">
              <div className="flex gap-3">
                <button
                  onClick={handleClose}
                  className="flex-1 px-4 py-2.5 bg-white border border-linen-200 text-ink-700 font-semibold rounded-xl hover:bg-linen-100 hover:border-linen-300 transition-colors min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSubmit}
                  disabled={isSubmitting || !name.trim()}
                  className="flex-1 px-4 py-2.5 bg-primary-600 hover:bg-primary-700 active:bg-primary-800 disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none text-white font-semibold rounded-xl shadow-warm transition-all min-h-[44px]"
                >
                  {isSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
              <button
                onClick={() => setShowDeleteConfirm(true)}
                disabled={isSubmitting}
                className="w-full px-4 py-2.5 text-red-600 hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 min-h-[44px]"
              >
                <Trash2 className="w-4 h-4" />
                Delete Place
              </button>
            </div>
          </motion.div>

          {/* Delete Confirmation Dialog */}
          {showDeleteConfirm && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center"
            >
              {/* Backdrop */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 bg-ink-900/45 backdrop-blur-sm"
                onClick={() => !isSubmitting && setShowDeleteConfirm(false)}
              />

              {/* Dialog */}
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 20 }}
                className="relative z-50 bg-white rounded-3xl border border-linen-200/80 shadow-elevated p-6 max-w-sm mx-4"
              >
                <h3 className="font-serif text-xl font-semibold text-ink-900 mb-2 tracking-tight">Delete Place?</h3>
                <p className="text-ink-500 text-sm leading-relaxed mb-6">
                  Are you sure you want to delete <strong className="text-ink-900 font-semibold">{place.name}</strong>? This action cannot be undone.
                </p>

                <div className="flex gap-3">
                  <button
                    onClick={() => setShowDeleteConfirm(false)}
                    disabled={isSubmitting}
                    className="flex-1 px-4 py-2.5 bg-linen-100 hover:bg-linen-200/80 text-ink-700 font-semibold rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-colors min-h-[44px]"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleDelete}
                    disabled={isSubmitting}
                    className="flex-1 px-4 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-xl shadow-soft transition-colors flex items-center justify-center gap-2 min-h-[44px]"
                  >
                    <Trash2 className="w-4 h-4" />
                    {isSubmitting ? 'Deleting...' : 'Delete'}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </>
      )}
    </AnimatePresence>
  );
}
