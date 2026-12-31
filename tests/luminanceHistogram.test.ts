import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  HISTOGRAM_BINS,
  buildLuminanceHistogram,
  formatHistogramReadout,
  histogramBarHeights,
} from '../src/lib/luminanceHistogram.ts'

const close = (actual: number, expected: number, epsilon = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} is not within ${epsilon} of ${expected}`)
}

test('buildLuminanceHistogram returns zeros for empty input', () => {
  const empty = buildLuminanceHistogram(new Uint8Array(0))
  assert.equal(empty.bins.length, HISTOGRAM_BINS)
  assert.equal(HISTOGRAM_BINS, 16)
  assert.deepEqual(empty.bins, new Array(16).fill(0))
  assert.equal(empty.total, 0)
  assert.equal(empty.mean, 0)
  assert.equal(empty.max, 0)
  assert.equal(empty.shadowsPct, 0)
  assert.equal(empty.midtonesPct, 0)
  assert.equal(empty.highlightsPct, 0)
  assert.equal(empty.clippedShadowsPct, 0)
  assert.equal(empty.clippedHighlightsPct, 0)
  assert.equal(empty.clippedPct, 0)
  assert.deepEqual(histogramBarHeights(empty), new Array(16).fill(0))
  assert.equal(formatHistogramReadout(empty), 'SH 0% · MID 0% · HI 0% · CLIP 0.0%')
  assert.deepEqual(buildLuminanceHistogram(new Uint8Array(0)), empty)
})

test('buildLuminanceHistogram reports an all-black plane as fully clipped shadows', () => {
  const black = buildLuminanceHistogram(new Uint8Array(64).fill(0))
  assert.equal(black.total, 64)
  assert.equal(black.bins[0], 64)
  assert.equal(black.bins.slice(1).every((count) => count === 0), true)
  assert.equal(black.max, 64)
  assert.equal(black.mean, 0)
  assert.equal(black.shadowsPct, 100)
  assert.equal(black.midtonesPct, 0)
  assert.equal(black.highlightsPct, 0)
  assert.equal(black.clippedShadowsPct, 100)
  assert.equal(black.clippedHighlightsPct, 0)
  assert.equal(black.clippedPct, 100)
  assert.equal(histogramBarHeights(black)[0], 100)
  assert.equal(histogramBarHeights(black)[15], 0)
  assert.equal(formatHistogramReadout(black), 'SH 100% · MID 0% · HI 0% · CLIP 100.0%')
})

test('buildLuminanceHistogram reports an all-white plane as fully clipped highlights', () => {
  const white = buildLuminanceHistogram(new Uint8Array(32).fill(255))
  assert.equal(white.total, 32)
  assert.equal(white.bins[15], 32)
  assert.equal(white.bins.slice(0, 15).every((count) => count === 0), true)
  assert.equal(white.max, 32)
  assert.equal(white.mean, 255)
  assert.equal(white.shadowsPct, 0)
  assert.equal(white.midtonesPct, 0)
  assert.equal(white.highlightsPct, 100)
  assert.equal(white.clippedShadowsPct, 0)
  assert.equal(white.clippedHighlightsPct, 100)
  assert.equal(white.clippedPct, 100)
  assert.equal(histogramBarHeights(white)[15], 100)
  assert.equal(formatHistogramReadout(white), 'SH 0% · MID 0% · HI 100% · CLIP 100.0%')
})

test('buildLuminanceHistogram spreads a full gradient across all 16 bins', () => {
  const gradient = new Uint8Array(256)
  for (let i = 0; i < 256; i++) gradient[i] = i
  const histogram = buildLuminanceHistogram(gradient)
  assert.equal(histogram.total, 256)
  assert.deepEqual(histogram.bins, new Array(16).fill(16))
  assert.equal(histogram.max, 16)
  close(histogram.mean, 127.5)
  close(histogram.shadowsPct, 25)
  close(histogram.midtonesPct, 50)
  close(histogram.highlightsPct, 25)
  close(histogram.clippedShadowsPct, 1 / 256 * 100)
  close(histogram.clippedHighlightsPct, 1 / 256 * 100)
  close(histogram.clippedPct, 2 / 256 * 100)
  assert.deepEqual(histogramBarHeights(histogram), new Array(16).fill(100))
})

test('buildLuminanceHistogram splits tones and combines both clipping ends', () => {
  const histogram = buildLuminanceHistogram(new Uint8Array([0, 63, 64, 128, 191, 192, 254, 255]))
  assert.equal(histogram.total, 8)
  assert.equal(histogram.bins[0], 1) // 0
  assert.equal(histogram.bins[3], 1) // 63
  assert.equal(histogram.bins[4], 1) // 64
  assert.equal(histogram.bins[8], 1) // 128
  assert.equal(histogram.bins[11], 1) // 191
  assert.equal(histogram.bins[12], 1) // 192
  assert.equal(histogram.bins[15], 2) // 254 and 255
  close(histogram.mean, (0 + 63 + 64 + 128 + 191 + 192 + 254 + 255) / 8)
  close(histogram.shadowsPct, 25)
  close(histogram.midtonesPct, 37.5)
  close(histogram.highlightsPct, 37.5)
  close(histogram.clippedShadowsPct, 12.5)
  close(histogram.clippedHighlightsPct, 12.5)
  close(histogram.clippedPct, 25)
  assert.equal(formatHistogramReadout(histogram), 'SH 25% · MID 38% · HI 38% · CLIP 25.0%')
})

test('buildLuminanceHistogram clamps out-of-range samples and skips non-finite ones', () => {
  const histogram = buildLuminanceHistogram([
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    300,
    -5,
    100,
  ])
  assert.equal(histogram.total, 3)
  assert.equal(histogram.bins[0], 1) // -5 clamps to 0
  assert.equal(histogram.bins[15], 1) // 300 clamps to 255
  assert.equal(histogram.bins[6], 1) // 100 falls in bin 6
  close(histogram.shadowsPct, 1 / 3 * 100)
  close(histogram.midtonesPct, 1 / 3 * 100)
  close(histogram.highlightsPct, 1 / 3 * 100)
  close(histogram.clippedPct, 2 / 3 * 100)
  // A payload of only invalid samples is treated like empty input.
  const invalid = buildLuminanceHistogram([Number.NaN, Number.POSITIVE_INFINITY])
  assert.equal(invalid.total, 0)
  assert.equal(invalid.max, 0)
})

test('histogramBarHeights scales each bin against the largest bin', () => {
  const histogram = buildLuminanceHistogram(new Uint8Array([0, 0, 0, 0, 255, 240, 128]))
  assert.equal(histogram.max, 4)
  const heights = histogramBarHeights(histogram)
  assert.equal(heights[0], 100)
  assert.equal(heights[15], 50)
  assert.equal(heights[8], 25)
  assert.equal(heights[1], 0)
})
