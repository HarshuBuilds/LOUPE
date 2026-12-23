import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractPalette, heuristicSpliceVerdict, hexOf } from '../src/lib/opticsCore.ts'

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
