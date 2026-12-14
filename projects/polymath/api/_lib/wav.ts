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
