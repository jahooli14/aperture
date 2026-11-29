/**
 * Sampled colour — a project's pastel comes from its own photo.
 *
 * Pure maths lives here (and is unit-tested): pick the dominant hue out of
 * a few pixels, then lift it to a hard pastel that takes ink text at AA or
 * better. No photo, or a photo with no real colour in it (black and white,
 * a grey wall), falls back to a pastel hashed from the project's label,
 * the same idea as getTheme in projectTheme.ts: every woodwork project
 * comes out the same colour, so the page reads as grouped by craft.
 *
 * The canvas part (`samplePastel`) is the only browser-only piece. Results
 * are cached per image URL in memory and in localStorage.
 */

export const INK = '#11152A'

/** Hard pastels, all light enough for INK text. Order is stable: the hash indexes into it. */
export const PASTELS = [
  '#F9BC8B', // peach
  '#9FE3BD', // mint
  '#C7B4F0', // lilac
  '#F7DC79', // butter
  '#B5DC74', // lime
  '#9ECDF2', // sky
  '#F2A7BC', // rose
] as const

/** Fixed craft palette so projects of the same medium always share one colour. */
const LABEL_PASTEL: Record<string, string> = {
  writing: '#9FE3BD',   // mint
  book: '#9FE3BD',
  music: '#C7B4F0',     // lilac
  audio: '#C7B4F0',
  art: '#F9BC8B',       // peach
  painting: '#F9BC8B',
  woodwork: '#F7DC79',  // butter
  craft: '#F7DC79',
  tech: '#9ECDF2',      // sky
  code: '#9ECDF2',
  learning: '#B5DC74',  // lime
  life: '#F2A7BC',      // rose
  creative: '#F9BC8B',
}

function inferCraftFromTitle(title: string): string | undefined {
  const s = title.toLowerCase()
  if (/\b(paint|painting|glass|stencil|canvas|draw|sketch|colour|color|art)\b/.test(s)) return LABEL_PASTEL.art
  if (/\b(wood|duck|toy|table|shelf|carve|carpentry|willow|oak|make)\b/.test(s)) return LABEL_PASTEL.woodwork
  if (/\b(book|chapter|write|writing|analogue|analog|essay|audiopen|note)\b/.test(s)) return LABEL_PASTEL.writing
  if (/\b(dj|mix|music|audio|synth|sound|track|record)\b/.test(s)) return LABEL_PASTEL.music
  if (/\b(app|code|web|ai|script|software|tech)\b/.test(s)) return LABEL_PASTEL.tech
  return undefined
}

export interface Pastel {
  /** Panel colour, hex. */
  bg: string
  /** Text colour to put on it (always ink). */
  ink: string
  /** "r, g, b" for rgba() use. */
  rgb: string
}

export function hexToRgbString(hex: string): string {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16)
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`
}

export function toPastel(bg: string): Pastel {
  return { bg, ink: INK, rgb: hexToRgbString(bg) }
}

function hashString(seed: string): number {
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = seed.charCodeAt(i) + ((hash << 5) - hash)
  return Math.abs(hash)
}

/** Label first, then legacy type, then craft keywords from title, then stable fallback. Never throws, never empty. */
export function labelPastel(tags: string[] | undefined, type: string | undefined, title: string): Pastel {
  const labels = (tags ?? []).map(t => t?.toLowerCase().trim()).filter(Boolean)
  const t = (type ?? '').toLowerCase().trim()
  const fixed =
    labels.map(l => LABEL_PASTEL[l]).find(Boolean) ??
    (labels.length === 0 ? LABEL_PASTEL[t] : undefined) ??
    inferCraftFromTitle(title ?? '')
  if (fixed) return toPastel(fixed)
  const seed = labels[0] ?? title ?? ''
  return toPastel(PASTELS[hashString(seed) % PASTELS.length])
}

// ─── Colour maths ───────────────────────────────────────────────────

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l }
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h: number
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
  else if (max === gn) h = (bn - rn) / d + 2
  else h = (rn - gn) / d + 4
  return { h: h * 60, s, l }
}

export function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(c * 255).toString(16).padStart(2, '0')
  }
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase()
}

function channel(v: number): number {
  const c = v / 255
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

/** WCAG contrast ratio between two hex colours. */
export function contrast(hexA: string, hexB: string): number {
  const lum = (hex: string) => {
    const [r, g, b] = hexToRgbString(hex).split(',').map(Number)
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
  }
  const a = lum(hexA), b = lum(hexB)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

const BINS = 24
/** Below this much real colour the photo is "grey" and we use the label. */
const MIN_COLOUR_WEIGHT = 0.08

/**
 * Dominant hue of RGBA pixel data, or null when there is no real colour.
 * Pixels count in proportion to how saturated and mid-toned they are, so
 * a pine forest reads green and a black-and-white photo reads as nothing.
 */
export function dominantHue(data: ArrayLike<number>): number | null {
  const bins = new Array<number>(BINS).fill(0)
  let total = 0
  let pixels = 0
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue
    pixels++
    const { h, s, l } = rgbToHsl(data[i], data[i + 1], data[i + 2])
    const w = s * (1 - Math.abs(2 * l - 1))
    if (w <= 0) continue
    bins[Math.floor((h / 360) * BINS) % BINS] += w
    total += w
  }
  if (pixels === 0 || total / pixels < MIN_COLOUR_WEIGHT) return null
  // Smooth over neighbouring bins so a hue on a boundary still wins.
  let best = 0, bestScore = -1
  for (let i = 0; i < BINS; i++) {
    const score = bins[i] * 2 + bins[(i + 1) % BINS] + bins[(i + BINS - 1) % BINS]
    if (score > bestScore) { bestScore = score; best = i }
  }
  return ((best + 0.5) / BINS) * 360
}

/** Lift a hue to a hard pastel: same hue, fixed light and strong saturation. */
export function pastelFromHue(hue: number): Pastel {
  // Yellows and greens look muddy at the same lightness as blues, so nudge.
  const l = hue > 40 && hue < 170 ? 0.78 : 0.82
  return toPastel(hslToHex(hue, 0.62, l))
}

/** Pastel from raw RGBA pixels, or null when the photo has no colour. */
export function pastelFromPixels(data: ArrayLike<number>): Pastel | null {
  const hue = dominantHue(data)
  return hue === null ? null : pastelFromHue(hue)
}

// ─── Browser sampling, cached ───────────────────────────────────────

const memory = new Map<string, string | null>()
const pending = new Map<string, Promise<Pastel | null>>()
const STORE_KEY = 'polymath-pastels-v1'

function readStore(): Record<string, string> {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    return raw ? (JSON.parse(raw) as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function writeStore(url: string, hex: string): void {
  try {
    const all = readStore()
    const keys = Object.keys(all)
    if (keys.length > 200) delete all[keys[0]]
    all[url] = hex
    localStorage.setItem(STORE_KEY, JSON.stringify(all))
  } catch {
    // Storage can be blocked; the memory cache still works.
  }
}

/** Cached answer for a URL: a pastel, null (checked, no colour) or undefined (never sampled). */
export function cachedPastel(url: string): Pastel | null | undefined {
  if (memory.has(url)) {
    const hex = memory.get(url)
    return hex ? toPastel(hex) : null
  }
  const stored = readStore()[url]
  if (stored) {
    memory.set(url, stored)
    return toPastel(stored)
  }
  return undefined
}

/** Sample a photo in a tiny canvas. Resolves null if it has no colour or can't be read. */
export function samplePastel(url: string): Promise<Pastel | null> {
  const hit = cachedPastel(url)
  if (hit !== undefined) return Promise.resolve(hit)
  const inflight = pending.get(url)
  if (inflight) return inflight
  const job = new Promise<Pastel | null>(resolve => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const size = 24
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) throw new Error('no canvas')
        ctx.drawImage(img, 0, 0, size, size)
        const p = pastelFromPixels(ctx.getImageData(0, 0, size, size).data)
        memory.set(url, p ? p.bg : null)
        if (p) writeStore(url, p.bg)
        resolve(p)
      } catch {
        // A photo the canvas can't read (cross-origin) just uses the label colour.
        memory.set(url, null)
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = url
  }).finally(() => pending.delete(url))
  pending.set(url, job)
  return job
}
