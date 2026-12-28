import { describe, expect, it } from 'vitest'
import {
  applyCosineEdgeFadePcm,
  masterEpisodePcm,
  pcmSeconds,
  synthesizeStudioMotifPcm,
  trimEdgeSilencePcm,
  TTS_SAMPLE_RATE,
} from './wav.js'

function makeTonePcm(seconds: number, amp = 6000, freq = 220, sampleRate = TTS_SAMPLE_RATE): Buffer {
  const count = Math.round(seconds * sampleRate)
  const buf = Buffer.alloc(count * 2)
  for (let i = 0; i < count; i++) {
    const v = Math.round(Math.sin((2 * Math.PI * freq * i) / sampleRate) * amp)
    buf.writeInt16LE(v, i * 2)
  }
  return buf
}

describe('wav.ts studio PCM mastering', () => {
  it('synthesizes calm intro and outro motifs with expected durations', () => {
    const intro = synthesizeStudioMotifPcm('intro')
    const outro = synthesizeStudioMotifPcm('outro')
    expect(pcmSeconds(intro)).toBeCloseTo(1.18, 2)
    expect(pcmSeconds(outro)).toBeCloseTo(1.45, 2)
    // Peak should stay subtle (< 3500 out of 32767)
    let peak = 0
    for (let i = 0; i < intro.length; i += 2) peak = Math.max(peak, Math.abs(intro.readInt16LE(i)))
    expect(peak).toBeGreaterThan(200)
    expect(peak).toBeLessThan(3500)
  })

  it('trims excessive edge silence and applies smooth cosine fades', () => {
    const leadSilence = Buffer.alloc(Math.round(0.5 * TTS_SAMPLE_RATE) * 2)
    const speech = makeTonePcm(0.4)
    const tailSilence = Buffer.alloc(Math.round(0.6 * TTS_SAMPLE_RATE) * 2)
    const trimmed = trimEdgeSilencePcm(Buffer.concat([leadSilence, speech, tailSilence]))
    expect(pcmSeconds(trimmed)).toBeLessThan(0.75)
    expect(pcmSeconds(trimmed)).toBeGreaterThan(0.4)

    const faded = applyCosineEdgeFadePcm(speech, 12)
    expect(Math.abs(faded.readInt16LE(0))).toBe(0)
    expect(Math.abs(faded.readInt16LE(faded.length - 2))).toBe(0)
  })

  it('produces byte-identical prefix between 1-chunk streaming preview and full multi-chunk master', () => {
    const c0 = makeTonePcm(0.6, 5000, 200)
    const c1 = makeTonePcm(0.8, 4500, 310)
    const preview = masterEpisodePcm([c0], { withIntro: true, withOutro: false })
    const full = masterEpisodePcm([c0, c1], { withIntro: true, withOutro: true })

    expect(preview.chunkOffsetsSec[0]).toBe(full.chunkOffsetsSec[0])
    expect(preview.chunkDurationsSec[0]).toBe(full.chunkDurationsSec[0])
    expect(full.pcm.subarray(0, preview.pcm.length).equals(preview.pcm)).toBe(true)
    expect(full.chunkOffsetsSec[1]).toBeGreaterThan(full.chunkOffsetsSec[0] + full.chunkDurationsSec[0])
  })
})
