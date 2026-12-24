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

/* ------------------------------------------------ geometry edges --- */

test('circlePair treats externally tangent circles as not overlapping', () => {
  const result = circlePair({ cx: 0, cy: 0, r: 10 }, { cx: 20, cy: 0, r: 10 })
  assert.equal(result.hit, false)
  assert.equal(result.depth, 0)
  assert.equal(result.arcs, null)
  assert.equal(result.d, 20)
})

test('circlePair treats identical circles as fully compounded without arcs', () => {
  const result = circlePair({ cx: 4, cy: 7, r: 10 }, { cx: 4, cy: 7, r: 10 })
  assert.equal(result.hit, true)
  assert.equal(result.depth, 1)
  assert.equal(result.arcs, null)
  assert.equal(result.d, 0)
  assert.deepEqual(result.mid, { x: 4, y: 7 })
})

test('circlePair treats nested circles as fully compounded around the inner lens', () => {
  const result = circlePair({ cx: 0, cy: 0, r: 20 }, { cx: 4, cy: 0, r: 5 })
  assert.equal(result.hit, true)
  assert.equal(result.depth, 1)
  assert.equal(result.arcs, null)
  assert.deepEqual(result.mid, { x: 4, y: 0 })
})

test('circlePair rejects zero-radius circles', () => {
  const cases = [
    [{ cx: 0, cy: 0, r: 0 }, { cx: 0, cy: 0, r: 0 }],
    [{ cx: 0, cy: 0, r: 0 }, { cx: 1, cy: 0, r: 10 }],
    [{ cx: 0, cy: 0, r: 10 }, { cx: 1, cy: 0, r: 0 }],
  ] as const
  for (const [a, b] of cases) {
    const result = circlePair(a, b)
    assert.equal(result.hit, false)
    assert.equal(result.depth, 0)
    assert.equal(result.arcs, null)
  }
})

test('circlePair handles unequal radii and negative coordinates', () => {
  const result = circlePair({ cx: -30, cy: -20, r: 20 }, { cx: -8, cy: -20, r: 5 })
  assert.equal(result.hit, true)
  assert.ok(Math.abs(result.d - 22) < 1e-12)
  assert.ok(Math.abs(result.depth - 0.3) < 1e-12)
  assert.ok(Math.abs(result.mid.x + 19) < 1e-12)
  assert.ok(Math.abs(result.mid.y + 20) < 1e-12)
  assert.ok(result.arcs)
  assert.equal(result.arcs.length, 2)
  for (const arc of result.arcs) {
    assert.ok(Number.isFinite(arc.start) && Number.isFinite(arc.end))
    assert.ok(arc.start <= arc.end)
  }
})

test('compoundChips merges a chain of overlapping pairs into one marker', () => {
  const a = { cx: 100, cy: 100, r: 40 }
  const b = { cx: 140, cy: 100, r: 40 }
  const c = { cx: 180, cy: 100, r: 40 }
  const chips = compoundChips([
    { key: 'a-b', ids: ['a', 'b'], a, b },
    { key: 'b-c', ids: ['b', 'c'], a: b, b: c },
  ])
  assert.equal(chips.length, 1)
  assert.equal(chips[0].label, '3× STACK')
  assert.equal(chips[0].key, 'cluster-a-b-c')
})

test('compoundChips ignores non-overlapping pairs and places tight pairs above the rim', () => {
  assert.deepEqual(compoundChips([]), [])
  assert.deepEqual(
    compoundChips([
      { key: 'a-b', ids: ['a', 'b'], a: { cx: 0, cy: 0, r: 10 }, b: { cx: 50, cy: 0, r: 10 } },
    ]),
    [],
  )

  const tight = compoundChips([
    {
      key: 'a-b',
      ids: ['a', 'b'],
      a: { cx: 100, cy: 100, r: 40 },
      b: { cx: 110, cy: 100, r: 40 },
    },
  ])
  assert.equal(tight.length, 1)
  assert.equal(tight[0].x, 105)
  assert.equal(tight[0].y, 42)

  const sideBySide = compoundChips([
    {
      key: 'a-b',
      ids: ['a', 'b'],
      a: { cx: 100, cy: 100, r: 40 },
      b: { cx: 140, cy: 100, r: 40 },
    },
  ])
  assert.equal(sideBySide.length, 1)
  assert.equal(sideBySide[0].x, 120)
  assert.equal(sideBySide[0].y, 100)
})

test('placeChrome handles no lenses, isolated lenses and four-lens rings', () => {
  assert.deepEqual(placeChrome([]), {})

  const circle = { cx: 100, cy: 100, r: 50 }
  const mixed = placeChrome([
    { id: 'a', circle, items: ['readout', 'action'] },
    { id: 'b', circle: { cx: 130, cy: 100, r: 50 }, items: ['readout', 'action'] },
    { id: 'c', circle: { cx: 400, cy: 100, r: 50 }, items: ['readout', 'action', 'close', 'stepper', 'mode'] },
  ])
  assert.equal(mixed.c.length, 5)
  assert.equal(mixed.c[0].angle, 315)
  assert.equal(mixed.c[0].radius, 76)
  assert.equal(mixed.a.length, 2)
  assert.equal(mixed.b.length, 2)
  for (const anchor of [...mixed.a, ...mixed.b]) {
    assert.ok(Number.isFinite(anchor.angle) && Number.isFinite(anchor.radius))
    assert.ok(anchor.radius >= 76)
  }

  const stack = placeChrome([
    { id: 'a', circle, items: ['readout', 'action'] },
    { id: 'b', circle: { cx: 110, cy: 100, r: 50 }, items: ['readout', 'action'] },
    { id: 'c', circle: { cx: 120, cy: 100, r: 50 }, items: ['readout', 'action'] },
    { id: 'd', circle: { cx: 130, cy: 100, r: 50 }, items: ['readout', 'action'] },
  ])
  const ring = [...stack.a, ...stack.b, ...stack.c, ...stack.d]
  assert.equal(ring.length, 8)
  const angles = new Set(ring.map((anchor) => anchor.angle.toFixed(3)))
  assert.equal(angles.size, 8)
  for (const anchor of ring) {
    assert.ok(anchor.radius >= 76)
    assert.ok(anchor.angle >= 0 && anchor.angle < 360)
  }
})
