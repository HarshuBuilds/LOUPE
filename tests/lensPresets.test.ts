import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  LENS_PRESETS,
  activePresetId,
  lensPresetById,
  presetMatches,
  presetPatch,
} from '../src/lib/lensPresets.ts'
import type { LensState } from '../src/lib/types.ts'

function makeLens(overrides: Partial<LensState> = {}): LensState {
  return {
    id: 'lens-1',
    type: 'ela',
    x: 0.4,
    y: 0.46,
    radius: 112,
    gain: 22,
    elaQuality: 75,
    threshold: 128,
    dotScale: 2,
    mode: 'bayer',
    z: 1,
    rotation: 0,
    ...overrides,
  }
}

test('lens presets expose the named defaults, forensics, and print definitions', () => {
  assert.deepEqual(
    LENS_PRESETS.map((preset) => [preset.id, preset.label]),
    [
      ['default', 'Default'],
      ['high-contrast-forensics', 'High-Contrast Forensics'],
      ['print-dither', 'Print Dither'],
    ],
  )
  for (const preset of LENS_PRESETS) {
    assert.ok(preset.hint.length > 0)
    assert.ok(preset.values.gain >= 10 && preset.values.gain <= 40)
    assert.ok(preset.values.elaQuality >= 50 && preset.values.elaQuality <= 98)
    assert.ok(preset.values.threshold >= 0 && preset.values.threshold <= 255)
    assert.ok(preset.values.dotScale >= 1 && preset.values.dotScale <= 6)
  }
})

test('presetPatch maps preset values onto the matching lens parameters only', () => {
  const [defaults, forensics, printDither] = LENS_PRESETS
  assert.deepEqual(presetPatch(defaults, 'ela'), { gain: 22, elaQuality: 75 })
  assert.deepEqual(presetPatch(forensics, 'ela'), { gain: 36, elaQuality: 92 })
  assert.deepEqual(presetPatch(forensics, 'sobel'), { threshold: 160 })
  assert.deepEqual(presetPatch(printDither, 'dither'), {
    threshold: 96,
    dotScale: 4,
    mode: 'atkinson',
  })
  assert.deepEqual(presetPatch(printDither, 'chroma'), {})
})

test('activePresetId reports the matching preset and null for custom values', () => {
  assert.equal(activePresetId(makeLens(), 'ela'), 'default')
  assert.equal(activePresetId(makeLens({ type: 'dither' }), 'dither'), 'default')
  assert.equal(activePresetId(makeLens({ type: 'sobel' }), 'sobel'), 'default')
  assert.equal(activePresetId(makeLens({ gain: 36, elaQuality: 92 }), 'ela'), 'high-contrast-forensics')
  assert.equal(
    activePresetId(
      makeLens({ type: 'dither', threshold: 96, dotScale: 4, mode: 'atkinson' }),
      'dither',
    ),
    'print-dither',
  )
  assert.equal(activePresetId(makeLens({ type: 'sobel', threshold: 160 }), 'sobel'), 'high-contrast-forensics')
  assert.equal(activePresetId(makeLens({ gain: 30, elaQuality: 75 }), 'ela'), null)
  assert.equal(activePresetId(makeLens({ type: 'chroma' }), 'chroma'), null)
})

test('presetMatches rejects chroma and ignores unrelated parameters', () => {
  const [defaults, forensics] = LENS_PRESETS
  assert.equal(presetMatches(defaults, makeLens({ threshold: 7, dotScale: 6 }), 'ela'), true)
  assert.equal(presetMatches(defaults, makeLens({ gain: 23, elaQuality: 75 }), 'ela'), false)
  assert.equal(presetMatches(forensics, makeLens({ type: 'sobel', threshold: 160 }), 'sobel'), true)
  assert.equal(presetMatches(forensics, makeLens({ type: 'sobel', threshold: 128 }), 'sobel'), false)
  assert.equal(presetMatches(defaults, makeLens({ type: 'chroma' }), 'chroma'), false)
})

test('lensPresetById resolves known presets and ignores unknown ids', () => {
  assert.equal(lensPresetById('default')?.label, 'Default')
  assert.equal(lensPresetById('print-dither')?.values.mode, 'atkinson')
  assert.equal(lensPresetById('missing' as never), undefined)
})
