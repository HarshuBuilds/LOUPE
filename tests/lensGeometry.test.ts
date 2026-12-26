import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clampLensToSource, sourceRectOf } from '../src/lib/lensGeometry.ts'
import type { Layout, LensState } from '../src/lib/types.ts'

const SPECIMEN = { w: 1400, h: 1000 }
const LAYOUT: Layout = { width: 900, height: 700, scale: 900 / 1400 }

function makeLens(overrides: Partial<LensState> = {}): LensState {
  return {
    id: 'lens-1',
    type: 'ela',
    x: 0.5,
    y: 0.5,
    radius: 100,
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

test('clampLensToSource leaves an in-bounds lens centre unchanged', () => {
  const lens = makeLens({ x: 0.5, y: 0.5 })
  assert.deepEqual(clampLensToSource(lens, SPECIMEN, LAYOUT), { x: 0.5, y: 0.5 })
})

test('clampLensToSource clamps a top-left overshoot to the source rect edge', () => {
  const lens = makeLens({ x: -1, y: -1 })
  const clamped = clampLensToSource(lens, SPECIMEN, LAYOUT)
  const src = sourceRectOf({ ...lens, ...clamped }, SPECIMEN, LAYOUT)
  assert.equal(src.x, 0)
  assert.equal(src.y, 0)
  assert.ok(clamped.x > 0 && clamped.x < 0.5)
  assert.ok(clamped.y > 0 && clamped.y < 0.5)
})

test('clampLensToSource clamps a bottom-right overshoot to the source rect edge', () => {
  const lens = makeLens({ x: 2, y: 2 })
  const clamped = clampLensToSource(lens, SPECIMEN, LAYOUT)
  const src = sourceRectOf({ ...lens, ...clamped }, SPECIMEN, LAYOUT)
  assert.ok(Math.abs(src.x + src.w - SPECIMEN.w) < 1e-6)
  assert.ok(Math.abs(src.y + src.h - SPECIMEN.h) < 1e-6)
  assert.ok(clamped.x > 0.5 && clamped.x < 1)
  assert.ok(clamped.y > 0.5 && clamped.y < 1)
})

test('clampLensToSource uses the small-layout fit floor', () => {
  const lens = makeLens({ x: -1, y: -1, radius: 100 })
  // Below 450 px the fit floor holds at 0.5 while the layout keeps shrinking.
  const layout: Layout = { width: 300, height: 300, scale: 300 / 1400 }
  const clamped = clampLensToSource(lens, SPECIMEN, layout)
  const expected = sourceRectOf({ ...lens, radius: lens.radius * 0.5 }, SPECIMEN, layout)
  assert.ok(Math.abs(clamped.x - expected.r / SPECIMEN.w) < 1e-9)
  assert.ok(Math.abs(clamped.y - expected.r / SPECIMEN.h) < 1e-9)
  // The floor keeps a wider edge margin than the full-size layout.
  const full = clampLensToSource(lens, SPECIMEN, LAYOUT)
  assert.ok(clamped.x > full.x)
  assert.ok(clamped.y > full.y)
})

test('clampLensToSource handles an oversized radius that fills the short edge', () => {
  const lens = makeLens({ x: 0.01, y: 0.99, radius: 1700 })
  const clamped = clampLensToSource(lens, SPECIMEN, LAYOUT)
  const src = sourceRectOf({ ...lens, ...clamped }, SPECIMEN, LAYOUT)
  assert.equal(src.r, SPECIMEN.h / 2)
  assert.equal(clamped.y, 0.5)
  assert.ok(clamped.x >= SPECIMEN.h / 2 / SPECIMEN.w)
  assert.ok(clamped.x <= 1 - SPECIMEN.h / 2 / SPECIMEN.w)
})

test('repeated nudge steps past an edge stay clamped inside the plate', () => {
  let lens = makeLens({ x: 0.98, y: 0.98, radius: 120 })
  for (let i = 0; i < 10; i++) {
    const next = clampLensToSource({ ...lens, x: lens.x + 0.04, y: lens.y + 0.04 }, SPECIMEN, LAYOUT)
    lens = { ...lens, ...next }
  }
  const src = sourceRectOf(lens, SPECIMEN, LAYOUT)
  assert.ok(src.x + src.w <= SPECIMEN.w + 1e-6)
  assert.ok(src.y + src.h <= SPECIMEN.h + 1e-6)
  assert.ok(lens.x < 1 && lens.y < 1)

  for (let i = 0; i < 10; i++) {
    const next = clampLensToSource({ ...lens, x: lens.x - 0.04, y: lens.y - 0.04 }, SPECIMEN, LAYOUT)
    lens = { ...lens, ...next }
  }
  const back = sourceRectOf(lens, SPECIMEN, LAYOUT)
  assert.ok(back.x >= -1e-6)
  assert.ok(back.y >= -1e-6)
})

test('clampLensToSource works for a portrait specimen', () => {
  const portrait = { w: 800, h: 1200 }
  const layout: Layout = { width: 600, height: 900, scale: 600 / 800 }
  const lens = makeLens({ x: 0.99, y: 0.01, radius: 180 })
  const clamped = clampLensToSource(lens, portrait, layout)
  const src = sourceRectOf({ ...lens, ...clamped }, portrait, layout)
  assert.ok(Math.abs(src.x + src.w - portrait.w) < 1e-6)
  assert.equal(src.y, 0)
})
