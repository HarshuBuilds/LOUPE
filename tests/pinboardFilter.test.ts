import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PIN_FILTERS,
  filterPins,
  pinFilterCounts,
  pinLensType,
  pinMatchesFilter,
} from '../src/lib/pinboardFilter.ts'
import type { PinCard } from '../src/lib/types.ts'

function makePin(overrides: Partial<PinCard> = {}): PinCard {
  return {
    id: 'pin-1',
    kind: 'report',
    title: 'ELA SNAPSHOT',
    subtitle: '01-camera-exif.jpg · Δ 4.2% · 22× · Q75',
    createdAt: 1700000000000,
    png: 'data:image/png;base64,AAAA',
    css: ':root {\n  --report-gain: 22;\n}',
    json: { kind: 'loupe.report', lens: { type: 'ela' } },
    ...overrides,
  }
}

test('pinboard filter options expose the expected labels', () => {
  assert.deepEqual(
    PIN_FILTERS.map((option) => [option.id, option.label]),
    [
      ['all', 'ALL'],
      ['ela', 'ELA'],
      ['chroma', 'CHROMATIC'],
      ['dither', 'DITHER'],
      ['sobel', 'EXIF'],
    ],
  )
})

test('pinLensType prefers the stored lens type', () => {
  assert.equal(pinLensType(makePin({ lensType: 'dither' })), 'dither')
  assert.equal(pinLensType(makePin({ lensType: 'sobel' })), 'sobel')
  assert.equal(pinLensType(makePin({ lensType: 'chroma' })), 'chroma')
})

test('pinLensType falls back to the JSON payload for older pins', () => {
  assert.equal(
    pinLensType(makePin({ kind: 'swatch', json: { kind: 'loupe.swatch' } })),
    'chroma',
  )
  assert.equal(
    pinLensType(makePin({ kind: 'report', json: { kind: 'loupe.report', lens: { type: 'sobel' } } })),
    'sobel',
  )
  assert.equal(
    pinLensType(makePin({ kind: 'report', json: { kind: 'loupe.report', lens: { type: 'dither' } } })),
    'dither',
  )
  assert.equal(pinLensType(makePin({ json: {} })), 'ela')
})

test('pinMatchesFilter treats ALL as a wildcard', () => {
  const pin = makePin({ lensType: 'sobel' })
  assert.equal(pinMatchesFilter(pin, 'all'), true)
  assert.equal(pinMatchesFilter(pin, 'sobel'), true)
  assert.equal(pinMatchesFilter(pin, 'ela'), false)
})

test('filterPins returns matching pins in order and does not mutate the input', () => {
  const pins = [
    makePin({ id: 'pin-1', lensType: 'ela' }),
    makePin({ id: 'pin-2', kind: 'swatch', lensType: 'chroma' }),
    makePin({ id: 'pin-3', lensType: 'dither' }),
    makePin({ id: 'pin-4', lensType: 'sobel' }),
  ]
  const snapshot = pins.map((pin) => pin.id)

  const all = filterPins(pins, 'all')
  assert.deepEqual(all.map((pin) => pin.id), snapshot)
  assert.notEqual(all, pins)
  assert.deepEqual(filterPins(pins, 'chroma').map((pin) => pin.id), ['pin-2'])
  assert.deepEqual(filterPins(pins, 'sobel').map((pin) => pin.id), ['pin-4'])
  assert.deepEqual(filterPins(pins, 'ela').map((pin) => pin.id), ['pin-1'])
  assert.deepEqual(filterPins(pins, 'dither').map((pin) => pin.id), ['pin-3'])
  assert.deepEqual(filterPins([], 'all'), [])
  assert.deepEqual(pins.map((pin) => pin.id), snapshot)
})

test('pinFilterCounts counts every lens type and the total', () => {
  const pins = [
    makePin({ id: 'pin-1', lensType: 'ela' }),
    makePin({ id: 'pin-2', kind: 'swatch', json: { kind: 'loupe.swatch' } }),
    makePin({ id: 'pin-3', lensType: 'sobel' }),
    makePin({ id: 'pin-4', lensType: 'chroma' }),
  ]
  assert.deepEqual(pinFilterCounts(pins), {
    all: 4,
    ela: 1,
    chroma: 2,
    dither: 0,
    sobel: 1,
  })
  assert.deepEqual(pinFilterCounts([]), {
    all: 0,
    ela: 0,
    chroma: 0,
    dither: 0,
    sobel: 0,
  })
})
