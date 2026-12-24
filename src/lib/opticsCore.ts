/**
 * Pixel math shared by the main thread and the optics worker. Nothing in here
 * may touch the DOM: it runs inside a Worker where `document` does not exist.
 */
import type { PaletteColor } from './types'

export const MAX_WORKING_EDGE = 1400

export function luminanceFromPixels(
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
): Uint8Array {
  const lum = new Uint8Array(w * h)
  for (let i = 0, p = 0; i < pixels.length; i += 4, p++) {
    lum[p] = (0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]) | 0
  }
  return lum
}

/**
 * Find the most vivid region of the photograph for the cold-open magnifier.
 * Peak saturation matters more than the average: a small vivid market stall
 * inside a grey facade should still win, and bright content beats tinted glass.
 */
export function chromaSeedFromPixels(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  radius: number,
): { x: number; y: number } {
  const r = Math.max(20, Math.min(radius, Math.floor(Math.min(w, h) / 2)))
  const step = Math.max(2, Math.round(r / 9))
  const hop = Math.max(10, Math.round(r / 2))
  const r2 = r * r
  let best = { score: -1, x: 0.5, y: 0.5 }

  for (let cy = r; cy <= h - r; cy += hop) {
    for (let cx = r; cx <= w - r; cx += hop) {
      let sum = 0
      let valueSum = 0
      let n = 0
      const sats: number[] = []
      for (let y = cy - r; y < cy + r; y += step) {
        const dy = y - cy
        for (let x = cx - r; x < cx + r; x += step) {
          const dx = x - cx
          if (dx * dx + dy * dy > r2) continue
          const o = (y * w + x) * 4
          const rr = data[o]
          const gg = data[o + 1]
          const bb = data[o + 2]
          const mx = Math.max(rr, gg, bb)
          const mn = Math.min(rr, gg, bb)
          const sat = mx === 0 ? 0 : (mx - mn) / mx
          sum += sat
          valueSum += mx / 255
          sats.push(sat)
          n++
        }
      }
      if (!n) continue
      sats.sort((a, b) => a - b)
      const p90 = sats[Math.floor(sats.length * 0.9)] ?? 0
      const mean = sum / n
      const score = mean * 0.3 + p90 * 0.5 + (valueSum / n) * 0.2
      if (score > best.score) best = { score, x: cx / w, y: cy / h }
    }
  }

  return { x: Math.min(0.86, Math.max(0.14, best.x)), y: Math.min(0.86, Math.max(0.14, best.y)) }
}

/**
 * Error Level Analysis from two decoded pixel buffers: the original and the
 * same image re-encoded at JPEG q0.75. Deltas are normalised per image so the
 * 99.5th percentile lands near white; the display pass is gamma only, while
 * `raw` stays linear so elaStats and the splice ratio keep their meaning.
 */
export function elaFromPixels(
  original: Uint8ClampedArray,
  compressed: Uint8ClampedArray,
  w: number,
  h: number,
): { display: Uint8Array; raw: Uint8Array; normalization: number; p995: number } {
  const pixels = w * h
  const diff = new Uint8Array(pixels * 3)
  for (let i = 0, j = 0; i < original.length; i += 4, j += 3) {
    diff[j] = Math.abs(original[i] - compressed[i])
    diff[j + 1] = Math.abs(original[i + 1] - compressed[i + 1])
    diff[j + 2] = Math.abs(original[i + 2] - compressed[i + 2])
  }

  // Anchor on the 99.5th percentile, sampled coarsely so this stays cheap.
  const samples: number[] = []
  const stride = Math.max(1, Math.floor(pixels / 16000))
  for (let p = 0; p < pixels; p += stride) {
    const i = p * 3
    samples.push((diff[i] + diff[i + 1] + diff[i + 2]) / 3)
  }
  samples.sort((a, b) => a - b)
  const p995 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.995))] ?? 1
  const normalization = Math.min(80, Math.max(3, 235 / Math.max(2, p995)))

  const raw = new Uint8Array(pixels * 3)
  for (let i = 0; i < diff.length; i++) {
    raw[i] = Math.min(255, diff[i] * normalization)
  }

  const display = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) {
    display[i] = Math.round(255 * Math.pow(raw[i] / 255, 1.55))
  }

  return { display, raw, normalization, p995 }
}

export interface SpliceHeuristicResult {
  matched: boolean
  /** Region mean divided by the image median. */
  ratio: number
  /** Region p99 divided by the image p99. */
  peakRatio: number
  /** Region mean against the surrounding boundary ring, as a fraction. */
  boundaryContrast: number
  score: number
}

/**
 * Heuristic splice verdict for images with no ground-truth edit box. It weighs
 * three signals: the region's mean delta against the image median, its p99
 * against the image p99, and its mean against the ring of pixels just outside
 * the region. A locally hotter rectangle wins on all three at once.
 */
export function heuristicSpliceVerdict(
  raw: Uint8Array,
  w: number,
  h: number,
  rect: { x: number; y: number; w: number; h: number },
): SpliceHeuristicResult {
  const x0 = Math.max(0, Math.floor(rect.x))
  const y0 = Math.max(0, Math.floor(rect.y))
  const x1 = Math.min(w, Math.ceil(rect.x + rect.w))
  const y1 = Math.min(h, Math.ceil(rect.y + rect.h))
  const at = (x: number, y: number) => {
    const i = (y * w + x) * 3
    return (raw[i] + raw[i + 1] + raw[i + 2]) / 3
  }

  const regionValues: number[] = []
  let regionSum = 0
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const v = at(x, y)
      regionSum += v
      regionValues.push(v)
    }
  }
  const regionMean = regionValues.length ? regionSum / regionValues.length : 0
  regionValues.sort((a, b) => a - b)
  const regionP99 = regionValues.length
    ? regionValues[Math.min(regionValues.length - 1, Math.floor(regionValues.length * 0.99))]
    : 0

  const totalPixels = w * h
  const stride = Math.max(1, Math.floor(totalPixels / 4000))
  const all: number[] = []
  for (let p = 0; p < totalPixels; p += stride) {
    const i = p * 3
    all.push((raw[i] + raw[i + 1] + raw[i + 2]) / 3)
  }
  all.sort((a, b) => a - b)
  const median = all.length ? all[Math.floor(all.length * 0.5)] : 0
  const imageP99 = all.length ? all[Math.min(all.length - 1, Math.floor(all.length * 0.99))] : 0

  const band = Math.max(2, Math.round(Math.min(x1 - x0, y1 - y0) * 0.15))
  let ringSum = 0
  let ringCount = 0
  for (let y = Math.max(0, y0 - band); y < Math.min(h, y1 + band); y += 2) {
    for (let x = Math.max(0, x0 - band); x < Math.min(w, x1 + band); x += 2) {
      if (x >= x0 && x < x1 && y >= y0 && y < y1) continue
      ringSum += at(x, y)
      ringCount++
    }
  }
  const ringMean = ringCount ? ringSum / ringCount : regionMean
  const boundaryContrast = (regionMean - ringMean) / Math.max(1, ringMean)

  const ratio = regionMean / Math.max(1, median)
  const peakRatio = regionP99 / Math.max(1, imageP99)
  const score = ratio * (1 + Math.max(0, boundaryContrast)) * Math.max(0.5, peakRatio)
  const matched = ratio >= 1.35 && peakRatio >= 1 && boundaryContrast >= 0.1
  return { matched, ratio, peakRatio, boundaryContrast, score }
}

/** Expand an RGB triple buffer into RGBA for putImageData. */
export function rgbaFromRgb(
  rgb: Uint8Array,
  w: number,
  h: number,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(w * h * 4)
  for (let i = 0, j = 0; i < out.length; i += 4, j += 3) {
    out[i] = rgb[j]
    out[i + 1] = rgb[j + 1]
    out[i + 2] = rgb[j + 2]
    out[i + 3] = 255
  }
  return out
}

/* ----------------------------------------------------------- palette --- */

export function hexOf(r: number, g: number, b: number): string {
  const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase()
}

/* ----------------------------------------------------------- colour --- */

export function relativeLuminance(rgb: { r: number; g: number; b: number }): number {
  const channel = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b)
}

export function contrastRatio(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number },
): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  const light = Math.max(la, lb)
  const dark = Math.min(la, lb)
  return (light + 0.05) / (dark + 0.05)
}

export function wcagGrade(ratio: number): string {
  if (ratio >= 7) return 'AAA'
  if (ratio >= 4.5) return 'AA'
  if (ratio >= 3) return 'AA LARGE'
  return 'FAIL'
}

export interface Oklch {
  l: number
  c: number
  h: number
}

export function srgbToOklch(r: number, g: number, b: number): Oklch {
  const lin = (v: number) => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  const lr = lin(r)
  const lg = lin(g)
  const lb = lin(b)

  const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb
  const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb
  const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb
  const lc = Math.cbrt(l)
  const mc = Math.cbrt(m)
  const sc = Math.cbrt(s)

  const L = 0.2104542553 * lc + 0.793617785 * mc - 0.0040720468 * sc
  const A = 1.9779984951 * lc - 2.428592205 * mc + 0.4505937099 * sc
  const B = 0.0259040371 * lc + 0.7827717662 * mc - 0.808675766 * sc
  let h = (Math.atan2(B, A) * 180) / Math.PI
  if (h < 0) h += 360
  return { l: L * 100, c: Math.hypot(A, B), h }
}

export function formatOklch(r: number, g: number, b: number): string {
  const { l, c, h } = srgbToOklch(r, g, b)
  return `oklch(${l.toFixed(1)}% ${c.toFixed(3)} ${h.toFixed(1)})`
}

function bucketDistance(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number },
): number {
  return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b)
}

/**
 * Bucket-quantise the pixels strictly inside the lens circle, then greedily
 * choose five perceptually separated dominant colours. Shares are measured
 * against every sampled pixel, not just the clusters that made the cut.
 */
export function extractPalette(
  image: { data: Uint8ClampedArray; width: number; height: number },
  cx: number,
  cy: number,
  radius: number,
): PaletteColor[] {
  const { data, width, height } = image
  const r2 = radius * radius
  const buckets = new Map<number, { r: number; g: number; b: number; n: number; sx: number; sy: number }>()
  let sampled = 0

  for (let y = 0; y < height; y++) {
    const dy = y - cy
    for (let x = 0; x < width; x++) {
      const dx = x - cx
      if (dx * dx + dy * dy > r2) continue
      const o = (y * width + x) * 4
      if (data[o + 3] < 8) continue
      sampled++
      const r = data[o]
      const g = data[o + 1]
      const b = data[o + 2]
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
      const existing = buckets.get(key)
      if (existing) {
        existing.r += r
        existing.g += g
        existing.b += b
        existing.n++
      } else {
        buckets.set(key, { r, g, b, n: 1, sx: x, sy: y })
      }
    }
  }

  const list = [...buckets.values()]
    .map((b) => {
      const r = b.r / b.n
      const g = b.g / b.n
      const bv = b.b / b.n
      const mx = Math.max(r, g, bv)
      const mn = Math.min(r, g, bv)
      const sat = mx === 0 ? 0 : (mx - mn) / mx
      // A harvester should surface chromatic clusters, not just the largest
      // shadow. Damped frequency × strong saturation weighting keeps the
      // palette colourful while the per-colour share stays truthful.
      return {
        r,
        g,
        b: bv,
        n: b.n,
        sx: b.sx,
        sy: b.sy,
        weight:
          Math.pow(b.n, 0.6) * Math.pow(0.05 + sat, 1.5) * Math.pow(0.1 + mx / 255, 1.2),
      }
    })
    .sort((a, b) => b.weight - a.weight)

  const chosen: typeof list = []
  for (const candidate of list) {
    if (chosen.length >= 5) break
    if (chosen.every((c) => bucketDistance(c, candidate) > 52)) chosen.push(candidate)
  }
  for (const candidate of list) {
    if (chosen.length >= 5) break
    if (!chosen.includes(candidate)) chosen.push(candidate)
  }

  const total = sampled || 1
  return chosen.map((c) => ({
    hex: hexOf(c.r, c.g, c.b),
    r: Math.round(c.r),
    g: Math.round(c.g),
    b: Math.round(c.b),
    share: c.n / total,
    nx: Math.max(-1, Math.min(1, (c.sx - cx) / Math.max(1, radius))),
    ny: Math.max(-1, Math.min(1, (c.sy - cy) / Math.max(1, radius))),
  }))
}
