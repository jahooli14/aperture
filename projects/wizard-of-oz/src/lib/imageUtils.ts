/**
 * Image manipulation utilities for photo uploads and alignment
 */

export interface EyeCoordinates {
  // Convention: leftEye appears on the LEFT side of the image when the face is
  // upright (i.e. subject's RIGHT eye). rightEye is subject's LEFT eye.
  leftEye: { x: number; y: number };
  rightEye: { x: number; y: number };
  confidence: number;
  imageWidth: number;
  imageHeight: number;
  eyesOpen?: number;
  faceWidth?: number;
  irisAgreement?: number;
}

export interface AlignmentResult {
  alignedImage: File;
  transform: {
    rotation: number;
    scale: number;
    translateX: number;
    translateY: number;
  };
}


const SUPPORTED_IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|avif|bmp)$/i;
const HEIC_EXT_RE = /\.(heic|heif)$/i;
const MAX_PADDED_CANVAS_PIXELS = 14_000_000;

function isHeicFile(file: File): boolean {
  return (
    file.type === 'image/heic' ||
    file.type === 'image/heif' ||
    HEIC_EXT_RE.test(file.name)
  );
}

/**
 * Compresses an image to reduce file size while maintaining quality.
 * Uses createImageBitmap with imageOrientation: 'from-image' to apply EXIF rotation
 * consistently across all browsers. This avoids the double-correction bug that occurs
 * when using an <img> element in Chrome 81+ where ctx.drawImage() already applies
 * CSS image-orientation: from-image before any manual EXIF transforms are applied.
 * Caps both width and height (preserving aspect ratio) so tall screenshots or
 * panoramas do not exhaust memory.
 * @param file - The image file to compress
 * @param maxWidth - Maximum width (default 1920)
 * @param quality - JPEG quality 0-1 (default 0.85)
 * @param maxHeight - Maximum height (defaults to maxWidth)
 * @returns Promise resolving to compressed image file with correct orientation and no EXIF
 */
export async function compressImage(
  file: File,
  maxWidth = 1920,
  quality = 0.85,
  maxHeight = maxWidth
): Promise<File> {
  const baseName = file.name.replace(/\.[^/.]+$/, '');
  const newFileName = `${baseName}.jpg`;

  // createImageBitmap with imageOrientation: 'from-image' applies EXIF rotation
  // before we ever touch the pixels. bitmap.width/height are the display dimensions
  // (already swapped for 90°/270° rotations). canvas.toBlob strips all metadata so
  // the output JPEG has orientation baked into its pixels with no EXIF tag.
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (err) {
    if (isHeicFile(file)) {
      throw new Error(
        'This browser cannot decode HEIC/HEIF photos directly. Please convert the photo to JPEG or PNG (or open in Safari on iOS/macOS) and try again.'
      );
    }
    throw err;
  }

  let outW = bitmap.width;
  let outH = bitmap.height;
  const scale = Math.min(1, maxWidth / outW, maxHeight / outH);
  if (scale < 1) {
    outW = Math.max(1, Math.round(outW * scale));
    outH = Math.max(1, Math.round(outH * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0, outW, outH);
  bitmap.close();

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to compress image'));
          return;
        }
        resolve(new File([blob], newFileName, { type: 'image/jpeg' }));
      },
      'image/jpeg',
      quality
    );
  });
}

/**
 * Rotates an image file by the specified degrees.
 * Uses createImageBitmap with { imageOrientation: 'from-image' } to mirror the
 * EXIF handling used by compressImage and the eye detector. Keeps the whole
 * upload pipeline on one consistent orientation path.
 * @param file - The image file to rotate
 * @param degrees - Degrees to rotate (0, 90, 180, or 270)
 * @returns Promise resolving to rotated image file
 */
export async function rotateImage(file: File, degrees: number): Promise<File> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (degrees === 90 || degrees === 270) {
    canvas.width = bitmap.height;
    canvas.height = bitmap.width;
  } else {
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
  }

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((degrees * Math.PI) / 180);
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  ctx.restore();
  bitmap.close();

  const outputType = file.type && file.type.startsWith('image/') ? file.type : 'image/jpeg';
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to rotate image'));
          return;
        }
        resolve(new File([blob], file.name, { type: outputType }));
      },
      outputType,
      0.92
    );
  });
}

/**
 * Converts a File to a data URL for preview display
 * @param file - The file to convert
 * @returns Promise resolving to data URL string
 */
export function fileToDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      resolve(reader.result as string);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Validates an image file
 * Note: Size validation is relaxed because images are automatically compressed before upload.
 * We only reject extremely large files (>50MB) that would cause memory issues during compression.
 * @param file - The file to validate
 * @returns Object with isValid flag and optional error message
 */
export function validateImageFile(file: File): { isValid: boolean; error?: string } {
  const hasImageMime = file.type.startsWith('image/');
  const hasHeicExt = isHeicFile(file);
  const hasKnownImageExt = SUPPORTED_IMAGE_EXT_RE.test(file.name);

  // Many browsers (especially desktop Chrome/Windows or mobile share sheets)
  // report an empty file.type for HEIC/HEIF or occasionally JPEG/PNG files.
  // Allow image/* MIME types, HEIC/HEIF files, or known image extensions.
  if (!hasImageMime && !hasHeicExt && !hasKnownImageExt) {
    return {
      isValid: false,
      error: 'Please select an image file (JPEG, PNG, WebP, or HEIC).',
    };
  }

  // Only reject extremely large files that would cause memory issues
  // Normal large photos (10-30MB from modern cameras) are fine - we compress them
  if (file.size > 50 * 1024 * 1024) {
    return { isValid: false, error: 'Image is too large (max 50MB). Please select a smaller image.' };
  }

  return { isValid: true };
}

/**
 * Target dimensions for aligned photos
 * Eyes should be horizontally aligned at variable Y position (age-based)
 * Left eye at 33%, right eye at 67% horizontally
 */
const TARGET_WIDTH = 1080;
const TARGET_HEIGHT = 1350;

/**
 * Calculate appropriate zoom level (eye Y position) based on baby's age
 * Uses smooth, gradual transitions to avoid jarring jumps in timelapse
 * Zoom evolves as baby grows to show more context and environment
 *
 * @param ageInMonths - Baby's age in months at time of photo
 * @returns Y position as fraction (0-1) where eyes should be positioned
 */
export function calculateZoomLevel(ageInMonths: number): number {
  // Start: 0.40 (tight crop for newborns)
  // End: 0.20 (wide crop for 3+ years)
  // Smooth logarithmic curve for gradual zoom out

  const START_ZOOM = 0.40;
  const END_ZOOM = 0.20;
  const MAX_AGE = 36; // 3 years

  if (ageInMonths <= 0) return START_ZOOM;
  if (ageInMonths >= MAX_AGE) return END_ZOOM;

  // Use logarithmic interpolation for smooth, natural transition
  // More rapid change early (newborn phase) then gradual
  const t = ageInMonths / MAX_AGE;
  const logT = Math.log(1 + t * 9) / Math.log(10); // log scale 1-10

  return START_ZOOM - (START_ZOOM - END_ZOOM) * logT;
}

/**
 * Get target eye positions for a given zoom level
 * @param zoomLevel - Y position as fraction (0-1) where eyes should be
 * @returns Object with left and right eye target positions
 */
function getTargetEyePositions(zoomLevel: number) {
  return {
    leftEye: { x: TARGET_WIDTH * 0.33, y: TARGET_HEIGHT * zoomLevel },
    rightEye: { x: TARGET_WIDTH * 0.67, y: TARGET_HEIGHT * zoomLevel }
  };
}

/**
 * Project the final crop rectangle back into source-image coordinates. Used by
 * PreviewControls to show the user exactly what will be committed to the
 * timeline before they upload. Pure function — no DOM dependencies — so it's
 * easy to unit-test the sign conventions that otherwise silently drift.
 *
 * Mirrors the maths in `alignPhoto`: we pick a scale such that the eye line
 * spans 34% of TARGET_WIDTH, then the crop's vertical center sits offset from
 * the eye midpoint along the face's local up-axis by `H*(0.5 - zoomLevel)/scale`.
 */
export function computeCropRect(
  eyes: { leftEye: { x: number; y: number }; rightEye: { x: number; y: number } },
  zoomLevel: number
): {
  cx: number;
  cy: number;
  width: number;
  height: number;
  angleDeg: number;
  scale: number;
} | null {
  const dx = eyes.rightEye.x - eyes.leftEye.x;
  const dy = eyes.rightEye.y - eyes.leftEye.y;
  const eyeDist = Math.sqrt(dx * dx + dy * dy);
  if (!(eyeDist > 0)) return null;

  const angleRad = Math.atan2(dy, dx);
  const targetEyeDist = TARGET_WIDTH * 0.34;
  const scale = targetEyeDist / eyeDist;
  const cropW = TARGET_WIDTH / scale;
  const cropH = TARGET_HEIGHT / scale;

  const sourceEyeCenterX = (eyes.leftEye.x + eyes.rightEye.x) / 2;
  const sourceEyeCenterY = (eyes.leftEye.y + eyes.rightEye.y) / 2;

  // Target-space offset from eye midpoint to crop center is (0, H*(0.5 - zoom)).
  // Apply R(angle)/scale to project into source space (y-down image coords).
  const centerOffset = (TARGET_HEIGHT * (0.5 - zoomLevel)) / scale;
  const cx = sourceEyeCenterX - Math.sin(angleRad) * centerOffset;
  const cy = sourceEyeCenterY + Math.cos(angleRad) * centerOffset;

  return {
    cx,
    cy,
    width: cropW,
    height: cropH,
    angleDeg: (angleRad * 180) / Math.PI,
    scale,
  };
}

/**
 * Project the four corners of the output canvas back into source-image
 * coordinates given the affine transform alignPhoto uses (rotate by -angle,
 * scale, translate so the eye midpoint lands at targetCenter). The convex hull
 * of these four points is exactly the region of the source sampled by the
 * aligned render — anywhere outside the source rectangle produces white.
 */
function projectCanvasCornersToSource(
  sourceCenterX: number,
  sourceCenterY: number,
  angleRad: number,
  scale: number,
  zoomLevel: number
): Array<{ x: number; y: number }> {
  const targetCenterX = TARGET_WIDTH * 0.5;
  const targetCenterY = TARGET_HEIGHT * zoomLevel;
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const corners: Array<[number, number]> = [
    [0, 0],
    [TARGET_WIDTH, 0],
    [TARGET_WIDTH, TARGET_HEIGHT],
    [0, TARGET_HEIGHT],
  ];
  return corners.map(([cx, cy]) => {
    const dx = cx - targetCenterX;
    const dy = cy - targetCenterY;
    return {
      x: sourceCenterX + (cos * dx - sin * dy) / scale,
      y: sourceCenterY + (sin * dx + cos * dy) / scale,
    };
  });
}

/**
 * Per-edge mirror padding (in source pixels) needed so that the rotated+scaled
 * source covers every canvas pixel. Zero on all four sides for well-framed
 * shots — only positive when the face sits close to a source edge or the tilt
 * pushes a canvas corner outside the source rectangle.
 */
export function computeAlignmentPadding(
  bitmapWidth: number,
  bitmapHeight: number,
  sourceCenterX: number,
  sourceCenterY: number,
  angleRad: number,
  scale: number,
  zoomLevel: number
): { padLeft: number; padRight: number; padTop: number; padBottom: number } {
  const projected = projectCanvasCornersToSource(
    sourceCenterX, sourceCenterY, angleRad, scale, zoomLevel
  );
  const xs = projected.map((p) => p.x);
  const ys = projected.map((p) => p.y);
  return {
    padLeft: Math.max(0, Math.ceil(-Math.min(...xs))),
    padRight: Math.max(0, Math.ceil(Math.max(...xs) - bitmapWidth)),
    padTop: Math.max(0, Math.ceil(-Math.min(...ys))),
    padBottom: Math.max(0, Math.ceil(Math.max(...ys) - bitmapHeight)),
  };
}

/**
 * Returns true if the existing aligned render has white triangles in the
 * corners — i.e. the rotated source rectangle didn't fully cover the output
 * canvas at the time it was rendered. Pure function over stored DB fields,
 * so the legacy-fix backfill can decide which rows to re-align without
 * fetching any pixels.
 */
export function hasWhiteCorners(
  alignmentTransform: { rotation: number; scale: number },
  eyeCoordinates: {
    leftEye: { x: number; y: number };
    rightEye: { x: number; y: number };
    imageWidth: number;
    imageHeight: number;
  },
  zoomLevel: number
): boolean {
  // Stored `rotation` is `-angle * 180/π` (see alignPhoto below).
  const angleRad = (-alignmentTransform.rotation * Math.PI) / 180;
  const { leftEye, rightEye, imageWidth, imageHeight } = eyeCoordinates;
  const sourceCenterX = (leftEye.x + rightEye.x) / 2;
  const sourceCenterY = (leftEye.y + rightEye.y) / 2;
  const projected = projectCanvasCornersToSource(
    sourceCenterX, sourceCenterY, angleRad, alignmentTransform.scale, zoomLevel
  );
  return projected.some(
    (p) => p.x < 0 || p.x > imageWidth || p.y < 0 || p.y > imageHeight
  );
}

/**
 * Edge-clamp pad the source bitmap so the affine transform in alignPhoto can
 * sample past the original bounds without revealing white in the corners.
 *
 * Each edge stretches the outermost row/column of source pixels (1px thick)
 * outward to fill the pad strip. Unlike mirror reflection, this can't duplicate
 * recognizable content like a face that's near the source edge — the source
 * strip has no spatial variation to repeat, just the edge colour smearing
 * outward.
 *
 * Returns the original bitmap unchanged when no padding is needed.
 */
async function padBitmapWithEdgeClamp(
  bitmap: ImageBitmap,
  pad: { padLeft: number; padRight: number; padTop: number; padBottom: number }
): Promise<{ paddedBitmap: ImageBitmap; padLeft: number; padTop: number; downscale: number }> {
  const { padLeft, padRight, padTop, padBottom } = pad;
  if (!padLeft && !padRight && !padTop && !padBottom) {
    return { paddedBitmap: bitmap, padLeft: 0, padTop: 0, downscale: 1 };
  }

  const fullW = bitmap.width + padLeft + padRight;
  const fullH = bitmap.height + padTop + padBottom;
  const fullArea = fullW * fullH;

  // Guard against exceeding iOS Safari's ~16.7MP canvas allocation limit by
  // proportionally scaling down the bitmap and padding when area > 14MP.
  const downscale =
    fullArea > MAX_PADDED_CANVAS_PIXELS
      ? Math.sqrt(MAX_PADDED_CANVAS_PIXELS / fullArea) * 0.999
      : 1;

  const sBitmapW = Math.max(1, Math.round(bitmap.width * downscale));
  const sBitmapH = Math.max(1, Math.round(bitmap.height * downscale));
  const sPadLeft = Math.round(padLeft * downscale);
  const sPadRight = Math.round(padRight * downscale);
  const sPadTop = Math.round(padTop * downscale);
  const sPadBottom = Math.round(padBottom * downscale);

  const canvas = document.createElement('canvas');
  canvas.width = sBitmapW + sPadLeft + sPadRight;
  canvas.height = sBitmapH + sPadTop + sPadBottom;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.drawImage(bitmap, sPadLeft, sPadTop, sBitmapW, sBitmapH);

  if (sPadTop > 0) {
    ctx.drawImage(bitmap, 0, 0, bitmap.width, 1,
                  sPadLeft, 0, sBitmapW, sPadTop);
  }
  if (sPadBottom > 0) {
    ctx.drawImage(bitmap, 0, bitmap.height - 1, bitmap.width, 1,
                  sPadLeft, sPadTop + sBitmapH, sBitmapW, sPadBottom);
  }
  if (sPadLeft > 0) {
    ctx.drawImage(bitmap, 0, 0, 1, bitmap.height,
                  0, sPadTop, sPadLeft, sBitmapH);
  }
  if (sPadRight > 0) {
    ctx.drawImage(bitmap, bitmap.width - 1, 0, 1, bitmap.height,
                  sPadLeft + sBitmapW, sPadTop, sPadRight, sBitmapH);
  }
  if (sPadTop > 0 && sPadLeft > 0) {
    ctx.drawImage(bitmap, 0, 0, 1, 1, 0, 0, sPadLeft, sPadTop);
  }
  if (sPadTop > 0 && sPadRight > 0) {
    ctx.drawImage(bitmap, bitmap.width - 1, 0, 1, 1,
                  sPadLeft + sBitmapW, 0, sPadRight, sPadTop);
  }
  if (sPadBottom > 0 && sPadLeft > 0) {
    ctx.drawImage(bitmap, 0, bitmap.height - 1, 1, 1,
                  0, sPadTop + sBitmapH, sPadLeft, sPadBottom);
  }
  if (sPadBottom > 0 && sPadRight > 0) {
    ctx.drawImage(bitmap, bitmap.width - 1, bitmap.height - 1, 1, 1,
                  sPadLeft + sBitmapW, sPadTop + sBitmapH, sPadRight, sPadBottom);
  }

  const paddedBitmap = await createImageBitmap(canvas);
  return { paddedBitmap, padLeft: sPadLeft, padTop: sPadTop, downscale };
}

/**
 * Aligns a photo based on detected eye coordinates
 * Uses affine transformation to rotate, scale, and translate the image
 * so that eyes match target positions
 *
 * @param file - The image file to align
 * @param eyeCoords - Detected eye coordinates
 * @param zoomLevel - Y position (0-1) where eyes should be placed (default 0.40 for backward compatibility)
 * @returns Promise resolving to aligned image file and transformation details
 */
export async function alignPhoto(
  file: File,
  eyeCoords: EyeCoordinates,
  zoomLevel: number = 0.40
): Promise<AlignmentResult> {
  try {
    // Matches compressImage + EyeDetector: EXIF rotation is applied before we touch
    // the pixels so eye coordinates stay valid regardless of camera orientation.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    // Use high-quality resampling — the affine transform can include up-scaling on
    // wide shots and the default nearest/bilinear produces visible softness.
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    canvas.width = TARGET_WIDTH;
    canvas.height = TARGET_HEIGHT;

    const targetPositions = getTargetEyePositions(zoomLevel);
    const { leftEye, rightEye } = eyeCoords;

    // With the canonical convention (leftEye = subject's right eye = image-left for
    // upright faces), atan2(dy, dx) alone produces the correct rotation for upright,
    // tilted, 90°-rotated, and upside-down faces. No needsFlip second rotation.
    const dx = rightEye.x - leftEye.x;
    const dy = rightEye.y - leftEye.y;
    const angle = Math.atan2(dy, dx);

    const currentEyeDistance = Math.sqrt(dx * dx + dy * dy);
    const targetEyeDistance = targetPositions.rightEye.x - targetPositions.leftEye.x;
    const scale = targetEyeDistance / currentEyeDistance;

    const sourceCenterX = (leftEye.x + rightEye.x) / 2;
    const sourceCenterY = (leftEye.y + rightEye.y) / 2;
    const targetCenterX = (targetPositions.leftEye.x + targetPositions.rightEye.x) / 2;
    const targetCenterY = (targetPositions.leftEye.y + targetPositions.rightEye.y) / 2;

    // Edge-clamp pad the source so canvas pixels falling outside the source
    // rectangle pick up smeared edge colour rather than white. White fill stays
    // as a final backstop for the pathological case.
    const pad = computeAlignmentPadding(
      bitmap.width, bitmap.height, sourceCenterX, sourceCenterY, angle, scale, zoomLevel
    );
    const { paddedBitmap, padLeft, padTop, downscale } = await padBitmapWithEdgeClamp(bitmap, pad);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(targetCenterX, targetCenterY);
    ctx.rotate(-angle);
    const effectiveScale = scale / downscale;
    ctx.scale(effectiveScale, effectiveScale);
    // Eye midpoint in the padded bitmap is shifted by (padLeft, padTop) and
    // scaled by `downscale`; compensate so the eyes still land at targetCenter.
    ctx.drawImage(
      paddedBitmap,
      -(sourceCenterX * downscale + padLeft),
      -(sourceCenterY * downscale + padTop)
    );
    ctx.restore();
    if (paddedBitmap !== bitmap) paddedBitmap.close();
    bitmap.close();

    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Failed to create aligned image'));
          return;
        }

        const baseName = file.name.replace(/\.[^/.]+$/, '');
        const alignedFile = new File(
          [blob],
          `${baseName}-aligned.jpg`,
          { type: 'image/jpeg' }
        );

        resolve({
          alignedImage: alignedFile,
          transform: {
            rotation: -angle * (180 / Math.PI),
            scale,
            translateX: targetCenterX - sourceCenterX * scale,
            translateY: targetCenterY - sourceCenterY * scale,
          },
        });
      }, 'image/jpeg', 0.93);
    });
  } catch (error) {
    throw error instanceof Error ? error : new Error('Failed to align image');
  }
}
