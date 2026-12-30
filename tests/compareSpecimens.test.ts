import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  companionCandidates,
  pixelAtSample,
  resolveCompanionId,
  samplePointFromPointer,
} from '../src/lib/compareSpecimens.ts'

const specimens = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

test('companionCandidates lists every specimen except the active one', () => {
  assert.deepEqual(
    companionCandidates(specimens, 'b').map((specimen) => specimen.id),
    ['a', 'c'],
  )
  assert.deepEqual(
    companionCandidates(specimens, 'missing').map((specimen) => specimen.id),
    ['a', 'b', 'c'],
  )
  assert.deepEqual(companionCandidates(specimens, null).length, 3)
})

test('resolveCompanionId keeps a valid requested companion', () => {
  assert.equal(resolveCompanionId(specimens, 'a', 'c'), 'c')
  assert.equal(resolveCompanionId(specimens, 'a', 'b'), 'b')
})

test('resolveCompanionId falls back to the next specimen and wraps around', () => {
  assert.equal(resolveCompanionId(specimens, 'a'), 'b')
  assert.equal(resolveCompanionId(specimens, 'b'), 'c')
  assert.equal(resolveCompanionId(specimens, 'c'), 'a')
})

test('resolveCompanionId rejects the active or unknown companion and falls back', () => {
  assert.equal(resolveCompanionId(specimens, 'a', 'a'), 'b')
  assert.equal(resolveCompanionId(specimens, 'b', 'b'), 'c')
  assert.equal(resolveCompanionId(specimens, 'c', 'missing'), 'a')
  assert.equal(resolveCompanionId(specimens, 'b', null), 'c')
  assert.equal(resolveCompanionId(specimens, 'missing', 'b'), 'b')
  assert.equal(resolveCompanionId(specimens, 'missing'), 'a')
})

test('resolveCompanionId returns null when there is no other specimen', () => {
  assert.equal(resolveCompanionId([], 'a'), null)
  assert.equal(resolveCompanionId([{ id: 'only' }], 'only'), null)
  assert.equal(resolveCompanionId([{ id: 'only' }], 'only', 'only'), null)
  assert.equal(resolveCompanionId([{ id: 'only' }], 'other'), 'only')
})

test('samplePointFromPointer maps and clamps a pointer onto normalised plate coordinates', () => {
  const rect = { left: 100, top: 50, width: 400, height: 200 }
  assert.deepEqual(samplePointFromPointer(100, 50, rect), { x: 0, y: 0 })
  assert.deepEqual(samplePointFromPointer(300, 150, rect), { x: 0.5, y: 0.5 })
  assert.deepEqual(samplePointFromPointer(500, 250, rect), { x: 1, y: 1 })
  assert.deepEqual(samplePointFromPointer(0, 0, rect), { x: 0, y: 0 })
  assert.deepEqual(samplePointFromPointer(900, 900, rect), { x: 1, y: 1 })
})

test('samplePointFromPointer rejects unusable or non-finite geometry', () => {
  const rect = { left: 0, top: 0, width: 400, height: 200 }
  assert.equal(samplePointFromPointer(Number.NaN, 100, rect), null)
  assert.equal(samplePointFromPointer(100, Number.POSITIVE_INFINITY, rect), null)
  assert.equal(samplePointFromPointer(100, 100, { left: 0, top: 0, width: 0, height: 200 }), null)
  assert.equal(samplePointFromPointer(100, 100, { left: 0, top: 0, width: 400, height: -1 }), null)
  assert.equal(samplePointFromPointer(100, 100, { left: Number.NaN, top: 0, width: 400, height: 200 }), null)
})

test('pixelAtSample maps one sample point onto working and native pixels', () => {
  const specimen = { w: 1001, h: 501, nativeWidth: 2001, nativeHeight: 1001 }
  assert.deepEqual(pixelAtSample({ x: 0.5, y: 0.5 }, specimen), {
    x: 500,
    y: 250,
    nativeX: 1000,
    nativeY: 500,
  })
  assert.deepEqual(pixelAtSample({ x: 0, y: 0 }, specimen), {
    x: 0,
    y: 0,
    nativeX: 0,
    nativeY: 0,
  })
  assert.deepEqual(pixelAtSample({ x: 2, y: -1 }, specimen), {
    x: 1000,
    y: 0,
    nativeX: 2000,
    nativeY: 0,
  })
})

test('pixelAtSample returns null for a missing or invalid sample point', () => {
  const specimen = { w: 100, h: 100, nativeWidth: 200, nativeHeight: 200 }
  assert.equal(pixelAtSample(null, specimen), null)
  assert.equal(pixelAtSample({ x: Number.NaN, y: 0.5 }, specimen), null)
  assert.equal(pixelAtSample({ x: 0.5, y: Number.NaN }, specimen), null)
})
