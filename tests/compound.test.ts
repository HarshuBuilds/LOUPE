import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  blendFor,
  circlePair,
  compoundChips,
  compoundLabel,
  isMagnifier,
  placeChrome,
} from '../src/lib/compound.ts'

test('circlePair reports no overlap for separated circles', () => {
  const pair = circlePair({ cx: 0, cy: 0, r: 10 }, { cx: 30, cy: 0, r: 10 })
  assert.equal(pair.hit, false)
  assert.equal(pair.depth, 0)
  assert.equal(pair.arcs, null)
  assert.equal(pair.d, 30)
})

test('circlePair measures overlap depth and midpoint', () => {
  const pair = circlePair({ cx: 0, cy: 0, r: 10 }, { cx: 10, cy: 0, r: 10 })
  assert.equal(pair.hit, true)
  assert.equal(pair.d, 10)
  assert.ok(pair.depth > 0 && pair.depth <= 1)
  assert.deepEqual(pair.mid, { x: 5, y: 0 })
  assert.ok(pair.arcs)
  assert.equal(pair.arcs.length, 2)
})

test('circlePair treats concentric circles as fully compounded', () => {
  const pair = circlePair({ cx: 5, cy: 5, r: 10 }, { cx: 5.2, cy: 5, r: 8 })
  assert.equal(pair.hit, true)
  assert.equal(pair.depth, 1)
  assert.equal(pair.arcs, null)
  assert.deepEqual(pair.mid, { x: 5, y: 5 })
})

test('blendFor uses hard-light only for dither over ELA', () => {
  assert.equal(blendFor('dither', 'ela'), 'hard-light')
  assert.equal(blendFor('ela', 'dither'), 'hard-light')
  assert.equal(blendFor('ela', 'sobel'), 'screen')
  assert.equal(blendFor('chroma', 'dither'), 'screen')
})

test('isMagnifier recognises only the chroma lens', () => {
  assert.equal(isMagnifier('chroma'), true)
  assert.equal(isMagnifier('ela'), false)
  assert.equal(isMagnifier('dither'), false)
  assert.equal(isMagnifier('sobel'), false)
})

test('compoundLabel never drops below a 2x stack', () => {
  assert.equal(compoundLabel(0), '2× STACK')
  assert.equal(compoundLabel(3), '3× STACK')
})

test('compoundChips gives one marker per stack', () => {
  const a = { cx: 100, cy: 100, r: 40 }
  const b = { cx: 130, cy: 100, r: 40 }
  const chips = compoundChips([{ key: 'a-b', ids: ['a', 'b'], a, b }])
  assert.equal(chips.length, 1)
  assert.equal(chips[0].label, '2× STACK')
  assert.equal(chips[0].key, 'a-b')

  const separate = compoundChips([
    { key: 'a-b', ids: ['a', 'b'], a, b: { cx: 400, cy: 100, r: 40 } },
  ])
  assert.equal(separate.length, 0)
})

test('placeChrome keeps the resting slots for a lone lens', () => {
  const layout = placeChrome([
    { id: 'one', circle: { cx: 100, cy: 100, r: 50 }, items: ['readout', 'action'] },
  ])
  assert.equal(layout.one.length, 2)
  assert.equal(layout.one[0].angle, 315)
  assert.equal(layout.one[0].radius, 76)
  assert.equal(layout.one[1].angle, 45)
})

test('placeChrome spreads slots for a three-lens stack', () => {
  const circle = { cx: 100, cy: 100, r: 50 }
  const layout = placeChrome([
    { id: 'a', circle, items: ['readout', 'action'] },
    { id: 'b', circle: { cx: 110, cy: 100, r: 50 }, items: ['readout', 'action'] },
    { id: 'c', circle: { cx: 120, cy: 100, r: 50 }, items: ['readout', 'action'] },
  ])
  const anchors = [...layout.a, ...layout.b, ...layout.c]
  assert.equal(anchors.length, 6)
  const angles = new Set(anchors.map((anchor) => anchor.angle.toFixed(3)))
  assert.equal(angles.size, 6)
  for (const anchor of anchors) assert.ok(anchor.radius >= 76)
})
