import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_SOBEL_THRESHOLD,
  MAX_SOBEL_THRESHOLD,
  MIN_SOBEL_THRESHOLD,
  SOBEL_PRESETS,
  clampSobelThreshold,
  sobelEdgeStrength,
  sobelPresetLabel,
  sobelPresetOf,
} from '../src/lib/sobelPresets.ts'

test('Sobel presets are ordered from soft to crisp inside the allowed range', () => {
  assert.deepEqual(
    SOBEL_PRESETS.map((preset) => preset.id),
    ['soft', 'standard', 'crisp'],
  )
  assert.deepEqual(
    SOBEL_PRESETS.map((preset) => preset.label),
    ['SOFT', 'STANDARD', 'CRISP'],
  )
  for (let i = 0; i < SOBEL_PRESETS.length; i++) {
    const threshold = SOBEL_PRESETS[i].threshold
    assert.ok(threshold >= MIN_SOBEL_THRESHOLD && threshold <= MAX_SOBEL_THRESHOLD)
    if (i > 0) assert.ok(threshold > SOBEL_PRESETS[i - 1].threshold)
  }
  assert.equal(DEFAULT_SOBEL_THRESHOLD, 128)
})

test('clampSobelThreshold rounds and clamps to the supported range', () => {
  assert.equal(clampSobelThreshold(128), 128)
  assert.equal(clampSobelThreshold(95.6), 96)
  assert.equal(clampSobelThreshold(-20), MIN_SOBEL_THRESHOLD)
  assert.equal(clampSobelThreshold(1000), MAX_SOBEL_THRESHOLD)
})

test('clampSobelThreshold falls back to the default for non-finite values', () => {
  assert.equal(clampSobelThreshold(Number.NaN), DEFAULT_SOBEL_THRESHOLD)
  assert.equal(clampSobelThreshold(Number.POSITIVE_INFINITY), DEFAULT_SOBEL_THRESHOLD)
  assert.equal(clampSobelThreshold(Number.NEGATIVE_INFINITY), DEFAULT_SOBEL_THRESHOLD)
})

test('sobelPresetOf and sobelPresetLabel resolve known presets only', () => {
  assert.equal(sobelPresetOf(96), 'soft')
  assert.equal(sobelPresetOf(128), 'standard')
  assert.equal(sobelPresetOf(160), 'crisp')
  assert.equal(sobelPresetOf(129), null)
  assert.equal(sobelPresetLabel(128), 'STANDARD')
  assert.equal(sobelPresetLabel(129), 'CUSTOM')
})

test('sobelEdgeStrength drops edges below the threshold and rescales the rest', () => {
  assert.equal(sobelEdgeStrength(0, 128), 0)
  assert.equal(sobelEdgeStrength(128, 128), 0)
  assert.equal(sobelEdgeStrength(100, 128), 0)
  assert.equal(sobelEdgeStrength(255, 128), 255)
  assert.ok(Math.abs(sobelEdgeStrength(200, 96) - (104 / 159) * 255) < 1e-9)
  assert.ok(sobelEdgeStrength(200, 96) > sobelEdgeStrength(200, 160))
  assert.equal(sobelEdgeStrength(255, 255), 0)
  assert.equal(sobelEdgeStrength(Number.NaN, 128), 0)
})
