import { describe, it, expect } from 'vitest'
import { wavHeader, pcmToWav, pcmToMp3, pcmFromAudio, rateFromMime, pcmSeconds } from './wav'

describe('wav', () => {
  it('writes a valid 44-byte header', () => {
    const h = wavHeader(48_000)
    expect(h.length).toBe(44)
    expect(h.toString('ascii', 0, 4)).toBe('RIFF')
    expect(h.readUInt32LE(4)).toBe(36 + 48_000)
    expect(h.toString('ascii', 8, 12)).toBe('WAVE')
    expect(h.readUInt16LE(20)).toBe(1)
    expect(h.readUInt16LE(22)).toBe(1)
    expect(h.readUInt32LE(24)).toBe(24_000)
    expect(h.readUInt32LE(28)).toBe(48_000)
    expect(h.readUInt16LE(34)).toBe(16)
    expect(h.readUInt32LE(40)).toBe(48_000)
  })

  it('round-trips PCM through a WAV', () => {
    const pcm = Buffer.from([1, 2, 3, 4, 5, 6])
    const back = pcmFromAudio(pcmToWav(pcm, 16_000))
    expect(back.sampleRate).toBe(16_000)
    expect([...back.pcm]).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('finds the data chunk past extra (odd-sized, padded) chunks', () => {
    const wav = pcmToWav(Buffer.from([9, 9, 8, 8]))
    const list = Buffer.concat([Buffer.from('LIST', 'ascii'), Buffer.from([3, 0, 0, 0]), Buffer.from([0, 0, 0, 0])])
    const withList = Buffer.concat([wav.subarray(0, 36), list, wav.subarray(36)])
    withList.writeUInt32LE(withList.length - 8, 4)
    expect([...pcmFromAudio(withList).pcm]).toEqual([9, 9, 8, 8])
  })

  it('reads headerless PCM at the rate in the mime type', () => {
    expect(pcmFromAudio(Buffer.from([0, 0]), 'audio/L16;codec=pcm;rate=16000').sampleRate).toBe(16_000)
    expect(pcmFromAudio(Buffer.from([0, 0])).sampleRate).toBe(24_000)
    expect(rateFromMime('audio/wav')).toBeNull()
  })

  it('refuses a stereo WAV', () => {
    const h = wavHeader(4)
    h.writeUInt16LE(2, 22)
    expect(() => pcmFromAudio(Buffer.concat([h, Buffer.alloc(4)]))).toThrow(/unexpected WAV/)
  })

  it('counts seconds', () => {
    expect(pcmSeconds(Buffer.alloc(48_000))).toBe(1)
  })

  it('encodes mono 16-bit PCM to a much smaller MP3', () => {
    // 2 seconds of 24kHz mono 16-bit sine wave (96,000 bytes PCM)
    const sampleRate = 24_000
    const samples = sampleRate * 2
    const pcm = Buffer.alloc(samples * 2)
    for (let i = 0; i < samples; i++) {
      const val = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 16000)
      pcm.writeInt16LE(val, i * 2)
    }
    const mp3 = pcmToMp3(pcm, sampleRate, 64)
    expect(mp3.length).toBeGreaterThan(1_000)
    expect(mp3.length).toBeLessThan(pcm.length / 4)
    // MPEG audio frame sync (0xFF followed by 0xE0..0xFF)
    expect(mp3[0]).toBe(0xff)
    expect(mp3[1] & 0xe0).toBe(0xe0)
  })
})
