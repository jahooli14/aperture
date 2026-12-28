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
  const samples = new Int16Array(sampleCount)
  for (let i = 0; i < sampleCount; i++) {
    samples[i] = pcm.readInt16LE(i * 2)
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
  crossfadeMs?: number
  roomToneAmp?: number
}

/**
 * Studio-master parallel mono 16-bit PCM speech chunks:
 * - trims dead air & applies 12ms cosine edge fades per chunk
 * - optionally prepends intro motif and appends outro motif
 * - joins speech chunks with a natural breath pause and cosine crossfade
 * - mixes a deterministic low-passed warm room-tone bed (fixed PRNG seed so
 *   preview Chunk 0 and final master are time-identical over 0..preview_seconds).
 * Pure.
 */
export function masterEpisodePcm(
  rawChunks: Buffer[],
  opts: MasterEpisodeOptions = {},
): { pcm: Buffer; chunkOffsetsSec: number[]; chunkDurationsSec: number[] } {
  const sampleRate = opts.sampleRate ?? TTS_SAMPLE_RATE
  const withIntro = opts.withIntro !== false
  const withOutro = opts.withOutro === true
  const seamPauseMs = opts.seamPauseMs ?? 120
  const crossfadeMs = opts.crossfadeMs ?? 20
  const roomToneAmp = opts.roomToneAmp ?? 55

  const cleaned = rawChunks.map(c => applyCosineEdgeFadePcm(trimEdgeSilencePcm(c, sampleRate), 12, sampleRate))
  const introBuf = withIntro ? synthesizeStudioMotifPcm('intro', sampleRate) : Buffer.alloc(0)
  const outroBuf = withOutro ? synthesizeStudioMotifPcm('outro', sampleRate) : Buffer.alloc(0)

  const seamGapSamples = Math.max(0, Math.round((seamPauseMs / 1000) * sampleRate))
  const xfadeSamples = Math.max(0, Math.round((crossfadeMs / 1000) * sampleRate))
  const introSamples = Math.floor(introBuf.length / 2)
  const outroSamples = Math.floor(outroBuf.length / 2)

  // Compute exact sample layout
  const chunkStartSamples: number[] = []
  const chunkLenSamples: number[] = []
  let cursor = introSamples
  for (let i = 0; i < cleaned.length; i++) {
    const len = Math.floor(cleaned[i].length / 2)
    if (i > 0) {
      cursor += seamGapSamples
    }
    chunkStartSamples.push(cursor)
    chunkLenSamples.push(len)
    cursor += len
  }
  const totalSamples = cursor + outroSamples
  const mix = new Int32Array(totalSamples)

  // Copy intro
  for (let i = 0; i < introSamples; i++) {
    mix[i] += introBuf.readInt16LE(i * 2)
  }

  // Copy chunks with gentle overlap crossfade at seam edges when gap === 0, or smooth breath gap
  for (let c = 0; c < cleaned.length; c++) {
    const buf = cleaned[c]
    const start = chunkStartSamples[c]
    const len = chunkLenSamples[c]
    const effXfade = seamGapSamples === 0 && c > 0 ? Math.min(xfadeSamples, len, chunkLenSamples[c - 1]) : 0
    const writeStart = start - effXfade
    for (let i = 0; i < len; i++) {
      let s = buf.readInt16LE(i * 2)
      if (effXfade > 0 && i < effXfade) {
        const g = 0.5 * (1 - Math.cos((Math.PI * i) / effXfade))
        s = Math.round(s * g)
      }
      const pos = writeStart + i
      if (pos >= 0 && pos < totalSamples) mix[pos] += s
    }
  }

  // Copy outro
  const outroStart = cursor
  for (let i = 0; i < outroSamples; i++) {
    mix[outroStart + i] += outroBuf.readInt16LE(i * 2)
  }

  // Deterministic low-passed warm room-tone bed (fixed LCG seed => identical prefix for streaming handoff)
  const out = Buffer.alloc(totalSamples * 2)
  let seed = 0x9e3779b9
  let lp = 0
  const nextUnit = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 0xffffffff - 0.5
  }
  for (let i = 0; i < totalSamples; i++) {
    let tone = 0
    if (roomToneAmp > 0) {
      const tpdf = nextUnit() + nextUnit() // triangular [-1, 1]
      lp = 0.92 * lp + 0.08 * tpdf
      tone = lp * roomToneAmp
    }
    out.writeInt16LE(clamp16(mix[i] + tone), i * 2)
  }

  return {
    pcm: out,
    chunkOffsetsSec: chunkStartSamples.map(s => Math.round((s / sampleRate) * 100) / 100),
    chunkDurationsSec: chunkLenSamples.map(s => Math.round((s / sampleRate) * 100) / 100),
  }
}
