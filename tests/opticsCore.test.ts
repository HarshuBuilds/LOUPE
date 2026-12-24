import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  contrastRatio,
  extractPalette,
  formatOklch,
  heuristicSpliceVerdict,
  hexOf,
  relativeLuminance,
  srgbToOklch,
  wcagGrade,
} from '../src/lib/opticsCore.ts'

const COLORS = [
  [255, 0, 0],
  [0, 255, 0],
  [0, 0, 255],
  [255, 255, 0],
  [0, 255, 255],
  [255, 0, 255],
] as const

function sixColorImage(): { data: Uint8ClampedArray; width: number; height: number } {
  const width = 36
  const height = 36
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = COLORS[Math.min(5, Math.floor(x / 6))]
      const o = (y * width + x) * 4
      data[o] = r
      data[o + 1] = g
      data[o + 2] = b
      data[o + 3] = 255
    }
  }
  return { data, width, height }
}

function countSamples(
  image: { width: number; height: number },
  cx: number,
  cy: number,
  radius: number,
): { total: number; perColor: number[] } {
  const perColor = new Array(COLORS.length).fill(0)
  let total = 0
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const dx = x - cx
      const dy = y - cy
      if (dx * dx + dy * dy > radius * radius) continue
      total++
      perColor[Math.min(5, Math.floor(x / 6))]++
    }
  }
  return { total, perColor }
}

test('hexOf formats uppercase hex colours', () => {
  assert.equal(hexOf(255, 79, 0), '#FF4F00')
  assert.equal(hexOf(-5, 300, 16), '#00FF10')
})

test('extractPalette shares use all sampled pixels, not only chosen clusters', () => {
  const image = sixColorImage()
  const cx = 18
  const cy = 18
  const radius = 18
  const palette = extractPalette(image, cx, cy, radius)
  assert.equal(palette.length, 5)

  const { total, perColor } = countSamples(image, cx, cy, radius)
  const colorIndexByHex = new Map(COLORS.map(([r, g, b], index) => [hexOf(r, g, b), index]))

  let shareSum = 0
  for (const colour of palette) {
    const index = colorIndexByHex.get(colour.hex)
    assert.notEqual(index, undefined)
    const expected = perColor[index as number] / total
    assert.ok(Math.abs(colour.share - expected) < 1e-9, `${colour.hex} share should match sample count`)
    shareSum += colour.share
  }
  // One of the six clusters did not make the five-colour cut, so shares add up
  // to less than 1 when measured against all sampled pixels.
  assert.ok(shareSum < 0.999, `expected share sum below 1, got ${shareSum}`)
  assert.ok(shareSum > 0.5)
})

function rawField(w: number, h: number, hot: boolean): Uint8Array {
  const raw = new Uint8Array(w * h * 3)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const insideHot = hot && x >= 24 && x < 44 && y >= 24 && y < 44
      const value = insideHot ? 190 : 12
      const i = (y * w + x) * 3
      raw[i] = value
      raw[i + 1] = value
      raw[i + 2] = value
    }
  }
  return raw
}

test('heuristicSpliceVerdict flags a hot region inside a cool frame', () => {
  const w = 64
  const h = 64
  const result = heuristicSpliceVerdict(rawField(w, h, true), w, h, { x: 24, y: 24, w: 20, h: 20 })
  assert.equal(result.matched, true)
  assert.ok(result.ratio > 1.35)
  assert.ok(result.peakRatio >= 1)
  assert.ok(result.boundaryContrast >= 0.1)
})

test('heuristicSpliceVerdict rejects a uniform frame', () => {
  const w = 64
  const h = 64
  const result = heuristicSpliceVerdict(rawField(w, h, false), w, h, { x: 24, y: 24, w: 20, h: 20 })
  assert.equal(result.matched, false)
  assert.ok(result.ratio <= 1.35)
  assert.equal(result.boundaryContrast, 0)
})

test('heuristicSpliceVerdict measures a uniform hot frame as a boundary contrast of zero', () => {
  const w = 32
  const h = 32
  const raw = new Uint8Array(w * h * 3)
  raw.fill(120)
  const result = heuristicSpliceVerdict(raw, w, h, { x: 8, y: 8, w: 16, h: 16 })
  assert.equal(result.matched, false)
  assert.equal(result.boundaryContrast, 0)
  assert.ok(Math.abs(result.ratio - 1) < 1e-9)
})

/* --------------------------------------------------- WCAG and OKLCH --- */

test('relativeLuminance matches the sRGB linear thresholds', () => {
  assert.equal(relativeLuminance({ r: 0, g: 0, b: 0 }), 0)
  assert.ok(Math.abs(relativeLuminance({ r: 255, g: 255, b: 255 }) - 1) < 1e-12)
  // 10/255 sits on the linear branch (<= 0.03928).
  assert.ok(Math.abs(relativeLuminance({ r: 10, g: 0, b: 0 }) - 0.0006453) < 1e-6)
  assert.ok(Math.abs(relativeLuminance({ r: 128, g: 128, b: 128 }) - 0.21586) < 1e-4)
})

test('contrastRatio computes symmetric WCAG ratios', () => {
  const white = { r: 255, g: 255, b: 255 }
  const black = { r: 0, g: 0, b: 0 }
  assert.ok(Math.abs(contrastRatio(white, black) - 21) < 1e-9)
  assert.equal(contrastRatio(white, black), contrastRatio(black, white))
  assert.equal(contrastRatio(white, white), 1)
  assert.ok(Math.abs(contrastRatio({ r: 128, g: 128, b: 128 }, black) - 5.317) < 0.01)
  // #767676 on white is the classic AA threshold example (~4.54:1).
  const mid = contrastRatio({ r: 118, g: 118, b: 118 }, white)
  assert.ok(mid > 4.5 && mid < 4.6, `expected ~4.54, got ${mid}`)
})

test('wcagGrade maps ratios at every grade boundary', () => {
  assert.equal(wcagGrade(21), 'AAA')
  assert.equal(wcagGrade(7), 'AAA')
  assert.equal(wcagGrade(6.99), 'AA')
  assert.equal(wcagGrade(4.5), 'AA')
  assert.equal(wcagGrade(4.49), 'AA LARGE')
  assert.equal(wcagGrade(3), 'AA LARGE')
  assert.equal(wcagGrade(2.99), 'FAIL')
  assert.equal(wcagGrade(1), 'FAIL')
})

test('srgbToOklch handles achromatic endpoints and grey', () => {
  const white = srgbToOklch(255, 255, 255)
  assert.ok(Math.abs(white.l - 100) < 0.01)
  assert.ok(white.c < 1e-5)

  const black = srgbToOklch(0, 0, 0)
  assert.equal(black.l, 0)
  assert.equal(black.c, 0)

  const grey = srgbToOklch(128, 128, 128)
  assert.ok(Math.abs(grey.l - 60) < 0.1)
  assert.ok(grey.c < 1e-5)
})

test('srgbToOklch matches known sRGB primaries and keeps hue in range', () => {
  const red = srgbToOklch(255, 0, 0)
  assert.ok(Math.abs(red.l - 62.8) < 0.05)
  assert.ok(Math.abs(red.c - 0.258) < 0.002)
  assert.ok(Math.abs(red.h - 29.2) < 0.2)

  const green = srgbToOklch(0, 255, 0)
  assert.ok(Math.abs(green.l - 86.6) < 0.1)
  assert.ok(Math.abs(green.c - 0.295) < 0.002)
  assert.ok(Math.abs(green.h - 142.5) < 0.3)

  const blue = srgbToOklch(0, 0, 255)
  assert.ok(Math.abs(blue.l - 45.2) < 0.1)
  assert.ok(Math.abs(blue.c - 0.313) < 0.002)
  assert.ok(Math.abs(blue.h - 264.1) < 0.3)

  for (const [r, g, b] of COLORS) {
    const { h } = srgbToOklch(r, g, b)
    assert.ok(h >= 0 && h < 360, `hue ${h} out of range`)
  }
})

test('formatOklch prints fixed-precision CSS colour strings', () => {
  assert.equal(formatOklch(255, 0, 0), 'oklch(62.8% 0.258 29.2)')
  assert.match(formatOklch(255, 255, 255), /^oklch\(100\.0% 0\.000 \d+\.\d\)$/)
})

/* ------------------------------------------------ ELA heuristic edges --- */

test('heuristicSpliceVerdict keeps a flat frame free of anomalies', () => {
  const w = 48
  const h = 48
  const raw = new Uint8Array(w * h * 3)
  raw.fill(77)
  const result = heuristicSpliceVerdict(raw, w, h, { x: 12, y: 12, w: 24, h: 24 })
  assert.equal(result.matched, false)
  assert.ok(Math.abs(result.ratio - 1) < 1e-9)
  assert.ok(Math.abs(result.peakRatio - 1) < 1e-9)
  assert.equal(result.boundaryContrast, 0)
})

test('heuristicSpliceVerdict handles an all-black frame without NaN', () => {
  const w = 32
  const h = 32
  const raw = new Uint8Array(w * h * 3)
  const result = heuristicSpliceVerdict(raw, w, h, { x: 8, y: 8, w: 16, h: 16 })
  assert.equal(result.matched, false)
  assert.equal(result.ratio, 0)
  assert.equal(result.peakRatio, 0)
  assert.equal(result.boundaryContrast, 0)
  assert.equal(result.score, 0)
})

test('heuristicSpliceVerdict does not flag a cool region beside a single hot patch', () => {
  const w = 64
  const h = 64
  const raw = rawField(w, h, true)
  const result = heuristicSpliceVerdict(raw, w, h, { x: 2, y: 2, w: 12, h: 12 })
  assert.equal(result.matched, false)
  assert.ok(Math.abs(result.ratio - 1) < 1e-9)
  assert.equal(result.boundaryContrast, 0)

  const hot = heuristicSpliceVerdict(raw, w, h, { x: 24, y: 24, w: 20, h: 20 })
  assert.equal(hot.matched, true)
})

test('heuristicSpliceVerdict clamps regions outside the frame and handles zero sizes', () => {
  const w = 64
  const h = 64
  const raw = rawField(w, h, true)
  const whole = heuristicSpliceVerdict(raw, w, h, { x: -20, y: -20, w: 200, h: 200 })
  assert.equal(whole.matched, false)
  assert.equal(whole.boundaryContrast, 0)
  for (const value of [whole.ratio, whole.peakRatio, whole.boundaryContrast, whole.score]) {
    assert.ok(Number.isFinite(value))
  }

  const empty = heuristicSpliceVerdict(raw, w, h, { x: 20, y: 20, w: 0, h: 0 })
  assert.equal(empty.matched, false)
  for (const value of [empty.ratio, empty.peakRatio, empty.boundaryContrast, empty.score]) {
    assert.ok(Number.isFinite(value))
  }
})

test('heuristicSpliceVerdict does not flag high-noise images', () => {
  const w = 64
  const h = 64
  const raw = new Uint8Array(w * h * 3)
  let seed = 0x12345678
  for (let i = 0; i < raw.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    raw[i] = seed >>> 24
  }
  const result = heuristicSpliceVerdict(raw, w, h, { x: 22, y: 22, w: 20, h: 20 })
  assert.equal(result.matched, false)
  assert.ok(result.ratio > 0.7 && result.ratio < 1.4, `unexpected ratio ${result.ratio}`)
  for (const value of [result.ratio, result.peakRatio, result.boundaryContrast, result.score]) {
    assert.ok(Number.isFinite(value))
  }
})
