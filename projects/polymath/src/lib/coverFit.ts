/**
 * Whether a picture can fill a frame without losing much of it. A square
 * cover in a 16:9 frame loses 44% of its height: shown whole instead.
 */
export const MAX_CROP = 0.15

export function fitsFrame(width: number, height: number, frame: number): boolean {
  if (!width || !height || !frame) return true
  const ratio = width / height
  const kept = Math.min(ratio, frame) / Math.max(ratio, frame)
  return 1 - kept <= MAX_CROP
}
