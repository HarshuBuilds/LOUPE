import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildLabTelemetry,
  formatDimensionChain,
  formatMs,
  formatProcessingTimes,
} from '../src/lib/telemetry.ts'

test('formatDimensionChain shows source to working canvas in px', () => {
  assert.equal(formatDimensionChain(4000, 3000, 1400, 1050), '4000×3000 → 1400×1050 px')
  assert.equal(formatDimensionChain(800, 600, 800, 600), '800×600 → 800×600 px')
  assert.equal(formatDimensionChain(4000.4, 3000.6, 1399.5, 1050), '4000×3001 → 1400×1050 px')
})

test('formatDimensionChain returns a dash for invalid dimensions', () => {
  assert.equal(formatDimensionChain(0, 3000, 1400, 1050), '—')
  assert.equal(formatDimensionChain(4000, -1, 1400, 1050), '—')
  assert.equal(formatDimensionChain(4000, 3000, Number.NaN, 1050), '—')
  assert.equal(formatDimensionChain(4000, 3000, 1400, Number.POSITIVE_INFINITY), '—')
})

test('formatMs formats millisecond values compactly', () => {
  assert.equal(formatMs(0), '0 ms')
  assert.equal(formatMs(4.26), '4.3 ms')
  assert.equal(formatMs(12.34), '12.3 ms')
  assert.equal(formatMs(99.99), '100 ms')
  assert.equal(formatMs(146.4), '146 ms')
  assert.equal(formatMs(1000), '1000 ms')
})

test('formatMs returns a dash for missing or invalid timings', () => {
  assert.equal(formatMs(null), '—')
  assert.equal(formatMs(undefined), '—')
  assert.equal(formatMs(-5), '—')
  assert.equal(formatMs(Number.NaN), '—')
  assert.equal(formatMs(Number.POSITIVE_INFINITY), '—')
})

test('formatProcessingTimes labels decode and ELA times', () => {
  assert.equal(formatProcessingTimes(82.4, 146.2), 'DECODE 82.4 ms · ELA 146 ms')
  assert.equal(formatProcessingTimes(82, null), 'DECODE 82 ms · ELA —')
  assert.equal(formatProcessingTimes(undefined, 35.6), 'DECODE — · ELA 35.6 ms')
  assert.equal(formatProcessingTimes(), 'DECODE — · ELA —')
})

test('buildLabTelemetry assembles dimensions and processing readouts', () => {
  const readout = buildLabTelemetry({
    nativeWidth: 4000,
    nativeHeight: 3000,
    workingWidth: 1400,
    workingHeight: 1050,
    decodeMs: 64.2,
    elaMs: 128.7,
  })
  assert.equal(readout.dimensions, '4000×3000 → 1400×1050 px')
  assert.equal(readout.processing, 'DECODE 64.2 ms · ELA 129 ms')

  const pending = buildLabTelemetry({
    nativeWidth: 1200,
    nativeHeight: 900,
    workingWidth: 1200,
    workingHeight: 900,
    decodeMs: 12,
  })
  assert.equal(pending.dimensions, '1200×900 → 1200×900 px')
  assert.equal(pending.processing, 'DECODE 12 ms · ELA —')
})
