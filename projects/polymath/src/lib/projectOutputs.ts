/**
 * What you made: client side of `utilities?resource=outputs`
 * (api/_lib/project-outputs.ts). Photos and audio go straight to the
 * private `made` bucket through a one-time signed upload URL; links are
 * sent as they are and the server reads their title and artwork.
 */

import { api } from './apiClient'
import { stableSignedUrlsIn } from './signedUrlCache'
import { fetchWithTimeout } from './network'
import { exifDate, exifOrientation, fileDate, kindOfFile, rejectReason, scaledSize, type ProjectOutput } from './projectOutputsOps'

// Every upload gets a new path, so a browser may keep the file for good.
const IMMUTABLE = 'max-age=31536000'

export type { OutputKind, ProjectOutput, LinkMeta } from './projectOutputsOps'

export interface PieceFields { title?: string; note?: string; made_on?: string }

async function decodeUpright(source: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(source, { imageOrientation: 'from-image' })
  } catch {
    return await createImageBitmap(source)
  }
}

/** Re-encode a phone photo as an upright <=2000px JPEG. GIFs and anything that won't decode go up as they are. */
async function shrinkImage(file: File): Promise<File> {
  if (file.type === 'image/gif' || typeof createImageBitmap !== 'function') return file
  try {
    let orientation = 1
    if (file.type === 'image/jpeg') {
      try {
        orientation = exifOrientation(await file.slice(0, 256 * 1024).arrayBuffer())
      } catch { /* default 1 */ }
    }
    const bitmap = await decodeUpright(file)
    const { width, height } = scaledSize(bitmap.width, bitmap.height)
    if (orientation === 1 && width === bitmap.width && file.size < 1.5 * 1024 * 1024 && file.type === 'image/jpeg') {
      bitmap.close()
      return file
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.85))
    if (!blob) return file
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return file
  }
}

/** The day a file was made: EXIF for a photo, else the file's own date, else null. */
export async function dateOfFile(file: File): Promise<string | null> {
  if (file.type === 'image/jpeg') {
    try {
      const d = exifDate(await file.slice(0, 256 * 1024).arrayBuffer())
      if (d) return d
    } catch { /* fall through */ }
  }
  return fileDate(file.lastModified)
}

const OUTPUTS_CACHE_KEY = 'made-outputs:v1'
const outputsMemCache = new Map<string, { items: ProjectOutput[]; available: boolean }>()

export function readCachedOutputs(projectId?: string): { items: ProjectOutput[]; available: boolean } | null {
  const key = projectId ?? '__all__'
  const hit = outputsMemCache.get(key)
  if (hit) return hit
  try {
    const raw = localStorage.getItem(`${OUTPUTS_CACHE_KEY}:${key}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { items?: ProjectOutput[]; available?: boolean }
    if (!Array.isArray(parsed?.items)) return null
    const entry = { items: stableSignedUrlsIn(parsed.items), available: parsed.available !== false }
    outputsMemCache.set(key, entry)
    return entry
  } catch {
    return null
  }
}

function writeCachedOutputs(projectId: string | undefined, entry: { items: ProjectOutput[]; available: boolean }) {
  const key = projectId ?? '__all__'
  outputsMemCache.set(key, entry)
  try {
    localStorage.setItem(`${OUTPUTS_CACHE_KEY}:${key}`, JSON.stringify(entry))
  } catch { /* quota or private window */ }
}

export async function listOutputs(projectId?: string): Promise<{ items: ProjectOutput[]; available: boolean }> {
  const data = stableSignedUrlsIn(await api.get(`utilities?resource=outputs${projectId ? `&project_id=${projectId}` : ''}`))
  const result = { items: data?.items ?? [], available: data?.available !== false }
  writeCachedOutputs(projectId, result)
  return result
}

export async function addFile(projectId: string, file: File, fields: PieceFields = {}): Promise<ProjectOutput> {
  const reason = rejectReason(file)
  if (reason) throw new Error(reason)
  const kind = kindOfFile(file)!
  const upload = kind === 'image' ? await shrinkImage(file) : file
  const { path, signedUrl } = await api.post('utilities?resource=outputs', { action: 'upload-url', fileType: upload.type }) as { path: string; signedUrl: string }
  const put = await fetchWithTimeout(signedUrl, {
    method: 'PUT',
    headers: { 'Content-Type': upload.type, 'x-upsert': 'false', 'cache-control': IMMUTABLE },
    body: upload,
  }, kind === 'audio' ? 180_000 : 60_000)
  if (!put.ok) throw new Error("Couldn't upload that. Try again.")
  const data = await api.post('utilities?resource=outputs', { project_id: projectId, kind, path, ...fields })
  return data.item as ProjectOutput
}

export async function addLink(projectId: string, link: string, fields: PieceFields = {}): Promise<ProjectOutput> {
  const data = await api.post('utilities?resource=outputs', { project_id: projectId, kind: 'link', link: link.trim(), ...fields }, { timeout: 20_000 })
  return data.item as ProjectOutput
}

export async function editOutput(id: string, fields: PieceFields): Promise<ProjectOutput> {
  const data = await api.patch(`utilities?resource=outputs&id=${id}`, fields)
  return data.item as ProjectOutput
}

export async function rotateOutputImage(
  id: string,
  imageUrl: string,
  degrees: 90 | 180 | 270,
): Promise<ProjectOutput> {
  const resp = await fetchWithTimeout(imageUrl, {}, 30_000)
  if (!resp.ok) throw new Error("Couldn't load image to rotate.")
  const sourceBlob = await resp.blob()
  const bitmap = await decodeUpright(sourceBlob)
  const swap = degrees === 90 || degrees === 270
  const canvas = document.createElement('canvas')
  canvas.width = swap ? bitmap.height : bitmap.width
  canvas.height = swap ? bitmap.width : bitmap.height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error("Couldn't rotate image.")
  }
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((degrees * Math.PI) / 180)
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2)
  bitmap.close()
  const rotatedBlob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.9))
  if (!rotatedBlob) throw new Error("Couldn't encode rotated image.")

  const { path, signedUrl } = await api.post('utilities?resource=outputs', {
    action: 'upload-url',
    fileType: 'image/jpeg',
  }) as { path: string; signedUrl: string }
  const put = await fetchWithTimeout(signedUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'false', 'cache-control': IMMUTABLE },
    body: rotatedBlob,
  }, 60_000)
  if (!put.ok) throw new Error("Couldn't upload rotated image.")
  const data = await api.patch(`utilities?resource=outputs&id=${id}`, { path })
  return data.item as ProjectOutput
}

/** A different photo for the same piece: its title, words and day stay. The old file is removed by the server. */
export async function replaceOutputImage(id: string, file: File): Promise<ProjectOutput> {
  const reason = rejectReason(file)
  if (reason) throw new Error(reason)
  if (kindOfFile(file) !== 'image') throw new Error('That needs to be a photo.')
  const upload = await shrinkImage(file)
  const { path, signedUrl } = await api.post('utilities?resource=outputs', { action: 'upload-url', fileType: upload.type }) as { path: string; signedUrl: string }
  const put = await fetchWithTimeout(signedUrl, {
    method: 'PUT',
    headers: { 'Content-Type': upload.type, 'x-upsert': 'false', 'cache-control': IMMUTABLE },
    body: upload,
  }, 60_000)
  if (!put.ok) throw new Error("Couldn't upload that. Try again.")
  const data = await api.patch(`utilities?resource=outputs&id=${id}`, { path })
  return data.item as ProjectOutput
}

export async function removeOutput(id: string): Promise<void> {
  await api.delete(`utilities?resource=outputs&id=${id}`)
}
