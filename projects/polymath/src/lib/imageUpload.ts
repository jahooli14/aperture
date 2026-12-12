/**
 * uploadImageFile — shared signed-URL upload used by every photo-attach
 * surface (thought capture, rich text editor, offline sync). One place to
 * fix reliability (timeouts, error copy, client-side resize) instead of three.
 */

import { fetchWithTimeout } from './network'
import { exifOrientation, MAX_IMAGE_EDGE, scaledSize } from './projectOutputsOps'

// Base timeout for small uploads; larger files scale up to MAX_UPLOAD_TIMEOUT_MS
// so a slow mobile connection doesn't time out mid-PUT while a dead one still fails fast.
const UPLOAD_TIMEOUT_MS = 20_000
const MAX_UPLOAD_TIMEOUT_MS = 180_000
const MAX_IMAGE_BYTES = 50 * 1024 * 1024 // 50MB Supabase free-tier ceiling

function validateImageFile(file: File): void {
  if (!file || file.size === 0) {
    throw new Error('Image file is empty.')
  }
  const hasImageMime = file.type.startsWith('image/')
  const hasImageExt = /\.(jpe?g|png|gif|webp|heic|heif|avif|bmp)$/i.test(file.name)
  if (!hasImageMime && !hasImageExt) {
    throw new Error('Only image files can be uploaded.')
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Image is over 50MB. Please choose a smaller photo.')
  }
}

/** Resize and re-encode photos to upright <=2000px JPEG before upload. GIFs and undecodable files pass through. */
async function prepareImageForUpload(file: File): Promise<File> {
  if (file.type === 'image/gif' || typeof createImageBitmap !== 'function') return file
  try {
    let orientation = 1
    if (file.type === 'image/jpeg') {
      try {
        orientation = exifOrientation(await file.slice(0, 256 * 1024).arrayBuffer())
      } catch { /* default 1 */ }
    }
    let bitmap: ImageBitmap
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      bitmap = await createImageBitmap(file)
    }
    const { width, height } = scaledSize(bitmap.width, bitmap.height, MAX_IMAGE_EDGE)
    if (orientation === 1 && width === bitmap.width && file.size < 1.5 * 1024 * 1024 && file.type === 'image/jpeg') {
      bitmap.close()
      return file
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!blob) return file
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image'
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' })
  } catch {
    return file
  }
}

function timeoutForFileSize(bytes: number, explicitTimeoutMs?: number): number {
  const mb = bytes / (1024 * 1024)
  const scaled = Math.min(MAX_UPLOAD_TIMEOUT_MS, UPLOAD_TIMEOUT_MS + Math.ceil(mb * 15_000))
  // Guard against Array.prototype.map passing the array index (0, 1, 2...) as the 2nd arg.
  if (typeof explicitTimeoutMs === 'number' && explicitTimeoutMs >= 1000) {
    return Math.max(scaled, explicitTimeoutMs)
  }
  return scaled
}

export async function uploadImageFile(file: File, timeoutMs?: number): Promise<string> {
  validateImageFile(file)
  const uploadFile = await prepareImageForUpload(file)
  const effectiveTimeoutMs = timeoutForFileSize(uploadFile.size, timeoutMs)

  const fileExt = uploadFile.name.split('.').pop() || 'jpg'
  const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`
  const fileType = uploadFile.type || 'image/jpeg'

  const authResponse = await fetchWithTimeout(
    '/api/utilities?resource=upload-image',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName, fileType }),
    },
    UPLOAD_TIMEOUT_MS
  )

  if (!authResponse.ok) {
    const errorData = await authResponse.json().catch(() => ({}))
    throw new Error(errorData.details || errorData.error || `Server error (${authResponse.status})`)
  }

  const { signedUrl, publicUrl } = await authResponse.json()
  if (!signedUrl || !publicUrl) throw new Error('Invalid response from upload server')

  const uploadResponse = await fetchWithTimeout(
    signedUrl,
    {
      method: 'PUT',
      // A new file name every time, so a browser may keep it for good.
      headers: { 'Content-Type': fileType, 'x-upsert': 'true', 'cache-control': 'max-age=31536000' },
      body: uploadFile,
    },
    effectiveTimeoutMs
  )

  if (!uploadResponse.ok) throw new Error(`Upload failed (${uploadResponse.status})`)
  return publicUrl
}
