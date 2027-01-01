import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PIN_SORTS, pinSpecimenName, sortPins } from '../src/lib/pinboardSort.ts'
import type { PinCard } from '../src/lib/types.ts'

function makePin(overrides: Partial<PinCard> = {}): PinCard {
  return {
    id: 'pin-1',
    kind: 'report',
    lensType: 'ela',
    title: 'ELA SNAPSHOT',
    subtitle: '01-camera-exif.jpg · Δ 4.2% · 22× · Q75',
    createdAt: 1700000000000,
    png: 'data:image/png;base64,AAAA',
    css: ':root {\n  --report-gain: 22;\n}',
    json: { kind: 'loupe.report', specimen: { name: '01-camera-exif.jpg' } },
    ...overrides,
  }
}

test('pinboard sort options expose the expected labels', () => {
  assert.deepEqual(
    PIN_SORTS.map((option) => [option.id, option.label]),
    [
      ['newest', 'NEWEST'],
      ['oldest', 'OLDEST'],
      ['specimen', 'SPECIMEN'],
      ['lens', 'LENS'],
      ['manual', 'MANUAL'],
    ],
  )
})

test('pinSpecimenName reads string, object, and subtitle specimen labels', () => {
  assert.equal(
    pinSpecimenName(makePin({ json: { specimen: '02-color-study.jpg' } })),
    '02-color-study.jpg',
  )
  assert.equal(
    pinSpecimenName(makePin({ json: { specimen: { name: '03-forensic-edit.jpg' } } })),
    '03-forensic-edit.jpg',
  )
  assert.equal(
    pinSpecimenName(makePin({ json: {}, subtitle: 'fallback.jpg · 3.2:1 AA' })),
    'fallback.jpg',
  )
})

test('sortPins orders by newest and oldest without mutating input', () => {
  const pins = [
    makePin({ id: 'pin-a', createdAt: 100 }),
    makePin({ id: 'pin-c', createdAt: 300 }),
    makePin({ id: 'pin-b', createdAt: 200 }),
  ]
  const snapshot = pins.map((pin) => pin.id)

  assert.deepEqual(sortPins(pins, 'newest').map((pin) => pin.id), ['pin-c', 'pin-b', 'pin-a'])
  assert.deepEqual(sortPins(pins, 'oldest').map((pin) => pin.id), ['pin-a', 'pin-b', 'pin-c'])
  assert.notEqual(sortPins(pins, 'newest'), pins)
  assert.deepEqual(pins.map((pin) => pin.id), snapshot)
})

test('sortPins orders by specimen name with newest tie-break', () => {
  const pins = [
    makePin({ id: 'pin-2', createdAt: 200, json: { specimen: { name: '02-color-study.jpg' } } }),
    makePin({ id: 'pin-1', createdAt: 100, json: { specimen: '01-camera-exif.jpg' } }),
    makePin({ id: 'pin-3a', createdAt: 300, json: { specimen: '02-color-study.jpg' } }),
    makePin({ id: 'pin-3b', createdAt: 150, json: {}, subtitle: '02-color-study.jpg · other' }),
  ]
  assert.deepEqual(
    sortPins(pins, 'specimen').map((pin) => pin.id),
    ['pin-1', 'pin-3a', 'pin-2', 'pin-3b'],
  )
})

test('sortPins orders by lens type then newest within a lens', () => {
  const pins = [
    makePin({ id: 'pin-sobel', lensType: 'sobel', createdAt: 400 }),
    makePin({ id: 'pin-chroma', kind: 'swatch', lensType: 'chroma', createdAt: 300 }),
    makePin({ id: 'pin-ela-old', lensType: 'ela', createdAt: 100 }),
    makePin({ id: 'pin-dither', lensType: 'dither', createdAt: 350 }),
    makePin({ id: 'pin-ela-new', lensType: 'ela', createdAt: 200 }),
  ]
  assert.deepEqual(
    sortPins(pins, 'lens').map((pin) => pin.id),
    ['pin-ela-new', 'pin-ela-old', 'pin-chroma', 'pin-dither', 'pin-sobel'],
  )
})
