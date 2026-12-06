import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle, MessageSquare, Target, Images, Calendar, AlertCircle, X, Loader2 } from 'lucide-react';
import { usePhotoStore, type EyeCoordinates } from '../stores/usePhotoStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { EyeDetector } from './EyeDetector';
import { DateSelector } from './DateSelector';
import { UploadButtons } from './UploadButtons';
import { PreviewControls } from './PreviewControls';
import { EyeAdjust, type EyeAdjustCoords } from './EyeAdjust';
import { getTodayLocalDateString, toLocalDateString, formatShortDate } from '../lib/dateUtils';
import { rotateImage, fileToDataURL, validateImageFile, alignPhoto, compressImage, calculateZoomLevel, type AlignmentResult } from '../lib/imageUtils';
import { extractExifDate } from '../lib/exifUtils';
import { detectEyesFromImage } from '../lib/faceDetection';
import { triggerHaptic } from '../lib/haptics';
import { logger } from '../lib/logger';
import type { ToastType } from './Toast';

const DAY_ICON_PRESETS = ['😊', '😴', '🛁', '🍼', '🎉', '🌳', '❤️', '✨', '🐾', '☀️'];

interface BatchImportState {
  running: boolean;
  total: number;
  current: number;
  currentName: string;
  uploaded: number;
  skippedDuplicates: string[];
  skippedExisting: string[];
  skippedNoDate: string[];
  failedDetection: Array<{ name: string; date: string }>;
  failedOther: string[];
}

interface UploadPhotoProps {
  showToast?: (message: string, type?: ToastType) => void;
  initialDate?: string | null;
  onInitialDateConsumed?: () => void;
}

export function UploadPhoto({
  showToast,
  initialDate,
  onInitialDateConsumed,
}: UploadPhotoProps = {}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [originalFile, setOriginalFile] = useState<File | null>(null);
  const [rotation, setRotation] = useState(0);
  const [error, setError] = useState('');
  const [customDate, setCustomDate] = useState<string>('');
  const [showBackdateUI, setShowBackdateUI] = useState(false);
  const [exifSuggestedDate, setExifSuggestedDate] = useState<string | null>(null);
  const [eyeCoords, setEyeCoords] = useState<EyeCoordinates | null>(null);
  const [detectingEyes, setDetectingEyes] = useState(false);
  const [aligning, setAligning] = useState(false);
  const [alignedFile, setAlignedFile] = useState<File | null>(null);
  const [alignTransform, setAlignTransform] = useState<AlignmentResult['transform'] | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);
  const [note, setNote] = useState('');
  const [emoji, setEmoji] = useState('💬');
  const [customEmojiInput, setCustomEmojiInput] = useState('');
  const [showNoteInput, setShowNoteInput] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<number>(0.40);
  const [qualityWarnings, setQualityWarnings] = useState<string[]>([]);
  const [imageDims, setImageDims] = useState<{ width: number; height: number } | null>(null);
  const [showAdjust, setShowAdjust] = useState(false);
  const [detectionDone, setDetectionDone] = useState(false);
  const [batchState, setBatchState] = useState<BatchImportState | null>(null);

  const hasAlignedRef = useRef(false);
  const dateFromCalendarRef = useRef(false);
  const detectionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const batchInputRef = useRef<HTMLInputElement>(null);

  const { uploadPhoto, uploading, hasUploadedToday, hasUploadedForDate, getEyeHistoryStats } = usePhotoStore();
  const { settings } = useSettingsStore();

  // Get today's date in YYYY-MM-DD format (local, not UTC)
  const today = getTodayLocalDateString();

  // Calculate minimum date (5 years ago)
  const fiveYearsAgo = new Date();
  fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
  const minDate = toLocalDateString(fiveYearsAgo);

  const displayDate = customDate || today;

  const clearDetectionTimeout = useCallback(() => {
    if (detectionTimeoutRef.current !== null) {
      clearTimeout(detectionTimeoutRef.current);
      detectionTimeoutRef.current = null;
    }
  }, []);

  const startDetectionTimeout = useCallback((ms: number) => {
    clearDetectionTimeout();
    detectionTimeoutRef.current = setTimeout(() => {
      detectionTimeoutRef.current = null;
      setDetectingEyes(false);
    }, ms);
  }, [clearDetectionTimeout]);

  // Clean up any pending detection timeout on unmount
  useEffect(() => {
    return () => clearDetectionTimeout();
  }, [clearDetectionTimeout]);

  // Reset detectionDone whenever selectedFile changes
  useEffect(() => {
    setDetectionDone(false);
  }, [selectedFile]);

  // Consume initialDate passed from CalendarView when tapping a missed day
  useEffect(() => {
    if (initialDate) {
      setCustomDate(initialDate === today ? '' : initialDate);
      setShowBackdateUI(false);
      setExifSuggestedDate(null);
      dateFromCalendarRef.current = true;
      onInitialDateConsumed?.();
    }
  }, [initialDate, today, onInitialDateConsumed]);

  const computeZoomForDate = useCallback(
    (dateStr: string): number => {
      if (!settings?.baby_birthdate) return calculateZoomLevel(0);
      const photoDate = new Date(dateStr + 'T00:00:00');
      const birthDate = new Date(settings.baby_birthdate + 'T00:00:00');
      const ageInMonths = Math.floor(
        (photoDate.getTime() - birthDate.getTime()) / (1000 * 60 * 60 * 24 * 30.44)
      );
      return calculateZoomLevel(ageInMonths);
    },
    [settings?.baby_birthdate]
  );

  const calculatedZoom = useMemo(
    () => computeZoomForDate(displayDate),
    [computeZoomForDate, displayDate]
  );

  const resetSelectionState = useCallback(() => {
    clearDetectionTimeout();
    setPreview(null);
    setSelectedFile(null);
    setOriginalFile(null);
    setRotation(0);
    setEyeCoords(null);
    setDetectingEyes(false);
    setAligning(false);
    setAlignedFile(null);
    setAlignTransform(null);
    hasAlignedRef.current = false;
    dateFromCalendarRef.current = false;
    setExifSuggestedDate(null);
    setNote('');
    setEmoji('💬');
    setCustomEmojiInput('');
    setShowNoteInput(false);
    setImageDims(null);
    setShowAdjust(false);
    setDetectionDone(false);
    setQualityWarnings([]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (cameraInputRef.current) {
      cameraInputRef.current.value = '';
    }
  }, [clearDetectionTimeout]);

  const handleDateChange = (nextDate: string) => {
    setCustomDate(nextDate);
    setExifSuggestedDate(null);
    dateFromCalendarRef.current = false;
  };

  const handleRotate = async (direction: 'left' | 'right') => {
    if (!originalFile) return;

    const newRotation = direction === 'right'
      ? (rotation + 90) % 360
      : (rotation - 90 + 360) % 360;

    try {
      const rotatedFile = await rotateImage(originalFile, newRotation);
      setSelectedFile(rotatedFile);
      setRotation(newRotation);
      setEyeCoords(null);
      setAlignedFile(null);
      setAlignTransform(null);
      hasAlignedRef.current = false;
      setDetectingEyes(true);
      setQualityWarnings([]);

      startDetectionTimeout(15000);

      // Update preview
      const dataURL = await fileToDataURL(rotatedFile);
      setPreview(dataURL);

      // Refresh image dimensions after rotation.
      try {
        const bitmap = await createImageBitmap(rotatedFile, { imageOrientation: 'from-image' });
        setImageDims({ width: bitmap.width, height: bitmap.height });
        bitmap.close();
      } catch {
        // Non-fatal — manual adjust just won't be available for this rotation.
      }
    } catch (err) {
      logger.error('Error rotating image', { error: err instanceof Error ? err.message : String(err) }, 'UploadPhoto');
      setError('Could not rotate that photo. Please try again.');
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file
    const validation = validateImageFile(file);
    if (!validation.isValid) {
      setError(validation.error!);
      return;
    }

    // Reset all state before processing new file
    clearDetectionTimeout();
    setEyeCoords(null);
    setAlignedFile(null);
    setAlignTransform(null);
    hasAlignedRef.current = false;
    setDetectingEyes(false);
    setError('');
    setQualityWarnings([]);
    setExifSuggestedDate(null);

    try {
      logger.info('Processing new photo', {
        fileName: file.name,
        fileType: file.type,
        fileSize: file.size
      }, 'UploadPhoto');

      // Read EXIF capture date BEFORE compression (canvas redraw strips EXIF)
      if (!dateFromCalendarRef.current) {
        const exifDate = await extractExifDate(file);
        if (exifDate && exifDate >= minDate && exifDate <= today && exifDate !== displayDate) {
          if (hasUploadedForDate(displayDate) && !hasUploadedForDate(exifDate)) {
            setCustomDate(exifDate === today ? '' : exifDate);
            showToast?.(`Using photo date (${formatShortDate(exifDate)})`, 'info');
          } else {
            setExifSuggestedDate(exifDate);
          }
        }
      }

      // Compress image before processing (reduces upload time and storage costs)
      // This also handles EXIF orientation correction via createImageBitmap
      const compressedFile = await compressImage(file, 1920, 0.85);

      logger.info('Image compressed successfully', {
        originalSize: file.size,
        compressedSize: compressedFile.size
      }, 'UploadPhoto');

      // Show preview first so user sees immediate feedback
      const dataURL = await fileToDataURL(compressedFile);
      setPreview(dataURL);
      setRotation(0);

      // Capture natural dimensions up-front so the manual-adjust fallback can
      // render even if detection fails.
      try {
        const bitmap = await createImageBitmap(compressedFile, { imageOrientation: 'from-image' });
        setImageDims({ width: bitmap.width, height: bitmap.height });
        bitmap.close();
      } catch {
        setImageDims(null);
      }

      // Set files in state - this will trigger eye detection via useEffect in EyeDetector
      setOriginalFile(compressedFile);
      setSelectedFile(compressedFile);

      // Start eye detection after a small delay to ensure state is updated
      await new Promise(resolve => setTimeout(resolve, 50));
      setDetectingEyes(true);

      startDetectionTimeout(20000);
    } catch (err) {
      logger.error('Error processing image', { error: err instanceof Error ? err.message : String(err) }, 'UploadPhoto');
      setError('We couldn’t open that photo. Please try choosing another image.');
    }
  };

  const handleEyeDetection = useCallback(async (coords: EyeCoordinates | null) => {
    clearDetectionTimeout();
    setDetectionDone(true);
    setEyeCoords(coords);
    setDetectingEyes(false);
    setQualityWarnings([]);

    if (!coords) {
      setAlignedFile(null);
      setAlignTransform(null);
      hasAlignedRef.current = false;
      if (imageDims) {
        setShowAdjust(true);
      }
      return;
    }

    // Build soft quality warnings.
    const warnings: string[] = [];
    if (coords.eyesOpen !== undefined && coords.eyesOpen < 0.35) {
      warnings.push('Eyes look closed — consider retaking for tighter stacking.');
    }
    if (coords.confidence < 0.35) {
      warnings.push('Low-confidence detection — alignment may drift in the timeline.');
    }

    const history = getEyeHistoryStats(20);
    if (history) {
      const dx = coords.rightEye.x - coords.leftEye.x;
      const dy = coords.rightEye.y - coords.leftEye.y;
      const eyeDist = Math.sqrt(dx * dx + dy * dy);
      const normalizedDist = eyeDist / coords.imageWidth;
      const ratio = normalizedDist / history.medianNormalizedEyeDistance;
      if (ratio < 0.45 || ratio > 2.2) {
        warnings.push('This eye spacing looks unusual vs. your other photos — detection may be off.');
      }
      if (history.medianFaceEyeRatio > 0 && coords.faceWidth && eyeDist > 0) {
        const faceEyeRatio = coords.faceWidth / eyeDist;
        const faceRatio = faceEyeRatio / history.medianFaceEyeRatio;
        if (faceRatio < 0.5 || faceRatio > 2.0) {
          warnings.push('Face-to-eye proportion looks off — double-check the crop.');
        }
      }
    }
    setQualityWarnings(warnings);

    // Automatically align photo after eye detection (only if not already done)
    if (selectedFile && !hasAlignedRef.current) {
      hasAlignedRef.current = true;
      try {
        setAligning(true);
        setError('');

        const nextZoom = computeZoomForDate(displayDate);
        setZoomLevel(nextZoom);

        const result = await alignPhoto(selectedFile, coords, nextZoom);
        setAlignedFile(result.alignedImage);
        setAlignTransform(result.transform);
        setAligning(false);
      } catch (err) {
        logger.error('Alignment error', { error: err instanceof Error ? err.message : String(err) }, 'UploadPhoto');
        setAligning(false);
        setError('Couldn’t auto-align this photo — you can place the eyes manually or upload as-is.');
        setAlignedFile(null);
        setAlignTransform(null);
        hasAlignedRef.current = false;
      }
    }
  }, [clearDetectionTimeout, computeZoomForDate, displayDate, getEyeHistoryStats, imageDims, selectedFile]);

  const handleDetectionError = useCallback((err: Error) => {
    clearDetectionTimeout();
    setDetectionDone(true);
    logger.error('Eye detection error', { error: err.message }, 'UploadPhoto');
    setDetectingEyes(false);
    setAlignedFile(null);
    setAlignTransform(null);
    hasAlignedRef.current = false;
    if (imageDims) {
      setShowAdjust(true);
    }
  }, [clearDetectionTimeout, imageDims]);

  const handleManualAdjust = async (placed: EyeAdjustCoords) => {
    setDetectionDone(true);
    if (!imageDims) {
      setShowAdjust(false);
      return;
    }
    const coords: EyeCoordinates = {
      leftEye: placed.leftEye,
      rightEye: placed.rightEye,
      confidence: 1.0,
      imageWidth: imageDims.width,
      imageHeight: imageDims.height,
    };
    setShowAdjust(false);
    setAlignedFile(null);
    setAlignTransform(null);
    hasAlignedRef.current = false;
    await handleEyeDetection(coords);
  };

  const handleUpload = async () => {
    if (!selectedFile) {
      setError('Please select a photo first.');
      return;
    }

    try {
      setError('');
      await uploadPhoto(
        selectedFile,
        alignedFile,
        eyeCoords,
        alignedFile ? alignTransform : null,
        displayDate,
        note || undefined,
        emoji,
        alignedFile ? zoomLevel : undefined
      );

      triggerHaptic('success');
      setShowSuccess(true);

      const formattedDate = new Date(displayDate + 'T00:00:00').toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });

      if (showToast) {
        showToast(`Photo added for ${formattedDate}`, 'success');
      }

      setTimeout(() => setShowSuccess(false), 1500);

      setTimeout(() => {
        resetSelectionState();
        setCustomDate('');
      }, 500);
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Something went wrong while uploading. Please try again.';
      logger.error('Upload error', { error: errorMessage }, 'UploadPhoto');
      setError(errorMessage);
    }
  };

  const handleBatchSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    if (batchInputRef.current) {
      batchInputRef.current.value = '';
    }

    const usedDates = new Set<string>();
    const initialBatch: BatchImportState = {
      running: true,
      total: files.length,
      current: 0,
      currentName: files[0]?.name || '',
      uploaded: 0,
      skippedDuplicates: [],
      skippedExisting: [],
      skippedNoDate: [],
      failedDetection: [],
      failedOther: [],
    };
    setBatchState(initialBatch);
    setError('');

    const skippedDuplicates: string[] = [];
    const skippedExisting: string[] = [];
    const skippedNoDate: string[] = [];
    const failedDetection: Array<{ name: string; date: string }> = [];
    const failedOther: string[] = [];
    let uploadedCount = 0;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setBatchState({
        running: true,
        total: files.length,
        current: i + 1,
        currentName: file.name,
        uploaded: uploadedCount,
        skippedDuplicates: [...skippedDuplicates],
        skippedExisting: [...skippedExisting],
        skippedNoDate: [...skippedNoDate],
        failedDetection: [...failedDetection],
        failedOther: [...failedOther],
      });

      try {
        const validation = validateImageFile(file);
        if (!validation.isValid) {
          failedOther.push(`${file.name} (${validation.error || 'unsupported'})`);
          continue;
        }

        const exifDate = await extractExifDate(file);
        if (!exifDate || exifDate < minDate || exifDate > today) {
          skippedNoDate.push(file.name);
          continue;
        }

        if (usedDates.has(exifDate)) {
          skippedDuplicates.push(`${formatShortDate(exifDate)} (${file.name})`);
          continue;
        }

        if (usePhotoStore.getState().hasUploadedForDate(exifDate)) {
          skippedExisting.push(`${formatShortDate(exifDate)} (${file.name})`);
          continue;
        }

        const compressed = await compressImage(file, 1920, 0.85);
        const coords = await detectEyesFromImage(compressed);
        if (!coords) {
          failedDetection.push({ name: file.name, date: exifDate });
          continue;
        }

        const photoZoom = computeZoomForDate(exifDate);
        const aligned = await alignPhoto(compressed, coords, photoZoom);
        await uploadPhoto(
          compressed,
          aligned.alignedImage,
          coords,
          aligned.transform,
          exifDate,
          undefined,
          undefined,
          photoZoom
        );

        usedDates.add(exifDate);
        uploadedCount += 1;
      } catch (err) {
        logger.error('Batch import item failed', {
          fileName: file.name,
          error: err instanceof Error ? err.message : String(err),
        }, 'UploadPhoto');
        failedOther.push(file.name);
      }
    }

    setBatchState({
      running: false,
      total: files.length,
      current: files.length,
      currentName: '',
      uploaded: uploadedCount,
      skippedDuplicates,
      skippedExisting,
      skippedNoDate,
      failedDetection,
      failedOther,
    });

    if (uploadedCount > 0) {
      triggerHaptic('success');
      showToast?.(
        `Imported ${uploadedCount} photo${uploadedCount === 1 ? '' : 's'} to your timeline`,
        'success'
      );
    }
  };

  const handleCameraCapture = () => {
    cameraInputRef.current?.click();
  };

  const handleGallerySelect = () => {
    fileInputRef.current?.click();
  };

  const handleBatchClick = () => {
    batchInputRef.current?.click();
  };

  const renderBatchCard = () => {
    if (!batchState) return null;

    if (batchState.running) {
      const pct = Math.round((batchState.current / Math.max(batchState.total, 1)) * 100);
      return (
        <div className="mt-4 p-4 bg-primary-50/80 border border-primary-200/80 rounded-2xl">
          <div className="flex items-center gap-3 mb-2.5">
            <Loader2 className="w-5 h-5 text-primary-600 animate-spin shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-primary-900 tabular-nums">
                Aligning {batchState.current} of {batchState.total}…
              </p>
              <p className="text-xs text-primary-700 truncate">{batchState.currentName}</p>
            </div>
          </div>
          <div className="w-full h-2 bg-primary-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-primary-600 to-primary-500 transition-all duration-300 rounded-full"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      );
    }

    return (
      <div className="mt-4 p-4 bg-linen-50 border border-linen-200 rounded-2xl space-y-2.5 text-sm">
        <div className="flex items-center justify-between">
          <p className="font-semibold text-ink-900 tabular-nums">
            Batch import complete · {batchState.uploaded} added
          </p>
          <button
            type="button"
            onClick={() => setBatchState(null)}
            className="text-xs font-medium text-ink-500 hover:text-ink-900 px-2 py-1 rounded-lg hover:bg-linen-100 transition-colors"
          >
            Dismiss
          </button>
        </div>

        {batchState.skippedDuplicates.length > 0 && (
          <p className="text-xs text-ink-500">
            Kept the first photo per day (skipped {batchState.skippedDuplicates.length} extra same-day photo{batchState.skippedDuplicates.length === 1 ? '' : 's'}).
          </p>
        )}

        {batchState.skippedExisting.length > 0 && (
          <p className="text-xs text-ink-500">
            Skipped {batchState.skippedExisting.length} date{batchState.skippedExisting.length === 1 ? '' : 's'} already on your calendar.
          </p>
        )}

        {batchState.skippedNoDate.length > 0 && (
          <p className="text-xs text-gold-600">
            {batchState.skippedNoDate.length} photo{batchState.skippedNoDate.length === 1 ? '' : 's'} had no usable camera date (upload individually to pick a date).
          </p>
        )}

        {batchState.failedDetection.length > 0 && (
          <div className="p-3 bg-gold-50 border border-gold-200/80 rounded-xl text-xs text-ink-700">
            <p className="font-semibold text-ink-900 mb-1">
              Couldn’t auto-detect eyes on {batchState.failedDetection.length} photo{batchState.failedDetection.length === 1 ? '' : 's'} — upload these individually to align by hand:
            </p>
            <ul className="list-disc list-inside space-y-0.5 text-ink-700">
              {batchState.failedDetection.map((item, idx) => (
                <li key={`${item.name}-${idx}`}>
                  {item.name} ({formatShortDate(item.date)})
                </li>
              ))}
            </ul>
          </div>
        )}

        {batchState.failedOther.length > 0 && (
          <p className="text-xs text-rose-700">
            {batchState.failedOther.length} file{batchState.failedOther.length === 1 ? '' : 's'} couldn’t be processed.
          </p>
        )}
      </div>
    );
  };

  // Hidden batch input shared across both views
  const batchInputElement = (
    <input
      ref={batchInputRef}
      type="file"
      multiple
      accept="image/*,.heic,.heif"
      onChange={handleBatchSelect}
      className="hidden"
    />
  );

  // Show success message with option to upload for previous dates or batch import
  if (hasUploadedToday() && !customDate) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-5 sm:p-6"
      >
        {batchInputElement}

        <div className="bg-sage-50/70 border border-sage-200/80 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-sage-100 text-sage-600 flex items-center justify-center shrink-0">
              <CheckCircle className="w-5 h-5" />
            </div>
            <div>
              <p className="font-serif text-lg font-semibold text-ink-900 leading-snug">
                Today’s moment is captured
              </p>
              <p className="text-sm text-sage-700 mt-0.5">
                Come back tomorrow to add the next frame
              </p>
            </div>
          </div>

          {!showBackdateUI && (
            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
              <button
                type="button"
                onClick={() => setShowBackdateUI(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/90 hover:bg-white border border-sage-200/80 text-xs font-semibold text-ink-700 hover:text-ink-900 transition-colors min-h-[38px]"
              >
                <Calendar className="w-3.5 h-3.5 text-sage-600" />
                <span>Add a past day</span>
              </button>
              <button
                type="button"
                onClick={handleBatchClick}
                disabled={batchState?.running}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/90 hover:bg-white border border-sage-200/80 text-xs font-semibold text-ink-700 hover:text-ink-900 transition-colors min-h-[38px] disabled:opacity-50"
              >
                <Images className="w-3.5 h-3.5 text-sage-600" />
                <span>Batch Import</span>
              </button>
            </div>
          )}
        </div>

        {showBackdateUI && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            className="border-t border-linen-200/80 mt-4 pt-4"
          >
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-serif text-base font-semibold text-ink-900">
                Add a past day
              </h3>
              <button
                type="button"
                onClick={() => setShowBackdateUI(false)}
                className="text-xs font-medium text-ink-500 hover:text-ink-900 px-2 py-1 rounded-lg hover:bg-linen-100 transition-colors"
              >
                Cancel
              </button>
            </div>
            <p className="text-xs text-ink-500 mb-3">
              Select a date below to upload a photo for a day you missed:
            </p>

            <DateSelector
              customDate={customDate}
              today={today}
              minDate={minDate}
              onDateChange={handleDateChange}
            />
          </motion.div>
        )}

        {renderBatchCard()}
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white rounded-3xl border border-linen-200/80 shadow-card p-5 sm:p-6 relative"
    >
      {batchInputElement}

      <div className="flex items-baseline justify-between gap-3 mb-4">
        <h2 className="font-serif text-2xl font-semibold text-ink-900">
          {customDate ? 'Add a Past Moment' : "Today's Photo"}
        </h2>
        <span className="text-xs font-medium text-ink-400 tabular-nums">
          {formatShortDate(displayDate)}
        </span>
      </div>

      {/* Date Selection */}
      <DateSelector
        customDate={customDate}
        today={today}
        minDate={minDate}
        onDateChange={handleDateChange}
      />

      {/* EXIF Auto-Date Suggestion Pill */}
      {exifSuggestedDate && exifSuggestedDate !== displayDate && (
        <div className="mb-4 flex items-center justify-between gap-2 px-4 py-2.5 bg-gold-50/90 border border-gold-200/80 rounded-2xl text-sm">
          <button
            type="button"
            onClick={() => {
              setCustomDate(exifSuggestedDate === today ? '' : exifSuggestedDate);
              setExifSuggestedDate(null);
              triggerHaptic('selection');
            }}
            className="flex items-center gap-2 text-ink-900 hover:text-primary-700 font-medium text-left flex-1 transition-colors"
          >
            <Calendar className="w-4 h-4 shrink-0 text-gold-600" />
            <span>
              Photo taken on <span className="tabular-nums">{formatShortDate(exifSuggestedDate)}</span> —{' '}
              <span className="underline text-primary-700 font-semibold">Use that date</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setExifSuggestedDate(null)}
            aria-label="Dismiss date suggestion"
            className="p-1 text-ink-400 hover:text-ink-700 rounded-full transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {!preview ? (
        <div>
          {/* Check if a photo already exists for the selected date */}
          {hasUploadedForDate(displayDate) ? (
            <div className="p-5 bg-gold-50/70 border border-gold-200/80 rounded-2xl text-center">
              <div className="font-serif text-base font-semibold text-ink-900 mb-1">
                Photo already uploaded for this date
              </div>
              <p className="text-ink-700 text-sm">
                {displayDate === today
                  ? "You've already uploaded a photo for today."
                  : `A photo already exists for ${new Date(displayDate + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.`
                }
              </p>
              <p className="text-ink-500 text-xs mt-2">
                Delete the existing photo from the gallery if you want to replace it.
              </p>
            </div>
          ) : (
            <>
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileSelect}
                className="hidden"
              />

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileSelect}
                className="hidden"
              />

              <UploadButtons
                onCameraClick={handleCameraCapture}
                onGalleryClick={handleGallerySelect}
              />

              <button
                type="button"
                onClick={handleBatchClick}
                disabled={batchState?.running}
                className="mt-3 w-full py-3 px-4 bg-white hover:bg-linen-50 active:bg-linen-100 border border-linen-200/90 rounded-2xl text-sm font-medium text-ink-600 hover:text-ink-900 transition-colors flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50"
              >
                <Images className="w-4 h-4 text-ink-400" />
                <span>Batch Import from Camera Roll</span>
              </button>
              <p className="mt-1.5 text-[11px] text-ink-400 text-center leading-snug">
                Select as many photos as you like — we&apos;ll read each photo&apos;s date taken, keep the first one per day, and place it on your calendar.
              </p>
            </>
          )}

          {renderBatchCard()}
        </div>
      ) : (
        <div>
          {/* Run eye detection on selected file */}
          {selectedFile && !showAdjust && !detectionDone && (
            <EyeDetector
              imageFile={selectedFile}
              onDetection={handleEyeDetection}
              onError={handleDetectionError}
            />
          )}

          {showAdjust && preview && imageDims ? (
            <EyeAdjust
              previewUrl={preview}
              imageWidth={imageDims.width}
              imageHeight={imageDims.height}
              initial={eyeCoords ? { leftEye: eyeCoords.leftEye, rightEye: eyeCoords.rightEye } : null}
              zoomLevel={calculatedZoom}
              onConfirm={handleManualAdjust}
              onCancel={() => setShowAdjust(false)}
              confirmLabel="Use these positions"
            />
          ) : (
            <>
              <PreviewControls
                preview={preview}
                detectingEyes={detectingEyes}
                aligning={aligning}
                uploading={uploading}
                hasEyeCoords={!!eyeCoords}
                eyeCoords={eyeCoords}
                zoomLevel={zoomLevel}
                qualityWarnings={qualityWarnings}
                onRotateLeft={() => handleRotate('left')}
                onRotateRight={() => handleRotate('right')}
                onUpload={handleUpload}
              />

              {imageDims && !detectingEyes && !aligning && !uploading && (
                <button
                  type="button"
                  onClick={() => setShowAdjust(true)}
                  className="mt-3 w-full py-2.5 px-4 bg-linen-50 hover:bg-linen-100 border border-linen-200 rounded-2xl text-sm font-medium text-ink-700 transition-colors flex items-center justify-center gap-2 min-h-[44px]"
                >
                  <Target className="w-4 h-4 text-primary-600" />
                  <span>
                    {eyeCoords ? 'Adjust eye positions manually' : 'Place eyes manually'}
                  </span>
                </button>
              )}
            </>
          )}

          {/* Day Icon Picker (inline 1-tap curated presets + optional custom emoji) */}
          <div className="mt-5 mb-3">
            <label className="block text-xs font-semibold uppercase tracking-wider text-ink-500 mb-2.5">
              Day Icon (optional)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {DAY_ICON_PRESETS.map((preset) => {
                const isSelected = emoji === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setEmoji(isSelected ? '💬' : preset);
                      setCustomEmojiInput('');
                      triggerHaptic('selection');
                    }}
                    aria-label={`Select ${preset} icon`}
                    aria-pressed={isSelected}
                    className={`w-10 h-10 text-xl rounded-xl border transition-all flex items-center justify-center ${
                      isSelected
                        ? 'border-primary-500 bg-primary-50 ring-2 ring-primary-200 scale-105 shadow-soft'
                        : 'border-linen-200 bg-linen-50/60 hover:border-linen-300 hover:bg-linen-100'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}

              <input
                type="text"
                value={customEmojiInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomEmojiInput(val);
                  const chars = [...val.trim()];
                  if (chars[0]) {
                    setEmoji(chars[0]);
                  } else {
                    setEmoji('💬');
                  }
                }}
                placeholder="+"
                aria-label="Custom emoji"
                title="Type any emoji"
                className="w-10 h-10 text-center text-lg border border-dashed border-linen-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500/40 focus:border-primary-500 bg-linen-50/40 placeholder:text-ink-400"
              />
            </div>
            <p className="text-xs text-ink-400 mt-1.5">
              {emoji === '💬' ? 'Tap an icon to tag today’s vibe' : `Selected: ${emoji} (tap again to clear)`}
            </p>
          </div>

          {/* Memory Note Input */}
          <div className="mt-4 mb-2">
            <button
              type="button"
              onClick={() => setShowNoteInput(!showNoteInput)}
              className="flex items-center gap-2 text-sm font-medium text-ink-500 hover:text-ink-900 transition-colors"
            >
              <MessageSquare className="w-4 h-4 text-primary-600" />
              <span>{showNoteInput ? 'Hide' : 'Add a'} memory note (optional)</span>
            </button>

            <AnimatePresence>
              {showNoteInput && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mt-3"
                >
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="What happened today? Any special moments or milestones..."
                    maxLength={500}
                    rows={3}
                    className="w-full px-3.5 py-2.5 bg-linen-50/60 border border-linen-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-primary-500/40 focus:border-primary-400 resize-none text-sm text-ink-900 placeholder:text-ink-400"
                  />
                  <p className="text-xs text-ink-400 mt-1 tabular-nums">
                    {note.length}/500 characters
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="mt-4">
            <motion.button
              type="button"
              onClick={resetSelectionState}
              whileHover={{ scale: uploading ? 1 : 1.01 }}
              whileTap={{ scale: uploading ? 1 : 0.98 }}
              transition={{ type: 'spring', stiffness: 400, damping: 18 }}
              className="w-full bg-linen-100 hover:bg-linen-200/80 active:bg-linen-200 text-ink-700 font-medium py-3 px-4 rounded-2xl transition-colors min-h-[48px] touch-manipulation disabled:opacity-50"
              disabled={uploading}
            >
              Cancel
            </motion.button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 p-3.5 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-3 text-rose-900"
        >
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <p className="text-sm leading-snug flex-1">{error}</p>
          <button
            type="button"
            onClick={() => setError('')}
            aria-label="Dismiss error"
            className="p-0.5 text-rose-500 hover:text-rose-700 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Success Animation Overlay */}
      <AnimatePresence>
        {showSuccess && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="absolute inset-0 flex items-center justify-center bg-white/95 backdrop-blur-sm rounded-3xl"
          >
            <div className="text-center">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 220, damping: 16 }}
                className="inline-flex items-center justify-center w-18 h-18 p-4 bg-sage-500 rounded-full mb-3 shadow-soft"
              >
                <CheckCircle className="w-10 h-10 text-white" />
              </motion.div>
              <p className="font-serif text-xl font-semibold text-ink-900">Moment Saved</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
