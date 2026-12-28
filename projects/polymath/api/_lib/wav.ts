/**
 * WAV helpers for the walk episode (walk-episode.ts). Gemini TTS returns
 * either a complete WAV (Gemini 3.8 TTS, unary) or headerless 16-bit PCM
 * (older preview models, mime "audio/L16;codec=pcm;rate=24000"). Both are
 * read back to raw PCM so the parallel chunks can be joined, then written
 * out as one WAV. Pure.
 */

import { Mp3Encoder } from '@breezystack/lamejs'

export const TTS_SAMPLE_RATE = 24_000

/** A 44-byte RIFF header for mono 16-bit PCM. */
export function wavHeader(dataBytes: number, sampleRate = TTS_SAMPLE_RATE, channels = 1, bitsPerSample = 16): Buffer {
  const h = Buffer.alloc(44)
  const blockAlign = (channels * bitsPerSample) / 8
  h.write('RIFF', 0, 'ascii')
  h.writeUInt32LE(36 + dataBytes, 4)
  h.write('WAVE', 8, 'ascii')
  h.write('fmt ', 12, 'ascii')
  h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20) // PCM
  h.writeUInt16LE(channels, 22)
  h.writeUInt32LE(sampleRate, 24)
  h.writeUInt32LE(sampleRate * blockAlign, 28)
  h.writeUInt16LE(blockAlign, 32)
  h.writeUInt16LE(bitsPerSample, 34)
  h.write('data', 36, 'ascii')
  h.writeUInt32LE(dataBytes, 40)
  return h
}

export function pcmToWav(pcm: Buffer, sampleRate = TTS_SAMPLE_RATE): Buffer {
  return Buffer.concat([wavHeader(pcm.length, sampleRate), pcm])
}

/** The sample rate named in a mime type like "audio/L16;codec=pcm;rate=24000". */
export function rateFromMime(mime: string | undefined): number | null {
  const m = /rate=(\d{4,6})/i.exec(mime ?? '')
  return m ? Number(m[1]) : null
}

/**
 * Raw PCM out of whatever the model sent. A RIFF file is walked chunk by
 * chunk to its `data` chunk (headers aren't always 44 bytes); anything else
 * is taken as headerless PCM at the rate the mime type names. Throws on a
 * WAV that isn't mono 16-bit PCM, since joining it would make noise.
 */
export function pcmFromAudio(bytes: Buffer, mime?: string): { pcm: Buffer; sampleRate: number } {
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE') {
    let sampleRate = TTS_SAMPLE_RATE
    let off = 12
    while (off + 8 <= bytes.length) {
      const id = bytes.toString('ascii', off, off + 4)
      const size = bytes.readUInt32LE(off + 4)
      const body = off + 8
      if (id === 'fmt ') {
        if (body + 16 > bytes.length) throw new Error('truncated WAV fmt chunk')
        const format = bytes.readUInt16LE(body)
        const channels = bytes.readUInt16LE(body + 2)
        sampleRate = bytes.readUInt32LE(body + 4)
        const bits = bytes.readUInt16LE(body + 14)
        if (format !== 1 || channels !== 1 || bits !== 16) throw new Error(`unexpected WAV format ${format}/${channels}ch/${bits}bit`)
      }
      if (id === 'data') {
        // Streaming writers put 0 or 0xFFFFFFFF here; take the rest of the file.
        const end = size === 0 || size === 0xffffffff ? bytes.length : Math.min(bytes.length, body + size)
        return { pcm: bytes.subarray(body, end), sampleRate }
      }
      off = body + size + (size % 2)
    }
    throw new Error('WAV had no data chunk')
  }
  return { pcm: bytes, sampleRate: rateFromMime(mime) ?? TTS_SAMPLE_RATE }
}

/** Seconds of audio in mono 16-bit PCM. */
export function pcmSeconds(pcm: Buffer, sampleRate = TTS_SAMPLE_RATE): number {
  return pcm.length / 2 / sampleRate
}

/**
 * Compress mono 16-bit little-endian PCM to MP3 (64 kbps default).
 * Turns a ~23 MB 8-minute 24 kHz WAV into ~3.8 MB MP3 with zero native binaries.
 */
export function pcmToMp3(pcm: Buffer, sampleRate = TTS_SAMPLE_RATE, kbps = 64): Buffer {
  const sampleCount = Math.floor(pcm.length / 2)
  let samples: Int16Array
  if (pcm.byteOffset % 2 === 0) {
    samples = new Int16Array(pcm.buffer, pcm.byteOffset, sampleCount)
  } else {
    samples = new Int16Array(sampleCount)
    for (let i = 0; i < sampleCount; i++) samples[i] = pcm.readInt16LE(i * 2)
  }

  const encoder = new Mp3Encoder(1, sampleRate, kbps)
  const chunks: Buffer[] = []
  const blockSize = 1152
  for (let i = 0; i < samples.length; i += blockSize) {
    const slice = samples.subarray(i, Math.min(i + blockSize, samples.length))
    const encoded = encoder.encodeBuffer(slice)
    if (encoded.length > 0) chunks.push(Buffer.from(encoded))
  }
  const flushed = encoder.flush()
  if (flushed.length > 0) chunks.push(Buffer.from(flushed))
  return Buffer.concat(chunks)
}

function clamp16(v: number): number {
  if (v > 32767) return 32767
  if (v < -32768) return -32768
  return Math.round(v)
}

/**
 * Trim excessive leading/trailing dead air from mono 16-bit PCM while keeping
 * natural speech edges intact. Pure.
 */
export function trimEdgeSilencePcm(
  pcm: Buffer,
  sampleRate = TTS_SAMPLE_RATE,
  threshold = 140,
  maxLeadMs = 60,
  maxTailMs = 160,
): Buffer {
  const count = Math.floor(pcm.length / 2)
  if (count === 0) return Buffer.alloc(0)
  let first = -1
  let last = -1
  for (let i = 0; i < count; i++) {
    if (Math.abs(pcm.readInt16LE(i * 2)) >= threshold) {
      first = i
      break
    }
  }
  if (first === -1) return Buffer.from(pcm)
  for (let i = count - 1; i >= first; i--) {
    if (Math.abs(pcm.readInt16LE(i * 2)) >= threshold) {
      last = i
      break
    }
  }
  const leadSamples = Math.round((maxLeadMs / 1000) * sampleRate)
  const tailSamples = Math.round((maxTailMs / 1000) * sampleRate)
  const start = Math.max(0, first - leadSamples)
  const end = Math.min(count, last + 1 + tailSamples)
  return Buffer.from(pcm.subarray(start * 2, end * 2))
}

/**
 * Apply a short raised-cosine fade-in and fade-out at both ends of mono 16-bit
 * PCM so chunk edges never click. Pure.
 */
export function applyCosineEdgeFadePcm(
  pcm: Buffer,
  fadeMs = 12,
  sampleRate = TTS_SAMPLE_RATE,
): Buffer {
  const count = Math.floor(pcm.length / 2)
  if (count === 0) return Buffer.alloc(0)
  const out = Buffer.from(pcm)
  const fadeSamples = Math.min(Math.floor(count / 2), Math.max(1, Math.round((fadeMs / 1000) * sampleRate)))
  for (let i = 0; i < fadeSamples; i++) {
    const g = 0.5 * (1 - Math.cos((Math.PI * i) / fadeSamples))
    const head = out.readInt16LE(i * 2)
    out.writeInt16LE(clamp16(head * g), i * 2)
    const tailIdx = count - 1 - i
    const tail = out.readInt16LE(tailIdx * 2)
    out.writeInt16LE(clamp16(tail * g), tailIdx * 2)
  }
  return out
}

/**
 * Synthesize a calm, subtle warm electric-piano chord motif (~ -23 dBFS) for
 * episode cold open (`intro`, 1.18s) or walk-off (`outro`, 1.45s). Zero external files. Pure.
 */
export function synthesizeStudioMotifPcm(
  kind: 'intro' | 'outro',
  sampleRate = TTS_SAMPLE_RATE,
): Buffer {
  const isIntro = kind === 'intro'
  const totalSec = isIntro ? 1.18 : 1.45
  const count = Math.round(totalSec * sampleRate)
  const out = Buffer.alloc(count * 2)
  const notes = isIntro
    ? [
        { freq: 174.61, start: 0.0, decay: 3.4, gain: 0.34 }, // F3
        { freq: 261.63, start: 0.0, decay: 3.4, gain: 0.30 }, // C4
        { freq: 392.0, start: 0.22, decay: 3.6, gain: 0.20 }, // G4
        { freq: 440.0, start: 0.22, decay: 3.6, gain: 0.16 }, // A4
      ]
    : [
        { freq: 174.61, start: 0.30, decay: 3.0, gain: 0.30 }, // F3
        { freq: 220.0, start: 0.30, decay: 3.0, gain: 0.26 }, // A3
        { freq: 261.63, start: 0.34, decay: 3.0, gain: 0.24 }, // C4
        { freq: 392.0, start: 0.38, decay: 3.2, gain: 0.18 }, // G4
      ]
  const peakAmp = isIntro ? 2400 : 1900
  const attackSec = 0.035
  const endPadStart = isIntro ? 1.0 : 1.45

  for (let i = 0; i < count; i++) {
    const t = i / sampleRate
    if (isIntro && t >= endPadStart) {
      out.writeInt16LE(0, i * 2)
      continue
    }
    let acc = 0
    for (const n of notes) {
      const dt = t - n.start
      if (dt < 0) continue
      const atk = dt < attackSec ? Math.sin((Math.PI * 0.5 * dt) / attackSec) : 1
      const env = atk * Math.exp(-dt * n.decay)
      const wave = Math.sin(2 * Math.PI * n.freq * dt) + 0.2 * Math.sin(4 * Math.PI * n.freq * dt)
      acc += wave * env * n.gain
    }
    // Gentle tail fade over the last 60ms so the chord exits silently
    const remaining = (isIntro ? endPadStart : totalSec) - t
    const tailFade = remaining < 0.06 ? Math.max(0, remaining / 0.06) : 1
    out.writeInt16LE(clamp16(acc * peakAmp * tailFade), i * 2)
  }
  return out
}

export interface MasterEpisodeOptions {
  sampleRate?: number
  withIntro?: boolean
  withOutro?: boolean
  seamPauseMs?: number
  /** Target per-chunk RMS level (0..1 full scale). Defaults to 0.125 (~ -18 dBFS). */
  targetRms?: number
}

/** Match a mono 16-bit PCM chunk to a target RMS with gentle soft limiting so adjacent TTS chunks don't jump in volume. */
function normalizeChunkLoudnessPcm(pcm: Buffer, targetRms = 0.125): Buffer {
  const count = Math.floor(pcm.length / 2)
  if (count === 0) return pcm
  let sumSq = 0
  let peak = 0
  for (let i = 0; i < count; i++) {
    const s = pcm.readInt16LE(i * 2) / 32768
    sumSq += s * s
    const a = Math.abs(s)
    if (a > peak) peak = a
  }
  const rms = Math.sqrt(sumSq / count)
  if (rms < 0.005 || peak === 0) return pcm
  // Clamp gain so quiet pauses don't get boosted into noise, and keep peaks below 0.94 FS.
  const gain = Math.min(2.0, Math.max(0.55, Math.min(targetRms / rms, 0.94 / peak)))
  if (Math.abs(gain - 1) < 0.04) return pcm
  const out = Buffer.allocUnsafe(count * 2)
  for (let i = 0; i < count; i++) {
    const scaled = pcm.readInt16LE(i * 2) * gain
    // Soft knee above 0.90 FS to prevent harsh clipping
    const limited = Math.abs(scaled) > 29490 ? Math.sign(scaled) * (29490 + Math.tanh((Math.abs(scaled) - 29490) / 3277) * 3277) : scaled
    out.writeInt16LE(clamp16(limited), i * 2)
  }
  return out
}

/**
 * Studio-master parallel mono 16-bit PCM speech chunks:
 * - trims dead air (40ms lead / 90ms tail), matches per-chunk RMS loudness, and applies 12ms cosine edge fades
 * - optionally prepends intro motif and appends outro motif
 * - joins speech chunks with a crisp 80ms breath pause directly into the output buffer
 * Pure.
 */
export function masterEpisodePcm(
  rawChunks: Buffer[],
  opts: MasterEpisodeOptions = {},
): { pcm: Buffer; chunkOffsetsSec: number[]; chunkDurationsSec: number[] } {
  const sampleRate = opts.sampleRate ?? TTS_SAMPLE_RATE
  const withIntro = opts.withIntro !== false
  const withOutro = opts.withOutro !== false
  const seamPauseMs = opts.seamPauseMs ?? 80
  const targetRms = opts.targetRms ?? 0.125

  const cleaned = rawChunks.map(c =>
    applyCosineEdgeFadePcm(
      normalizeChunkLoudnessPcm(trimEdgeSilencePcm(c, sampleRate, 140, 40, 90), targetRms),
      12,
      sampleRate,
    ),
  )
  const introBuf = withIntro ? synthesizeStudioMotifPcm('intro', sampleRate) : Buffer.alloc(0)
  const outroBuf = withOutro ? synthesizeStudioMotifPcm('outro', sampleRate) : Buffer.alloc(0)

  const seamGapSamples = Math.max(0, Math.round((seamPauseMs / 1000) * sampleRate))
  const introSamples = Math.floor(introBuf.length / 2)
  const outroSamples = Math.floor(outroBuf.length / 2)

  const chunkStartSamples: number[] = []
  const chunkLenSamples: number[] = []
  let cursor = introSamples
  for (let i = 0; i < cleaned.length; i++) {
    const len = Math.floor(cleaned[i].length / 2)
    if (i > 0) cursor += seamGapSamples
    chunkStartSamples.push(cursor)
    chunkLenSamples.push(len)
    cursor += len
  }
  const totalSamples = cursor + outroSamples
  const out = Buffer.alloc(totalSamples * 2)

  if (introSamples > 0) introBuf.copy(out, 0, 0, introSamples * 2)
  for (let c = 0; c < cleaned.length; c++) {
    const len = chunkLenSamples[c]
    if (len > 0) cleaned[c].copy(out, chunkStartSamples[c] * 2, 0, len * 2)
  }
  if (outroSamples > 0) outroBuf.copy(out, cursor * 2, 0, outroSamples * 2)

  return {
    pcm: out,
    chunkOffsetsSec: chunkStartSamples.map(s => Math.round((s / sampleRate) * 100) / 100),
    chunkDurationsSec: chunkLenSamples.map(s => Math.round((s / sampleRate) * 100) / 100),
  }
}
