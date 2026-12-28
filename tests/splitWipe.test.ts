import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  SPLIT_COARSE_STEP,
  SPLIT_DEFAULT,
  SPLIT_STEP,
  clampSplitPosition,
  nudgeSplitPosition,
  splitPositionFromPointer,
} from '../src/lib/splitWipe.ts'

test('clampSplitPosition keeps values inside 0..1', () => {
  assert.equal(clampSplitPosition(-0.4), 0)
  assert.equal(clampSplitPosition(0), 0)
  assert.equal(clampSplitPosition(0.35), 0.35)
  assert.equal(clampSplitPosition(1), 1)
  assert.equal(clampSplitPosition(3), 1)
})

test('clampSplitPosition falls back to the midpoint for non-finite input', () => {
  assert.equal(clampSplitPosition(Number.NaN), SPLIT_DEFAULT)
  assert.equal(clampSplitPosition(Number.POSITIVE_INFINITY), SPLIT_DEFAULT)
  assert.equal(clampSplitPosition(Number.NEGATIVE_INFINITY), SPLIT_DEFAULT)
})

test('splitPositionFromPointer maps clientX against the frame rect', () => {
  const rect = { left: 100, width: 400 }
  assert.equal(splitPositionFromPointer(100, rect), 0)
  assert.equal(splitPositionFromPointer(300, rect), 0.5)
  assert.equal(splitPositionFromPointer(500, rect), 1)
  assert.equal(splitPositionFromPointer(50, rect), 0)
  assert.equal(splitPositionFromPointer(900, rect), 1)
})

test('splitPositionFromPointer falls back safely for unusable rects', () => {
  assert.equal(splitPositionFromPointer(200, { left: 0, width: 0 }), SPLIT_DEFAULT)
  assert.equal(splitPositionFromPointer(200, { left: 0, width: -20 }), SPLIT_DEFAULT)
  assert.equal(splitPositionFromPointer(Number.NaN, { left: 0, width: 400 }), SPLIT_DEFAULT)
  assert.equal(splitPositionFromPointer(200, { left: Number.NaN, width: 400 }), SPLIT_DEFAULT)
})

test('nudgeSplitPosition steps and clamps keyboard movement', () => {
  assert.ok(Math.abs(nudgeSplitPosition(0.5, SPLIT_STEP) - 0.52) < 1e-9)
  assert.ok(Math.abs(nudgeSplitPosition(0.5, -SPLIT_STEP) - 0.48) < 1e-9)
  assert.equal(nudgeSplitPosition(0.99, SPLIT_STEP), 1)
  assert.equal(nudgeSplitPosition(0.01, -SPLIT_STEP), 0)
  assert.ok(Math.abs(nudgeSplitPosition(0.5, SPLIT_COARSE_STEP) - 0.6) < 1e-9)
  assert.ok(Math.abs(nudgeSplitPosition(Number.NaN, SPLIT_STEP) - 0.52) < 1e-9)
})
