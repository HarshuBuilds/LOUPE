import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ELA_ANOMALY_MAX_REGIONS,
  findElaAnomalyRegions,
  formatElaAnomalyReadout,
  formatElaAnomalyRegion,
} from '../src/lib/elaAnomaly.ts'

test('formatElaAnomalyRegion prints normalized position, box, delta and ratio', () => {
  const region = {
    x: 0.25,
    y: 0.4,
    width: 0.25,
    height: 0.1,
    deltaPct: 6.24,
    ratio: 2.5,
  }
  assert.equal(
    formatElaAnomalyRegion(region),
    'X 38% Y 45% · BOX 25%×10% · Δ 6.2% · 2.50×',
  )
  assert.equal(
    formatElaAnomalyRegion(region, 1),
    'R1 X 38% Y 45% · BOX 25%×10% · Δ 6.2% · 2.50×',
  )
  assert.equal(formatElaAnomalyRegion(region), formatElaAnomalyRegion(region))
})

test('formatElaAnomalyRegion clamps invalid values into readable bounds', () => {
  assert.equal(
    formatElaAnomalyRegion({ x: -1, y: 2, width: 0, height: 3, deltaPct: -4, ratio: -2 }, 2),
    'R2 X 0% Y 100% · BOX 1%×100% · Δ 0.0% · 0.00×',
  )
  assert.equal(
    formatElaAnomalyRegion({
      x: 1,
      y: 1,
      width: 1,
      height: 1,
      deltaPct: Number.NaN,
      ratio: Number.POSITIVE_INFINITY,
    }),
    'X 100% Y 100% · BOX 100%×100% · Δ 0.0% · 0.00×',
  )
})

test('formatElaAnomalyReadout ranks regions in order and respects the limit', () => {
  const regions = [
    { x: 0, y: 0, width: 0.5, height: 0.5, deltaPct: 8, ratio: 3 },
    { x: 0, y: 0, width: 0.25, height: 0.25, deltaPct: 4, ratio: 2 },
    { x: 0, y: 0, width: 0.1, height: 0.1, deltaPct: 1, ratio: 1.1 },
  ]
  assert.deepEqual(formatElaAnomalyReadout(regions), [
    'R1 X 25% Y 25% · BOX 50%×50% · Δ 8.0% · 3.00×',
    'R2 X 13% Y 13% · BOX 25%×25% · Δ 4.0% · 2.00×',
  ])
  assert.deepEqual(formatElaAnomalyReadout(regions, 1), [
    'R1 X 25% Y 25% · BOX 50%×50% · Δ 8.0% · 3.00×',
  ])
  assert.deepEqual(formatElaAnomalyReadout(regions, 0), [])
  assert.deepEqual(formatElaAnomalyReadout([]), [])
})

test('findElaAnomalyRegions locates a hot cell with normalized bounds and delta score', () => {
  const w = 24
  const h = 24
  const raw = new Uint8Array(w * h * 3)
  for (let y = 16; y < 24; y++) {
    for (let x = 16; x < 24; x++) {
      const i = (y * w + x) * 3
      raw[i] = 255
      raw[i + 1] = 255
      raw[i + 2] = 255
    }
  }
  const regions = findElaAnomalyRegions(raw, w, h, 1)
  assert.equal(regions.length, 1)
  const [region] = regions
  assert.ok(Math.abs(region.x - 2 / 3) < 1e-9)
  assert.ok(Math.abs(region.y - 2 / 3) < 1e-9)
  assert.ok(Math.abs(region.width - 1 / 3) < 1e-9)
  assert.ok(Math.abs(region.height - 1 / 3) < 1e-9)
  assert.equal(region.deltaPct, 100)
  assert.equal(region.ratio, 255)
})

test('findElaAnomalyRegions picks separated hot cells and is deterministic', () => {
  const w = 32
  const h = 32
  const raw = new Uint8Array(w * h * 3)
  // One hot patch top-left, a weaker hot patch bottom-right, plus background noise.
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) raw[(y * w + x) * 3] = 240
  }
  for (let y = 24; y < 32; y++) {
    for (let x = 24; x < 32; x++) raw[(y * w + x) * 3 + 1] = 100
  }
  for (let p = 0; p < w * h; p++) raw[p * 3 + 2] = 4

  const first = findElaAnomalyRegions(raw, w, h)
  const second = findElaAnomalyRegions(raw, w, h)
  assert.deepEqual(first, second)
  assert.equal(first.length, ELA_ANOMALY_MAX_REGIONS)
  assert.ok(first[0].ratio >= first[1].ratio)
  for (const region of first) {
    assert.ok(region.x >= 0 && region.x <= 1)
    assert.ok(region.y >= 0 && region.y <= 1)
    assert.ok(region.width > 0 && region.x + region.width <= 1 + 1e-9)
    assert.ok(region.height > 0 && region.y + region.height <= 1 + 1e-9)
    assert.ok(region.deltaPct >= 0 && region.deltaPct <= 100)
    assert.ok(region.ratio > 0)
  }
  assert.ok(Math.hypot(first[0].x - first[1].x, first[0].y - first[1].y) > 0.1)
})

test('findElaAnomalyRegions returns no regions for unusable input', () => {
  assert.deepEqual(findElaAnomalyRegions(new Uint8Array(0), 10, 10), [])
  assert.deepEqual(findElaAnomalyRegions(new Uint8Array(300), 0, 10), [])
  assert.deepEqual(findElaAnomalyRegions(new Uint8Array(300), 10, -4), [])
  assert.deepEqual(findElaAnomalyRegions(new Uint8Array(300), 10, 10, 0), [])
  assert.deepEqual(findElaAnomalyRegions(new Uint8Array(2), 10, 10), [])
})
