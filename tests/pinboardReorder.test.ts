import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PIN_ORDER_STORAGE_KEY,
  applyPinOrder,
  movePin,
  parsePinOrder,
  serializePinOrder,
  sortPins,
} from '../src/lib/pinboardSort.ts'
import type { PinMoveDirection } from '../src/lib/pinboardSort.ts'
import type { PinCard } from '../src/lib/types.ts'

function makePin(id: string, createdAt: number): PinCard {
  return {
    id,
    kind: 'report',
    lensType: 'ela',
    title: `REPORT ${id}`,
    subtitle: `${id}.jpg · Δ 1.0% · 22× · Q75`,
    createdAt,
    png: 'data:image/png;base64,AAAA',
    css: ':root {\n  --report-gain: 22;\n}',
    json: { kind: 'loupe.report', specimen: { name: `${id}.jpg` } },
  }
}

const ids = (pins: readonly PinCard[]) => pins.map((pin) => pin.id)

test('movePin swaps neighbours up and down without mutating input', () => {
  const pins = [makePin('a', 300), makePin('b', 200), makePin('c', 100)]
  const snapshot = ids(pins)

  const up = movePin(pins, 'b', 'up')
  assert.deepEqual(ids(up), ['b', 'a', 'c'])
  assert.notEqual(up, pins)
  assert.deepEqual(ids(pins), snapshot)

  const down = movePin(pins, 'b', 'down')
  assert.deepEqual(ids(down), ['a', 'c', 'b'])
  assert.notEqual(down, pins)
  assert.deepEqual(ids(pins), snapshot)
})

test('movePin returns an unchanged copy at edges and for unknown ids', () => {
  const pins = [makePin('a', 300), makePin('b', 200)]
  for (const moved of [
    movePin(pins, 'a', 'up'),
    movePin(pins, 'b', 'down'),
    movePin(pins, 'missing', 'up'),
    movePin(pins, 'missing', 'down'),
    movePin(pins, 'a', 'sideways' as PinMoveDirection),
    movePin([], 'a', 'up'),
  ]) {
    assert.notEqual(moved, pins)
  }
  assert.deepEqual(ids(movePin(pins, 'a', 'up')), ['a', 'b'])
  assert.deepEqual(ids(movePin(pins, 'b', 'down')), ['a', 'b'])
  assert.deepEqual(ids(movePin(pins, 'missing', 'up')), ['a', 'b'])
})

test('sortPins manual mode keeps input order and returns a new array', () => {
  const pins = [makePin('a', 100), makePin('b', 300), makePin('c', 200)]
  const manual = sortPins(pins, 'manual')
  assert.deepEqual(ids(manual), ['a', 'b', 'c'])
  assert.notEqual(manual, pins)
})

test('parsePinOrder rejects malformed storage and cleans valid lists', () => {
  assert.deepEqual(parsePinOrder(null), [])
  assert.deepEqual(parsePinOrder(''), [])
  assert.deepEqual(parsePinOrder('not json'), [])
  assert.deepEqual(parsePinOrder('{"order":["a"]}'), [])
  assert.deepEqual(parsePinOrder('"a"'), [])
  assert.deepEqual(parsePinOrder('["a", 3, "", null, "b", "a", "  "]'), ['a', 'b', '  '])
  assert.deepEqual(parsePinOrder('["c","a","b"]'), ['c', 'a', 'b'])
})

test('serializePinOrder drops blanks and duplicates and round-trips through parsePinOrder', () => {
  assert.equal(serializePinOrder(['b', 'a', 'b', '', 'a']), '["b","a"]')
  assert.equal(serializePinOrder([]), '[]')
  const order = ['pin-c', 'pin-a', 'pin-b']
  assert.deepEqual(parsePinOrder(serializePinOrder(order)), order)
})

test('applyPinOrder follows saved ids and keeps unplaced pins in input order ahead of them', () => {
  const pins = [makePin('a', 300), makePin('b', 200), makePin('c', 100)]
  assert.deepEqual(ids(applyPinOrder(pins, [])), ['a', 'b', 'c'])
  assert.deepEqual(ids(applyPinOrder(pins, ['c', 'a', 'b'])), ['c', 'a', 'b'])
  // Stale saved ids are ignored and duplicates keep the first rank.
  assert.deepEqual(ids(applyPinOrder(pins, ['missing', 'c', 'c', 'a'])), ['b', 'c', 'a'])
  // A new pin that is not in the saved order stays at the front.
  const withNew = [makePin('new', 400), ...pins]
  assert.deepEqual(ids(applyPinOrder(withNew, ['b', 'a', 'c'])), ['new', 'b', 'a', 'c'])
  // Applying an order with no known ids keeps the incoming order.
  assert.deepEqual(ids(applyPinOrder(pins, ['x', 'y'])), ['a', 'b', 'c'])
})

test('a move followed by saved-order application round-trips a custom order', () => {
  const newest = [makePin('a', 300), makePin('b', 200), makePin('c', 100)]
  const moved = movePin(sortPins(newest, 'newest'), 'c', 'up')
  assert.deepEqual(ids(moved), ['a', 'c', 'b'])
  const stored = serializePinOrder(ids(moved))
  assert.equal(PIN_ORDER_STORAGE_KEY, 'loupe.pin-order.v1')
  const restored = applyPinOrder(newest, parsePinOrder(stored))
  assert.deepEqual(ids(restored), ['a', 'c', 'b'])
})
