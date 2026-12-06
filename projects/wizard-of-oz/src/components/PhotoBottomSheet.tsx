import { useMemo, useState } from 'react';
import { motion, AnimatePresence, PanInfo } from 'framer-motion';
import { X, Calendar, Image, Trash2, Eye, EyeOff, Baby, MessageSquare, Edit2, Check, MapPin, Target, ExternalLink } from 'lucide-react';
import type { Database } from '../types/database';
import { calculateAge, formatAge } from '../lib/ageUtils';
import { calculateZoomLevel, CONSISTENT_EYE_Y } from '../lib/imageUtils';
import { getPhotoDisplayUrl, isPhotoAligned } from '../lib/photoUtils';
import { useSettingsStore } from '../stores/useSettingsStore';
import { usePhotoStore } from '../stores/usePhotoStore';
import { usePlaceStore } from '../stores/usePlaceStore';
import { AddPlaceModal } from './AddPlaceModal';
import { EyeAdjust, type EyeAdjustCoords } from './EyeAdjust';

type Photo = Database['public']['Tables']['photos']['Row'];

interface PhotoBottomSheetProps {
  photo: Photo | null;
  isOpen: boolean;
  onClose: () => void;
  onDelete: () => void;
}

export function PhotoBottomSheet({ photo: photoProp, isOpen, onClose, onDelete }: PhotoBottomSheetProps) {
  const { settings } = useSettingsStore();
  const { updatePhotoNote, reAlignPhoto, photos } = usePhotoStore();
  const { fetchPlaces, fetchPhotoPlaces } = usePlaceStore();

  // Always read the freshest photo from the store by id. Parent components
  // (e.g. PhotoGallery) pass `photo` as a captured reference, which stays
  // stale after mutations like reAlignPhoto() replace the stored row. Reading
  // from the store ensures the sheet re-renders with new URLs / coords.
  //
  // Must be computed here, ABOVE the early return below: hooks can't sit after
  // a conditional return without violating the Rules of Hooks.
  const photo = useMemo(
    () => photoProp ? (photos.find((p) => p.id === photoProp.id) ?? photoProp) : null,
    [photos, photoProp]
  );

  const [isAddPlaceModalOpen, setIsAddPlaceModalOpen] = useState(false);
  const [adjustState, setAdjustState] = useState<
    | { phase: 'idle' }
    | { phase: 'loading' }
    | { phase: 'editing'; previewUrl: string; width: number; height: number; initial: EyeAdjustCoords | null }
    | { phase: 'saving' }
  >({ phase: 'idle' });
  const [adjustError, setAdjustError] = useState('');

  // Get existing note and emoji — safe when photo is null (returns defaults).
  // These are intentionally before the useState calls below so they can serve
  // as initial values for noteText / selectedEmoji.
  const existingNote = (() => {
    if (!photo?.metadata || typeof photo.metadata !== 'object') return '';
    const metadata = photo.metadata as Record<string, unknown>;
    return ('note' in metadata && metadata.note) ? String(metadata.note) : '';
  })();

  const existingEmoji = (() => {
    if (!photo?.metadata || typeof photo.metadata !== 'object') return '💬';
    const metadata = photo.metadata as Record<string, unknown>;
    return ('emoji' in metadata && metadata.emoji) ? String(metadata.emoji) : '💬';
  })();

  const [isEditingNote, setIsEditingNote] = useState(false);
  const [noteText, setNoteText] = useState(existingNote);
  const [selectedEmoji, setSelectedEmoji] = useState(existingEmoji);
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [noteError, setNoteError] = useState('');

  // All hooks are above this line — safe to return early now.
  if (!photo) return null;

  // From here photo is guaranteed non-null. Function definitions that reference
  // photo must live below this guard so TypeScript can see the narrowed type.

  const openAdjust = async () => {
    try {
      setAdjustError('');
      setAdjustState({ phase: 'loading' });
      // Edit on the true original (not the already-cropped aligned render)
      // so panning / rotating / zooming has the full source to draw from.
      // Falls back to the aligned URL for legacy rows where they're the same.
      const sourceUrl =
        photo.signed_original_url ||
        photo.original_url ||
        getPhotoDisplayUrl(photo);
      const response = await fetch(sourceUrl);
      if (!response.ok) throw new Error(`Couldn't load photo (${response.status})`);
      const blob = await response.blob();
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      const width = bitmap.width;
      const height = bitmap.height;
      bitmap.close();

      // Seed markers with existing eye coords if we have them AND they're in
      // the same image-space as what we're about to edit. Otherwise let
      // EyeAdjust default to 1/3-2/3 horizontally, mid-vertically.
      let initial: EyeAdjustCoords | null = null;
      const ec = photo.eye_coordinates;
      if (ec && ec.imageWidth && ec.imageHeight) {
        // Scale coords if the fetched image dims differ (signed URL may serve
        // the same pixels, but be robust to any resizing).
        const sx = width / ec.imageWidth;
        const sy = height / ec.imageHeight;
        initial = {
          leftEye: { x: ec.leftEye.x * sx, y: ec.leftEye.y * sy },
          rightEye: { x: ec.rightEye.x * sx, y: ec.rightEye.y * sy },
        };
      }

      // Use an object URL of the fetched blob so the EyeAdjust <img> can load
      // without any CORS/redirect surprises.
      const objectUrl = URL.createObjectURL(blob);
      setAdjustState({ phase: 'editing', previewUrl: objectUrl, width, height, initial });
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : 'Failed to open adjust');
      setAdjustState({ phase: 'idle' });
    }
  };

  const closeAdjust = () => {
    if (adjustState.phase === 'editing') {
      URL.revokeObjectURL(adjustState.previewUrl);
    }
    setAdjustState({ phase: 'idle' });
    setAdjustError('');
  };

  const handleAdjustConfirm = async (placed: EyeAdjustCoords) => {
    if (adjustState.phase !== 'editing') return;
    const { previewUrl: previewUrlToRevoke, width, height, initial } = adjustState;

    // No-op detection: if the user confirmed without moving the image, the
    // inverse transform will reproduce the exact starting coords (or within
    // floating-point drift). Running alignPhoto on identical coords just
    // re-uploads a byte-identical image and makes it look like "nothing
    // changed" from the user's POV. Bail early with a helpful message.
    if (initial) {
      const dLeftX = placed.leftEye.x - initial.leftEye.x;
      const dLeftY = placed.leftEye.y - initial.leftEye.y;
      const dRightX = placed.rightEye.x - initial.rightEye.x;
      const dRightY = placed.rightEye.y - initial.rightEye.y;
      const maxDelta = Math.max(
        Math.abs(dLeftX), Math.abs(dLeftY),
        Math.abs(dRightX), Math.abs(dRightY)
      );
      // ~0.25% of a 1080-wide frame. Below this, the crop would shift by
      // less than one output pixel and no visible change would occur.
      const EPS = Math.max(width, height) * 0.0025;
      console.log('[Re-align] confirm', {
        photoId: photo.id,
        initial,
        placed,
        maxDelta,
        eps: EPS,
      });
      if (maxDelta < EPS) {
        setAdjustError(
          "No change detected — drag, pinch or rotate the photo first, then tap Re-align."
        );
        return;
      }
    }

    try {
      setAdjustState({ phase: 'saving' });
      await reAlignPhoto(photo.id, placed, settings?.baby_birthdate ?? null);
      URL.revokeObjectURL(previewUrlToRevoke);
      setAdjustState({ phase: 'idle' });
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : 'Failed to re-align');
      // Return to edit state so the user can retry without re-loading.
      setAdjustState({
        phase: 'editing',
        previewUrl: previewUrlToRevoke,
        width,
        height,
        initial: placed,
      });
    }
  };

  const handleSaveNote = async () => {
    try {
      setIsSavingNote(true);
      setNoteError('');
      await updatePhotoNote(photo.id, noteText, selectedEmoji);
      setIsEditingNote(false);
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : 'Failed to save note');
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleCancelEdit = () => {
    setNoteText(existingNote);
    setSelectedEmoji(existingEmoji);
    setIsEditingNote(false);
    setNoteError('');
  };

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    // Close if dragged down more than 100px or velocity is high
    if (info.offset.y > 100 || info.velocity.y > 500) {
      onClose();
    }
  };

  // Disable the drag-to-dismiss gesture whenever the eye-adjust UI is active.
  // Otherwise framer-motion hijacks vertical pointer drags on the markers and
  // can close the sheet mid-adjustment.
  const sheetDragEnabled = adjustState.phase === 'idle';

  const photoDate = new Date(photo.upload_date + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const uploadedDate = new Date(photo.created_at).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const hasEyeDetection = !!photo.eye_coordinates;
  const photoIsAligned = isPhotoAligned(photo);

  return (
    <>
      <AnimatePresence mode="wait">
        {isOpen && (
          <div key={photo.id}>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-ink-900/45 backdrop-blur-sm"
              // Backdrop click dismisses — but NOT while the adjust UI is
              // open, since a drag that ends on the backdrop (finger past the
              // image edge) would otherwise close mid-adjustment.
              onClick={sheetDragEnabled ? onClose : undefined}
            />

            {/* Bottom Sheet */}
            <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            drag={sheetDragEnabled ? 'y' : false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.5 }}
            onDragEnd={handleDragEnd}
            transition={{ type: 'spring', damping: 30, stiffness: 300 }}
            style={{ touchAction: 'none' }}
            className="fixed bottom-0 left-0 right-0 sm:bottom-6 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-lg z-50 bg-linen-50 rounded-t-3xl sm:rounded-3xl border border-linen-200 shadow-elevated max-h-[88vh] overflow-hidden"
          >
            {/* Drag Handle */}
            <div className="flex justify-center pt-3 pb-2">
              <div className="w-10 h-1 bg-linen-300 rounded-full" />
            </div>

            {/* Content */}
            <div className="px-5 sm:px-6 pb-6 overflow-y-auto max-h-[calc(88vh-2rem)]">
              {/* Header */}
              <div className="flex items-start justify-between mb-5">
                <h3 className="font-serif text-xl font-semibold text-ink-900">Photo Details</h3>
                <button
                  onClick={onClose}
                  className="flex items-center justify-center -mr-2 -mt-1 min-w-[44px] min-h-[44px] rounded-full hover:bg-linen-100 active:bg-linen-200/70 transition-colors"
                  aria-label="Close"
                >
                  <X className="w-5 h-5 text-ink-500" />
                </button>
              </div>

              {/* Matted Portrait Preview */}
              <div className="mb-6">
                <div className="bg-white p-2.5 rounded-2xl border border-linen-200/90 shadow-card max-w-[260px] mx-auto">
                  <div className="aspect-[4/5] w-full rounded-xl overflow-hidden bg-linen-100">
                    <img
                      src={getPhotoDisplayUrl(photo)}
                      alt={`Photo from ${photo.upload_date}`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>

              {/* Metadata Grid */}
              <div className="space-y-3 mb-6">
                {/* Day Icon - separate from note */}
                <div className="p-4 bg-white rounded-2xl border border-linen-200/80 shadow-soft">
                  <div className="flex items-start gap-3">
                    <div className="flex-shrink-0 w-10 h-10 bg-linen-100 border border-linen-200/70 rounded-xl flex items-center justify-center text-2xl">
                      {existingEmoji}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Day Icon</p>
                        <button
                          onClick={() => {
                            const input = document.createElement('input');
                            input.type = 'text';
                            input.value = existingEmoji;
                            input.className = 'w-20 h-14 text-center text-3xl border border-linen-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500/40 focus:border-primary-500 bg-white';
                            input.placeholder = '💬';
                            input.inputMode = 'text';

                            // Create a dialog-like overlay
                            const overlay = document.createElement('div');
                            overlay.className = 'fixed inset-0 bg-ink-900/45 backdrop-blur-sm flex items-center justify-center z-[9999]';
                            overlay.onclick = (e) => {
                              if (e.target === overlay) {
                                document.body.removeChild(overlay);
                              }
                            };

                            const container = document.createElement('div');
                            container.className = 'bg-linen-50 border border-linen-200 p-6 rounded-3xl shadow-elevated m-4 max-w-sm w-full';

                            const title = document.createElement('p');
                            title.className = 'text-sm font-semibold text-ink-900 mb-3';
                            title.textContent = 'Type or paste an emoji:';

                            const buttonContainer = document.createElement('div');
                            buttonContainer.className = 'flex gap-2 mt-4';

                            const saveBtn = document.createElement('button');
                            saveBtn.textContent = 'Save';
                            saveBtn.className = 'flex-1 px-4 py-2.5 bg-primary-600 text-white rounded-xl font-semibold';
                            saveBtn.onclick = async () => {
                              const value = input.value;
                              // Extract first emoji using spread operator to handle multi-byte characters
                              const emojis = [...value];
                              const newEmoji = emojis[0] || '💬';

                              try {
                                await updatePhotoNote(photo.id, existingNote, newEmoji);
                                document.body.removeChild(overlay);
                              } catch (err) {
                                alert('Failed to save icon: ' + (err instanceof Error ? err.message : String(err)));
                              }
                            };

                            const cancelBtn = document.createElement('button');
                            cancelBtn.textContent = 'Cancel';
                            cancelBtn.className = 'flex-1 px-4 py-2.5 bg-linen-200/80 text-ink-700 rounded-xl font-medium';
                            cancelBtn.onclick = () => {
                              document.body.removeChild(overlay);
                            };

                            buttonContainer.appendChild(cancelBtn);
                            buttonContainer.appendChild(saveBtn);

                            container.appendChild(title);
                            container.appendChild(input);
                            container.appendChild(buttonContainer);
                            overlay.appendChild(container);
                            document.body.appendChild(overlay);

                            setTimeout(() => input.focus(), 0);
                          }}
                          className="flex items-center justify-center min-w-[40px] min-h-[40px] hover:bg-linen-100 active:bg-linen-200/70 rounded-xl transition-colors"
                          aria-label="Change icon"
                        >
                          <Edit2 className="w-4 h-4 text-primary-600" />
                        </button>
                      </div>
                      <p className="text-sm text-ink-500">Tap the edit button to change this day's icon</p>
                    </div>
                  </div>
                </div>

                {/* Memory Note - editable */}
                <div className="p-4 bg-white rounded-2xl border border-linen-200/80 shadow-soft">
                  <div className="flex items-start gap-3">
                    <div className="flex-shrink-0 w-10 h-10 bg-gold-50 border border-gold-200/70 rounded-xl flex items-center justify-center">
                      <MessageSquare className="w-5 h-5 text-gold-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Memory Note</p>
                        {!isEditingNote && (
                          <button
                            onClick={() => setIsEditingNote(true)}
                            className="flex items-center justify-center min-w-[40px] min-h-[40px] hover:bg-linen-100 active:bg-linen-200/70 rounded-xl transition-colors"
                            aria-label={existingNote ? 'Edit note' : 'Add note'}
                          >
                            <Edit2 className="w-4 h-4 text-primary-600" />
                          </button>
                        )}
                      </div>

                      {isEditingNote ? (
                        <div className="space-y-3 mt-2">
                          <textarea
                            value={noteText}
                            onChange={(e) => setNoteText(e.target.value)}
                            placeholder="What happened on this day? Any special moments or milestones..."
                            maxLength={500}
                            rows={4}
                            className="w-full px-3.5 py-2.5 bg-linen-50/60 border border-linen-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500/40 focus:border-primary-400 resize-none text-sm text-ink-900 placeholder:text-ink-400"
                          />
                          <div className="flex items-center justify-between">
                            <p className="text-xs text-ink-400 tabular-nums">
                              {noteText.length}/500 characters
                            </p>
                            <div className="flex gap-2">
                              <button
                                onClick={handleCancelEdit}
                                disabled={isSavingNote}
                                className="px-3.5 py-1.5 text-sm font-medium text-ink-500 hover:bg-linen-100 rounded-xl transition-colors disabled:opacity-50"
                              >
                                Cancel
                              </button>
                              <button
                                onClick={handleSaveNote}
                                disabled={isSavingNote}
                                className="px-3.5 py-1.5 text-sm font-semibold bg-primary-600 hover:bg-primary-700 text-white rounded-xl shadow-soft transition-colors disabled:opacity-50 flex items-center gap-1.5"
                              >
                                <Check className="w-4 h-4" />
                                {isSavingNote ? 'Saving...' : 'Save'}
                              </button>
                            </div>
                          </div>
                          {noteError && (
                            <p className="text-xs text-rose-600">{noteError}</p>
                          )}
                        </div>
                      ) : (
                        <p className="text-sm text-ink-900 leading-relaxed whitespace-pre-wrap">
                          {existingNote || (
                            <span className="text-ink-400 italic">No note yet. Click the edit button to add one.</span>
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Age Display - only show if birthdate is set */}
                {settings?.baby_birthdate && (() => {
                  const age = calculateAge(settings.baby_birthdate, photo.upload_date);

                  return (
                    <div className="flex items-start gap-3 p-4 bg-white rounded-2xl border border-linen-200/80 shadow-soft">
                      <div className="flex-shrink-0 w-10 h-10 bg-primary-50 border border-primary-100 rounded-xl flex items-center justify-center">
                        <Baby className="w-5 h-5 text-primary-600" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Age in Photo</p>
                        <p className="text-base font-medium text-ink-900 mt-0.5 tabular-nums">{formatAge(age)}</p>
                        <p className="text-xs text-ink-400 mt-0.5 tabular-nums">
                          {age.totalDays} {age.totalDays === 1 ? 'day' : 'days'} old
                        </p>
                      </div>
                    </div>
                  );
                })()}

                {/* Photo Date */}
                <div className="flex items-start gap-3 p-4 bg-white rounded-2xl border border-linen-200/80 shadow-soft">
                  <div className="flex-shrink-0 w-10 h-10 bg-linen-100 border border-linen-200/70 rounded-xl flex items-center justify-center">
                    <Calendar className="w-5 h-5 text-ink-700" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Photo Date</p>
                    <p className="text-sm font-medium text-ink-900 mt-0.5 tabular-nums">{photoDate}</p>
                  </div>
                </div>

                {/* Upload Date */}
                <div className="flex items-start gap-3 p-4 bg-white rounded-2xl border border-linen-200/80 shadow-soft">
                  <div className="flex-shrink-0 w-10 h-10 bg-linen-100 border border-linen-200/70 rounded-xl flex items-center justify-center">
                    <Image className="w-5 h-5 text-ink-700" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Uploaded</p>
                    <p className="text-sm font-medium text-ink-900 mt-0.5 tabular-nums">{uploadedDate}</p>
                  </div>
                </div>

                {/* Alignment Status */}
                <div className="flex items-start gap-3 p-4 bg-white rounded-2xl border border-linen-200/80 shadow-soft">
                  <div className={`flex-shrink-0 w-10 h-10 rounded-xl border flex items-center justify-center ${
                    hasEyeDetection
                      ? 'bg-sage-50 border-sage-200/70'
                      : 'bg-linen-100 border-linen-200/70'
                  }`}>
                    {hasEyeDetection ? (
                      <Eye className="w-5 h-5 text-sage-600" />
                    ) : (
                      <EyeOff className="w-5 h-5 text-ink-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Face Detection</p>
                    <p className="text-sm font-medium text-ink-900 mt-0.5">
                      {hasEyeDetection ? (
                        photoIsAligned ? 'Eyes detected & aligned' : 'Eyes detected'
                      ) : (
                        'No eyes detected'
                      )}
                    </p>
                    {/* Show zoom level if available */}
                    {(() => {
                      if (!photo.metadata || typeof photo.metadata !== 'object') return null;
                      const metadata = photo.metadata as Record<string, unknown>;
                      const zoomLevel = ('zoom_level' in metadata && typeof metadata.zoom_level === 'number')
                        ? metadata.zoom_level
                        : null;

                      if (!zoomLevel) return null;

                      return (
                        <p className="text-xs text-ink-400 mt-1 tabular-nums">
                          Crop level: {(zoomLevel * 100).toFixed(0)}%
                          {zoomLevel >= 0.35 && ' (Tight: face focus)'}
                          {zoomLevel < 0.35 && zoomLevel >= 0.28 && ' (Medium: shows torso)'}
                          {zoomLevel < 0.28 && zoomLevel >= 0.22 && ' (Wide: upper body)'}
                          {zoomLevel < 0.22 && ' (Very wide: full context)'}
                        </p>
                      );
                    })()}
                    {(photo.signed_original_url || photo.original_url) && (
                      <a
                        href={photo.signed_original_url || photo.original_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-xs text-primary-600 hover:text-primary-700 font-semibold"
                      >
                        <ExternalLink className="w-3 h-3" />
                        View original photo
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* Manual adjust UI — inline, replaces other actions while open */}
              {adjustState.phase === 'editing' && (
                <div className="mb-4 p-4 bg-white border border-linen-200/80 rounded-2xl shadow-soft">
                  <EyeAdjust
                    previewUrl={adjustState.previewUrl}
                    imageWidth={adjustState.width}
                    imageHeight={adjustState.height}
                    initial={adjustState.initial}
                    zoomLevel={(() => {
                      // Mirror the zoom-level logic used by reAlignPhoto so
                      // the preview rectangle matches the committed crop.
                      if (settings?.baby_birthdate) {
                        const photoDate = new Date(photo.upload_date);
                        const birth = new Date(settings.baby_birthdate);
                        const ageInMonths = Math.floor(
                          (photoDate.getTime() - birth.getTime()) /
                            (1000 * 60 * 60 * 24 * 30.44)
                        );
                        return calculateZoomLevel(ageInMonths);
                      }
                      const prev = photo.metadata as Record<string, unknown> | null;
                      if (prev && typeof prev.zoom_level === 'number') {
                        return prev.zoom_level;
                      }
                      return CONSISTENT_EYE_Y;
                    })()}
                    onConfirm={handleAdjustConfirm}
                    onCancel={closeAdjust}
                    title="Fix eye alignment"
                    confirmLabel="Re-align photo"
                  />
                  {adjustError && (
                    <p className="mt-2 text-xs text-rose-600">{adjustError}</p>
                  )}
                </div>
              )}

              {adjustState.phase === 'saving' && (
                <div className="mb-4 p-4 bg-white border border-linen-200/80 rounded-2xl text-center text-sm text-ink-700 shadow-soft">
                  Re-aligning photo…
                </div>
              )}

              {/* Actions */}
              {adjustState.phase === 'idle' && (
                <div className="space-y-2.5">
                  <button
                    onClick={openAdjust}
                    className="w-full flex items-center justify-center gap-2.5 px-6 py-3.5 bg-sage-50 hover:bg-sage-100 active:bg-sage-100 border border-sage-200/80 text-sage-700 font-semibold rounded-2xl transition-colors min-h-[52px]"
                  >
                    <Target className="w-5 h-5" />
                    <span>{hasEyeDetection ? 'Adjust alignment' : 'Set eye positions'}</span>
                  </button>

                  <button
                    onClick={() => setIsAddPlaceModalOpen(true)}
                    className="w-full flex items-center justify-center gap-2.5 px-6 py-3.5 bg-white hover:bg-linen-100 active:bg-linen-200/60 border border-linen-200 text-ink-900 font-semibold rounded-2xl shadow-soft transition-colors min-h-[52px]"
                  >
                    <MapPin className="w-5 h-5 text-primary-600" />
                    <span>Tag Location</span>
                  </button>

                  <button
                    onClick={() => {
                      onDelete();
                      onClose();
                    }}
                    className="w-full flex items-center justify-center gap-2.5 px-6 py-3.5 bg-rose-50 hover:bg-rose-100/80 active:bg-rose-100 border border-rose-200/70 text-rose-700 font-semibold rounded-2xl transition-colors min-h-[52px]"
                  >
                    <Trash2 className="w-5 h-5" />
                    <span>Delete Photo</span>
                  </button>

                  {adjustError && (
                    <p className="text-xs text-rose-600">{adjustError}</p>
                  )}
                </div>
              )}

              {adjustState.phase === 'loading' && (
                <div className="text-center py-4 text-sm text-ink-500">
                  Loading photo…
                </div>
              )}

              {/* Bottom Safe Area */}
              <div className="h-6 pb-safe" />
            </div>
          </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AddPlaceModal
        photo={photo}
        isOpen={isAddPlaceModalOpen}
        onClose={() => setIsAddPlaceModalOpen(false)}
        onSuccess={() => {
          // Refresh places and photo_places
          fetchPlaces();
          fetchPhotoPlaces();
        }}
      />
    </>
  );
}
