import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  HISTOGRAM_BINS,
  HISTOGRAM_CHANNELS,
  buildChannelHistogram,
  buildChannelHistograms,
  buildLuminanceHistogram,
  cycleHistogramChannel,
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

test('buildChannelHistogram reads packed RGBA pixels per channel', () => {
  const pixels = new Uint8Array([
    0, 64, 128, 255,
    191, 192, 255, 255,
    10, 20, 30, 255,
    255, 0, 0, 255,
  ])

  const red = buildChannelHistogram(pixels, 'r')
  assert.equal(red.total, 4)
  assert.equal(red.bins.length, HISTOGRAM_BINS)
  assert.deepEqual(red.bins, [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1])
  assert.equal(red.max, 2)
  close(red.mean, (0 + 191 + 10 + 255) / 4)
  close(red.shadowsPct, 50)
  close(red.midtonesPct, 25)
  close(red.highlightsPct, 25)
  close(red.clippedShadowsPct, 25)
  close(red.clippedHighlightsPct, 25)
  close(red.clippedPct, 50)

  const green = buildChannelHistogram(pixels, 'g')
  assert.equal(green.total, 4)
  assert.equal(green.bins[0], 1) // 0
  assert.equal(green.bins[1], 1) // 20
  assert.equal(green.bins[4], 1) // 64
  assert.equal(green.bins[12], 1) // 192
  assert.equal(green.max, 1)
  close(green.mean, (64 + 192 + 20 + 0) / 4)
  close(green.shadowsPct, 50)
  close(green.midtonesPct, 25)
  close(green.highlightsPct, 25)
  close(green.clippedShadowsPct, 25)
  close(green.clippedHighlightsPct, 0)
  close(green.clippedPct, 25)

  const blue = buildChannelHistogram(pixels, 'b')
  assert.equal(blue.total, 4)
  assert.equal(blue.bins[0], 1) // 0
  assert.equal(blue.bins[1], 1) // 30
  assert.equal(blue.bins[8], 1) // 128
  assert.equal(blue.bins[15], 1) // 255
  assert.equal(blue.max, 1)
  close(blue.mean, (128 + 255 + 30 + 0) / 4)
  close(blue.shadowsPct, 50)
  close(blue.midtonesPct, 25)
  close(blue.highlightsPct, 25)
  close(blue.clippedShadowsPct, 25)
  close(blue.clippedHighlightsPct, 25)
  close(blue.clippedPct, 50)
})

test('buildChannelHistogram computes Rec. 709 luma from RGB pixels', () => {
  const pixels = new Uint8Array([
    255, 255, 255, 255, // 255 -> bin 15
    0, 0, 0, 255, // 0 -> bin 0
    255, 0, 0, 255, // 54.213 -> 54 -> bin 3
    0, 255, 0, 255, // 182.376 -> 182 -> bin 11
    0, 0, 255, 255, // 18.411 -> 18 -> bin 1
  ])
  const luma = buildChannelHistogram(pixels, 'luma')
  assert.equal(luma.total, 5)
  assert.equal(luma.bins[0], 1)
  assert.equal(luma.bins[1], 1)
  assert.equal(luma.bins[3], 1)
  assert.equal(luma.bins[11], 1)
  assert.equal(luma.bins[15], 1)
  assert.equal(luma.max, 1)
  close(luma.mean, (255 + 0 + 54 + 182 + 18) / 5)
})

test('buildChannelHistograms returns every channel and ignores broken samples', () => {
  const pixels = [
    Number.NaN, 10, 20, 255,
    300, -5, 128, 255,
    100, 100, 100, // incomplete trailing pixel, ignored
  ]
  const all = buildChannelHistograms(pixels)
  assert.deepEqual(Object.keys(all), [...HISTOGRAM_CHANNELS])
  assert.deepEqual(all.r, buildChannelHistogram(pixels, 'r'))
  assert.deepEqual(all.g, buildChannelHistogram(pixels, 'g'))
  assert.deepEqual(all.b, buildChannelHistogram(pixels, 'b'))
  assert.deepEqual(all.luma, buildChannelHistogram(pixels, 'luma'))

  const red = all.r
  assert.equal(red.total, 1) // NaN red skipped, 300 clamps to 255
  assert.equal(red.bins[15], 1)
  close(red.clippedHighlightsPct, 100)

  const green = all.g
  assert.equal(green.total, 2)
  assert.equal(green.bins[0], 2) // 10 stays in bin 0, -5 clamps to 0
  assert.equal(green.max, 2)
  close(green.mean, 5)
  close(green.shadowsPct, 100)
  close(green.clippedShadowsPct, 50)
  close(green.clippedPct, 50)

  const blue = all.b
  assert.equal(blue.total, 2)
  assert.equal(blue.bins[1], 1) // 20 -> bin 1
  assert.equal(blue.bins[8], 1) // 128 -> bin 8
  close(blue.mean, (20 + 128) / 2)
  close(blue.shadowsPct, 50)
  close(blue.midtonesPct, 50)
  close(blue.clippedPct, 0)

  const luma = all.luma
  assert.equal(luma.total, 1) // NaN red skips the whole first pixel
  assert.equal(luma.bins[4], 1) // 69.4456 rounds to 69 -> bin 4
  close(luma.mean, 69)
})

test('buildChannelHistograms returns zeros for empty and invalid pixel buffers', () => {
  for (const channel of HISTOGRAM_CHANNELS) {
    const empty = buildChannelHistogram([], channel)
    assert.equal(empty.total, 0)
    assert.equal(empty.max, 0)
    assert.deepEqual(empty.bins, new Array(HISTOGRAM_BINS).fill(0))
    const short = buildChannelHistogram([255, 255], channel)
    assert.equal(short.total, 0)
  }
})

test('cycleHistogramChannel walks luma, red, green and blue with wrapping', () => {
  assert.deepEqual([...HISTOGRAM_CHANNELS], ['luma', 'r', 'g', 'b'])
  assert.equal(cycleHistogramChannel('luma'), 'r')
  assert.equal(cycleHistogramChannel('r'), 'g')
  assert.equal(cycleHistogramChannel('g'), 'b')
  assert.equal(cycleHistogramChannel('b'), 'luma')
  assert.equal(cycleHistogramChannel('luma', -1), 'b')
  assert.equal(cycleHistogramChannel('r', 2), 'b')
  assert.equal(cycleHistogramChannel('g', Number.NaN), 'b')
  assert.equal(cycleHistogramChannel('luma', 0), 'luma')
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
