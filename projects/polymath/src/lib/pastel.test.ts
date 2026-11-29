import { describe, it, expect } from 'vitest'
import {
  PASTELS, INK, contrast, dominantHue, hslToHex, labelPastel, pastelFromHue, pastelFromPixels, rgbToHsl,
} from './pastel'

function pixels(...rgb: [number, number, number][]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgb.length * 4)
  rgb.forEach(([r, g, b], i) => out.set([r, g, b, 255], i * 4))
  return out
}

describe('pastel', () => {
  it('every palette pastel takes ink text at AA or better', () => {
    for (const p of PASTELS) expect(contrast(p, INK)).toBeGreaterThanOrEqual(7)
  })

  it('a green photo gives a green pastel', () => {
    const p = pastelFromPixels(pixels([40, 120, 50], [60, 140, 60], [30, 100, 40], [90, 90, 90]))
    expect(p).not.toBeNull()
    const { h } = rgbToHsl(...(p!.rgb.split(',').map(Number) as [number, number, number]))
    expect(h).toBeGreaterThan(90)
    expect(h).toBeLessThan(150)
  })

  it('a black and white photo has no colour', () => {
    expect(dominantHue(pixels([10, 10, 10], [128, 128, 128], [240, 240, 240]))).toBeNull()
    expect(pastelFromPixels(pixels([128, 128, 128]))).toBeNull()
  })

  it('transparent pixels are ignored', () => {
    const d = new Uint8ClampedArray([255, 0, 0, 0])
    expect(dominantHue(d)).toBeNull()
  })

  it('every sampled pastel is readable with ink text, whatever the hue', () => {
    for (let h = 0; h < 360; h += 10) {
      expect(contrast(pastelFromHue(h).bg, INK)).toBeGreaterThanOrEqual(7)
    }
  })

  it('hslToHex round trips a known colour', () => {
    expect(hslToHex(0, 1, 0.5)).toBe('#FF0000')
  })

  it('falls back to a label colour, the same one for the same label', () => {
    const a = labelPastel(['woodwork'], 'creative', 'Duck')
    const b = labelPastel(['woodwork'], 'tech', 'Table')
    expect(a.bg).toBe(b.bg)
  })

  it('an unknown label is hashed on the label, not the title', () => {
    const a = labelPastel(['ceramics'], undefined, 'Bowl')
    const b = labelPastel(['ceramics'], undefined, 'Mug')
    expect(a.bg).toBe(b.bg)
    expect(PASTELS).toContain(a.bg)
  })

  it('no label and no type hashes the title and never throws', () => {
    const p = labelPastel(undefined, undefined, 'Tree lines')
    expect(PASTELS).toContain(p.bg)
    expect(labelPastel([], '', '').ink).toBe(INK)
  })
})
