/**
 * Growth Movie Studio & Then-vs-Now Card Exporter.
 * Pure Canvas + MediaRecorder implementation with zero external dependencies.
 */

export type GrowthVideoPreset = 'morph' | 'story' | 'savor';

export interface GrowthVideoPhoto {
  url: string;
  date: string;
  ageLabel?: string;
  note?: string;
  milestoneTitle?: string;
}

export interface ExportGrowthVideoOptions {
  photos: GrowthVideoPhoto[];
  preset: GrowthVideoPreset;
  showDate: boolean;
  showAge: boolean;
  showNotes: boolean;
  babyName?: string;
  onProgress?: (pct: number, stage: string) => void;
}

export interface ExportGrowthVideoResult {
  blob: Blob;
  mimeType: string;
  extension: 'mp4' | 'webm';
}

export interface ExportComparisonCardOptions {
  photo1Url: string;
  photo2Url: string;
  date1: string;
  date2: string;
  age1?: string;
  age2?: string;
  durationLabel?: string;
  babyName?: string;
}

const VIDEO_WIDTH = 720;
const VIDEO_HEIGHT = 900;
const VIDEO_FPS = 30;

const CARD_WIDTH = 1200;
const CARD_HEIGHT = 900;

const PRESET_TIMING_MS: Record<GrowthVideoPreset, { holdMs: number; fadeMs: number }> = {
  morph: { holdMs: 260, fadeMs: 240 },
  story: { holdMs: 900, fadeMs: 450 },
  savor: { holdMs: 1800, fadeMs: 650 },
};

const TITLE_CARD_MS = 1400;
const CLOSING_CARD_MS = 1600;
const CARD_FADE_MS = 400;

function formatDisplayDate(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    const [y, m, d] = parts;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  return dateStr;
}

function formatMonthYear(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    const [y, m, d] = parts;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString('en-US', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  return dateStr;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const imgAspect = img.naturalWidth / Math.max(img.naturalHeight, 1);
  const boxAspect = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (imgAspect > boxAspect) {
    sw = img.naturalHeight * boxAspect;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxAspect;
    sy = (img.naturalHeight - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const collapsed = text.trim().replace(/\s+/g, ' ');
  const words = collapsed.split(' ');
  if (words.length === 0 || !words[0]) return [];

  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  // Ellipsize last line if text was truncated
  const joined = lines.join(' ');
  if (joined.length < collapsed.length && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[lines.length - 1] = `${last}…`;
  }

  return lines;
}

function selectBestVideoMimeType(): { mimeType: string; extension: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video export is not supported in this browser (MediaRecorder unavailable).');
  }

  const candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];

  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }

  return { mimeType: 'video/webm', extension: 'webm' };
}

function drawCinemaBackground(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.42, w * 0.08, w * 0.5, h * 0.5, h * 0.72);
  grad.addColorStop(0, '#292524');
  grad.addColorStop(1, '#0c0a09');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

function drawOpeningCard(
  ctx: CanvasRenderingContext2D,
  babyName: string | undefined,
  firstDate: string,
  lastDate: string,
  count: number,
  alpha: number
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  drawCinemaBackground(ctx, VIDEO_WIDTH, VIDEO_HEIGHT);

  const centerX = VIDEO_WIDTH / 2;
  const centerY = VIDEO_HEIGHT / 2;

  // Subtle decorative golden line above title
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centerX - 36, centerY - 68);
  ctx.lineTo(centerX + 36, centerY - 68);
  ctx.stroke();

  // Main title
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fafaf9';
  ctx.font = '600 46px Georgia, "Times New Roman", serif';
  ctx.fillText(babyName?.trim() || 'Growing Up', centerX, centerY - 14);

  // Date range subtitle
  const startLabel = formatMonthYear(firstDate);
  const endLabel = formatMonthYear(lastDate);
  const rangeText = startLabel === endLabel ? startLabel : `${startLabel}  —  ${endLabel}`;
  ctx.fillStyle = 'rgba(231, 229, 228, 0.82)';
  ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(rangeText, centerX, centerY + 42);

  // Moment count
  ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
  ctx.font = '500 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(`${count} ${count === 1 ? 'moment' : 'moments'}`, centerX, centerY + 78);

  ctx.restore();
}

function drawClosingCard(
  ctx: CanvasRenderingContext2D,
  babyName: string | undefined,
  count: number,
  alpha: number
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  drawCinemaBackground(ctx, VIDEO_WIDTH, VIDEO_HEIGHT);

  const centerX = VIDEO_WIDTH / 2;
  const centerY = VIDEO_HEIGHT / 2;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Warm heart emblem
  ctx.fillStyle = '#f59e0b';
  ctx.font = '400 48px Georgia, serif';
  ctx.fillText('♥', centerX, centerY - 56);

  // Count headline
  ctx.fillStyle = '#fafaf9';
  ctx.font = '600 32px Georgia, "Times New Roman", serif';
  ctx.fillText(
    `${count} ${count === 1 ? 'day' : 'days'} captured`,
    centerX,
    centerY + 6
  );

  if (babyName?.trim()) {
    ctx.fillStyle = 'rgba(231, 229, 228, 0.78)';
    ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(babyName.trim(), centerX, centerY + 52);
  }

  ctx.fillStyle = 'rgba(168, 162, 158, 0.65)';
  ctx.font = '500 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('PUPILS', centerX, VIDEO_HEIGHT - 56);

  ctx.restore();
}

function drawPhotoOverlay(
  ctx: CanvasRenderingContext2D,
  photo: GrowthVideoPhoto,
  options: {
    showDate: boolean;
    showAge: boolean;
    showNotes: boolean;
    babyName?: string;
  },
  alpha: number
): void {
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha;

  const hasBottomContent =
    (options.showAge && Boolean(photo.ageLabel)) ||
    (options.showDate && Boolean(photo.date)) ||
    (options.showNotes && Boolean(photo.note?.trim()));

  // Soft bottom gradient vignette
  if (hasBottomContent) {
    const bottomGrad = ctx.createLinearGradient(0, VIDEO_HEIGHT * 0.66, 0, VIDEO_HEIGHT);
    bottomGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    bottomGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.36)');
    bottomGrad.addColorStop(1, 'rgba(0, 0, 0, 0.72)');
    ctx.fillStyle = bottomGrad;
    ctx.fillRect(0, VIDEO_HEIGHT * 0.66, VIDEO_WIDTH, VIDEO_HEIGHT * 0.34);
  }

  // Subtle top vignette when baby name or milestone badge is shown
  if (options.babyName?.trim() || photo.milestoneTitle?.trim()) {
    const topGrad = ctx.createLinearGradient(0, 0, 0, 120);
    topGrad.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
    topGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, VIDEO_WIDTH, 120);
  }

  // Top-left: baby name watermark
  if (options.babyName?.trim()) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '600 19px Georgia, "Times New Roman", serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillText(options.babyName.trim(), 32, 42);
  }

  // Top-right: subtle golden milestone badge
  if (photo.milestoneTitle?.trim()) {
    const label = `★  ${photo.milestoneTitle.trim()}`;
    ctx.font = '600 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const textW = ctx.measureText(label).width;
    const pillW = Math.min(textW + 28, VIDEO_WIDTH * 0.56);
    const pillH = 34;
    const pillX = VIDEO_WIDTH - 28 - pillW;
    const pillY = 25;

    drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 17);
    ctx.fillStyle = 'rgba(217, 119, 6, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(253, 230, 138, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fffbeb';
    ctx.fillText(label, pillX + pillW / 2, pillY + pillH / 2 + 0.5, pillW - 20);
  }

  // Bottom typography stack (measured from bottom up)
  let cursorY = VIDEO_HEIGHT - 32;
  const padX = 32;

  if (options.showNotes && photo.note?.trim()) {
    ctx.font = '400 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    const lines = wrapTextLines(ctx, photo.note.trim(), VIDEO_WIDTH - padX * 2, 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    for (let i = lines.length - 1; i >= 0; i--) {
      ctx.fillText(lines[i], padX, cursorY);
      cursorY -= 25;
    }
    cursorY -= 8;
  }

  // Age pill + formatted date row
  const showAgePill = options.showAge && Boolean(photo.ageLabel?.trim());
  const showDateText = options.showDate && Boolean(photo.date);

  if (showAgePill || showDateText) {
    let rowX = padX;
    const rowMidY = cursorY - 16;

    if (showAgePill && photo.ageLabel) {
      const ageText = photo.ageLabel.trim();
      ctx.font = '600 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const textW = ctx.measureText(ageText).width;
      const pillW = textW + 24;
      const pillH = 32;

      drawRoundedRectPath(ctx, rowX, rowMidY - pillH / 2, pillW, pillH, 16);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(ageText, rowX + 12, rowMidY + 0.5);
      rowX += pillW + 14;
    }

    if (showDateText) {
      ctx.font = '500 17px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fillText(formatDisplayDate(photo.date), rowX, rowMidY + 0.5);
    }
  }

  ctx.restore();
}

function easeInOut(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Renders a smooth cross-dissolve Growth Movie from eye-aligned photos and
 * returns the recorded video Blob (`mp4` when supported, else `webm`).
 */
export async function exportGrowthVideo(
  options: ExportGrowthVideoOptions
): Promise<ExportGrowthVideoResult> {
  const { photos, preset, showDate, showAge, showNotes, babyName, onProgress } = options;

  if (photos.length === 0) {
    throw new Error('At least one photo is required to export a movie.');
  }

  const { mimeType, extension } = selectBestVideoMimeType();

  // 1. Preload images (0% -> 20%)
  onProgress?.(2, 'Loading photos...');
  const loaded: Array<{ photo: GrowthVideoPhoto; img: HTMLImageElement }> = [];
  for (let i = 0; i < photos.length; i++) {
    try {
      const img = await loadImage(photos[i].url);
      loaded.push({ photo: photos[i], img });
    } catch {
      // Skip any photo that fails to load so the rest of the movie still exports
    }
    const loadPct = Math.round(2 + ((i + 1) / photos.length) * 18);
    onProgress?.(loadPct, `Loading photos (${i + 1}/${photos.length})...`);
  }

  if (loaded.length === 0) {
    throw new Error('Could not load any photos for video export.');
  }

  // 2. Prepare canvas & MediaRecorder
  const canvas = document.createElement('canvas');
  canvas.width = VIDEO_WIDTH;
  canvas.height = VIDEO_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas for video export.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const stream = canvas.captureStream(VIDEO_FPS);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 4_500_000,
  });

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onerror = () => reject(new Error('Video recording failed.'));
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  const { holdMs, fadeMs } = PRESET_TIMING_MS[preset];
  const photoStepMs = holdMs + fadeMs;
  const photosStartMs = TITLE_CARD_MS;
  const photosTotalMs = loaded.length === 1 ? holdMs : (loaded.length - 1) * photoStepMs + holdMs;
  const closingStartMs = photosStartMs + photosTotalMs;
  const totalDurationMs = closingStartMs + CLOSING_CARD_MS;

  const firstDate = loaded[0].photo.date;
  const lastDate = loaded[loaded.length - 1].photo.date;
  const overlayOpts = { showDate, showAge, showNotes, babyName };

  const renderAtTime = (elapsedMs: number) => {
    ctx.clearRect(0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

    // Phase 1: Opening title card (with cross-dissolve into first photo)
    if (elapsedMs < photosStartMs) {
      const fadeIn = Math.min(1, elapsedMs / 350);
      const fadeOutStart = photosStartMs - CARD_FADE_MS;
      if (elapsedMs >= fadeOutStart) {
        const t = easeInOut((elapsedMs - fadeOutStart) / CARD_FADE_MS);
        drawOpeningCard(ctx, babyName, firstDate, lastDate, loaded.length, 1);
        ctx.save();
        ctx.globalAlpha = t;
        drawCoverImage(ctx, loaded[0].img, 0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
        ctx.restore();
        drawPhotoOverlay(ctx, loaded[0].photo, overlayOpts, t);
      } else {
        drawCinemaBackground(ctx, VIDEO_WIDTH, VIDEO_HEIGHT);
        drawOpeningCard(ctx, babyName, firstDate, lastDate, loaded.length, fadeIn);
      }
      return;
    }

    // Phase 2: Photos with cross-dissolve
    if (elapsedMs < closingStartMs) {
      const tPhoto = elapsedMs - photosStartMs;
      const idx = Math.min(loaded.length - 1, Math.floor(tPhoto / photoStepMs));
      const localMs = tPhoto - idx * photoStepMs;

      const current = loaded[idx];
      drawCoverImage(ctx, current.img, 0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);

      if (idx < loaded.length - 1 && localMs >= holdMs) {
        const blend = easeInOut((localMs - holdMs) / fadeMs);
        const next = loaded[idx + 1];
        ctx.save();
        ctx.globalAlpha = blend;
        drawCoverImage(ctx, next.img, 0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
        ctx.restore();

        // Cross-fade overlays cleanly
        drawPhotoOverlay(ctx, current.photo, overlayOpts, 1 - blend);
        drawPhotoOverlay(ctx, next.photo, overlayOpts, blend);
      } else {
        drawPhotoOverlay(ctx, current.photo, overlayOpts, 1);
      }
      return;
    }

    // Phase 3: Closing card (fade in over last photo)
    const tClose = elapsedMs - closingStartMs;
    const last = loaded[loaded.length - 1];
    if (tClose < CARD_FADE_MS) {
      const t = easeInOut(tClose / CARD_FADE_MS);
      drawCoverImage(ctx, last.img, 0, 0, VIDEO_WIDTH, VIDEO_HEIGHT);
      drawPhotoOverlay(ctx, last.photo, overlayOpts, 1 - t);
      drawClosingCard(ctx, babyName, loaded.length, t);
    } else {
      drawClosingCard(ctx, babyName, loaded.length, 1);
    }
  };

  let blob: Blob;
  try {
    // Paint initial frame before starting recorder so frame 0 is never blank
    renderAtTime(0);
    recorder.start(200);
    onProgress?.(20, 'Rendering movie...');

    // 3. Drive frame loop in real time
    await new Promise<void>((resolve) => {
      const startTime = performance.now();
      let lastReportedPct = 20;

      const tick = (now: number) => {
        const elapsed = now - startTime;
        renderAtTime(Math.min(elapsed, totalDurationMs));

        const pct = Math.min(95, Math.round(20 + (elapsed / totalDurationMs) * 75));
        if (pct > lastReportedPct) {
          lastReportedPct = pct;
          onProgress?.(pct, 'Rendering movie...');
        }

        if (elapsed < totalDurationMs) {
          requestAnimationFrame(tick);
        } else {
          resolve();
        }
      };

      requestAnimationFrame(tick);
    });

    onProgress?.(97, 'Finalizing video...');
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    blob = await stopPromise;
  } finally {
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Ignore if already stopped or errored
      }
    }
    stream.getTracks().forEach((t) => t.stop());
  }

  onProgress?.(100, 'Ready');

  return { blob, mimeType, extension };
}

/**
 * Composites a 1200x900 side-by-side "Then vs Now" keepsake PNG card.
 */
export async function exportComparisonCard(
  options: ExportComparisonCardOptions
): Promise<Blob> {
  const { photo1Url, photo2Url, date1, date2, age1, age2, durationLabel, babyName } = options;

  const [img1, img2] = await Promise.all([loadImage(photo1Url), loadImage(photo2Url)]);

  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas for comparison card.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Warm linen background gradient
  const bg = ctx.createLinearGradient(0, 0, 0, CARD_HEIGHT);
  bg.addColorStop(0, '#fcfaf6');
  bg.addColorStop(1, '#f3ece0');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Subtle decorative inner frame
  drawRoundedRectPath(ctx, 24, 24, CARD_WIDTH - 48, CARD_HEIGHT - 48, 24);
  ctx.strokeStyle = 'rgba(180, 165, 145, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Header
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (babyName?.trim()) {
    ctx.fillStyle = '#a89076';
    ctx.font = '600 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('THEN  &  NOW', CARD_WIDTH / 2, 58);

    ctx.fillStyle = '#292524';
    ctx.font = '600 36px Georgia, "Times New Roman", serif';
    ctx.fillText(babyName.trim(), CARD_WIDTH / 2, 94);
  } else {
    ctx.fillStyle = '#292524';
    ctx.font = '600 36px Georgia, "Times New Roman", serif';
    ctx.fillText('Then & Now', CARD_WIDTH / 2, 78);
  }

  // Two side-by-side 4:5 photo frames
  const frameW = 472;
  const frameH = 590;
  const gap = 56;
  const startX = (CARD_WIDTH - (frameW * 2 + gap)) / 2;
  const frameY = 132;
  const frameRadius = 20;

  const slots = [
    { img: img1, x: startX, date: date1, age: age1 },
    { img: img2, x: startX + frameW + gap, date: date2, age: age2 },
  ];

  for (const slot of slots) {
    // Soft elevation shadow + white photo mat
    ctx.save();
    ctx.shadowColor = 'rgba(41, 37, 36, 0.14)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    drawRoundedRectPath(ctx, slot.x - 6, frameY - 6, frameW + 12, frameH + 12, frameRadius + 4);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    // Clipped photo
    ctx.save();
    drawRoundedRectPath(ctx, slot.x, frameY, frameW, frameH, frameRadius);
    ctx.clip();
    drawCoverImage(ctx, slot.img, slot.x, frameY, frameW, frameH);
    ctx.restore();

    // Caption row below each photo (age pill + date)
    const centerX = slot.x + frameW / 2;
    const captionY = frameY + frameH + 40;

    if (slot.age?.trim()) {
      const ageText = slot.age.trim();
      ctx.font = '600 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const ageW = ctx.measureText(ageText).width;
      const pillW = ageW + 26;
      const pillH = 32;

      const dateText = formatDisplayDate(slot.date);
      ctx.font = '500 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const dateW = ctx.measureText(dateText).width;

      const totalRowW = pillW + 14 + dateW;
      const rowStartX = centerX - totalRowW / 2;

      drawRoundedRectPath(ctx, rowStartX, captionY - pillH / 2, pillW, pillH, 16);
      ctx.fillStyle = '#292524';
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#fafaf9';
      ctx.fillText(ageText, rowStartX + pillW / 2, captionY + 0.5);

      ctx.textAlign = 'left';
      ctx.font = '500 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#57534e';
      ctx.fillText(dateText, rowStartX + pillW + 14, captionY + 0.5);
    } else {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '500 17px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = '#57534e';
      ctx.fillText(formatDisplayDate(slot.date), centerX, captionY);
    }
  }

  // Footer badge ("X months apart")
  const footerY = CARD_HEIGHT - 64;
  if (durationLabel?.trim()) {
    const label = durationLabel.trim();
    ctx.font = '600 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const textW = ctx.measureText(label).width;
    const badgeW = textW + 36;
    const badgeH = 36;
    const badgeX = CARD_WIDTH / 2 - badgeW / 2;

    drawRoundedRectPath(ctx, badgeX, footerY - badgeH / 2, badgeW, badgeH, 18);
    ctx.fillStyle = '#fef3c7';
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#92400e';
    ctx.fillText(label, CARD_WIDTH / 2, footerY + 0.5);
  }

  // Subtle watermark in bottom-right corner
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillStyle = 'rgba(120, 113, 108, 0.55)';
  ctx.fillText('PUPILS', CARD_WIDTH - 48, footerY + 2);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to render comparison card PNG.'));
          return;
        }
        resolve(blob);
      },
      'image/png'
    );
  });
}

/**
 * Shares a generated Blob via the native Web Share API when file sharing is
 * supported, falling back to an anchor `<a download>` trigger otherwise.
 */
export async function shareOrDownloadBlob(
  blob: Blob,
  filename: string,
  title?: string
): Promise<'shared' | 'downloaded'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const file = new File([blob], filename, {
      type: blob.type || 'application/octet-stream',
    });

    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: title ?? filename,
        });
        return 'shared';
      } catch (err) {
        // Respect user cancellation instead of forcing a fallback download
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        // Other share failures fall through to download
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return 'downloaded';
}
