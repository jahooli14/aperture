/**
 * Keeps the audio of a voice note. The recorder (useMediaRecorderVoice)
 * holds the last recording here the moment its transcript comes back; the
 * code that saves the note then calls attachHeldAudio with the new note's
 * id, which uploads the recording to the private `voice` bucket and stamps
 * memories.audio_path (api/_lib/voice-audio.ts).
 *
 * Never in the way of the note: everything here runs after the note is
 * saved, swallows its own failures, and a failed upload just means that
 * note has no audio. A held recording is only attached to a note whose text
 * contains its transcript, and only for HOLD_MS, so it can't land on an
 * unrelated note typed later.
 */

const HOLD_MS = 10 * 60_000
export const NOTE_AUDIO_EVENT = 'note-audio-attached'

interface Held { text: string; blob: Blob; at: number }
let held: Held | null = null

export function holdRecording(text: string, blob: Blob): void {
  if (!text.trim() || !blob.size) return
  held = { text: text.trim(), blob, at: Date.now() }
}

/** The held recording, if it's recent and matches this note's words. Pure apart from the module slot. */
export function takeHeld(noteText: string | null | undefined, now = Date.now()): Blob | null {
  if (!held || now - held.at > HOLD_MS) { held = null; return null }
  const words = (noteText ?? '').trim()
  if (!words || !words.includes(held.text.slice(0, 200))) return null
  const blob = held.blob
  held = null
  return blob
}

async function postJson<T>(url: string, body: unknown): Promise<T | null> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return r.ok ? ((await r.json()) as T) : null
}

/** Uploads a recording and attaches it to a saved note. True if it stuck. */
export async function uploadNoteAudio(memoryId: string, blob: Blob): Promise<boolean> {
  try {
    if (!memoryId || memoryId.startsWith('temp_') || !blob.size) return false
    const type = blob.type || 'audio/webm'
    const slot = await postJson<{ available?: boolean; path?: string; signedUrl?: string }>('/api/memories?action=audio-upload-url', { fileType: type })
    if (!slot?.available || !slot.path || !slot.signedUrl) return false
    const put = await fetch(slot.signedUrl, { method: 'PUT', headers: { 'Content-Type': type.split(';')[0], 'x-upsert': 'false' }, body: blob })
    if (!put.ok) return false
    const done = await postJson<{ available?: boolean }>('/api/memories?action=audio-attach', { memory_id: memoryId, path: slot.path })
    if (!done?.available) return false
    // The note is already on screen; tell the store so its play button shows.
    window.dispatchEvent(new CustomEvent(NOTE_AUDIO_EVENT, { detail: { id: memoryId, path: slot.path } }))
    return true
  } catch (e) {
    console.warn('[voiceAudio] audio not kept:', e)
    return false
  }
}

/** Fire-and-forget: attach the held recording to the note just saved. */
export function attachHeldAudio(memoryId: string | null | undefined, noteText: string | null | undefined): void {
  if (!memoryId) return
  const blob = takeHeld(noteText)
  if (blob) void uploadNoteAudio(memoryId, blob)
}

/** A short-lived signed URL to play a note's audio, or null. */
export async function noteAudioUrl(memoryId: string): Promise<string | null> {
  try {
    const r = await fetch(`/api/memories?action=audio-url&id=${encodeURIComponent(memoryId)}`)
    if (!r.ok) return null
    return ((await r.json()) as { url?: string | null }).url ?? null
  } catch {
    return null
  }
}

/** For tests. */
export function _resetHeld(): void { held = null }
