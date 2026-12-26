import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_ELA_QUALITY,
  ELA_QUALITY_PRESETS,
  MAX_ELA_QUALITY,
  MIN_ELA_QUALITY,
  clampElaQuality,
} from '../src/lib/elaQuality.ts'

test('ELA quality presets are ordered and inside the allowed range', () => {
  assert.deepEqual([...ELA_QUALITY_PRESETS], [75, 85, 92, 95])
  for (const preset of ELA_QUALITY_PRESETS) {
    assert.ok(preset >= MIN_ELA_QUALITY && preset <= MAX_ELA_QUALITY)
  }
  assert.equal(DEFAULT_ELA_QUALITY, 75)
})

test('clampElaQuality rounds and clamps to the supported range', () => {
  assert.equal(clampElaQuality(75), 75)
  assert.equal(clampElaQuality(85.4), 85)
  assert.equal(clampElaQuality(92.6), 93)
  assert.equal(clampElaQuality(0), MIN_ELA_QUALITY)
  assert.equal(clampElaQuality(-20), MIN_ELA_QUALITY)
  assert.equal(clampElaQuality(100), MAX_ELA_QUALITY)
  assert.equal(clampElaQuality(1000), MAX_ELA_QUALITY)
})

test('clampElaQuality falls back to the default for non-finite values', () => {
  assert.equal(clampElaQuality(Number.NaN), DEFAULT_ELA_QUALITY)
  assert.equal(clampElaQuality(Number.POSITIVE_INFINITY), DEFAULT_ELA_QUALITY)
  assert.equal(clampElaQuality(Number.NEGATIVE_INFINITY), DEFAULT_ELA_QUALITY)
})
