import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  filterPins,
  pinMatchesQuery,
  pinSearchText,
} from '../src/lib/pinboardFilter.ts'
import type { PinCard } from '../src/lib/types.ts'

function makePin(overrides: Partial<PinCard> = {}): PinCard {
  return {
    id: 'pin-1',
    kind: 'report',
    title: 'SPLICE FOUND',
    subtitle: '03-forensic-edit.jpg · Δ 6.4% · 22× · Q75',
    createdAt: 1700000000000,
    png: 'data:image/png;base64,AAAA',
    css: ':root {\n  --report-verdict: "SPLICE SIGNATURE DETECTED";\n}',
    json: {
      kind: 'loupe.report',
      specimen: { name: '03-forensic-edit.jpg' },
      lens: { type: 'ela' },
      verdict: { matched: true, label: 'SPLICE SIGNATURE DETECTED' },
    },
    ...overrides,
  }
}

function swatchPin(overrides: Partial<PinCard> = {}): PinCard {
  return makePin({
    id: 'pin-swap',
    kind: 'swatch',
    lensType: 'chroma',
    title: 'SWATCH #FF7A2F',
    subtitle: '02-color-study.jpg · 3.21:1 AA',
    css: ':root {\n  --swatch-1: #FF7A2F; /* 40% */\n}',
    json: {
      kind: 'loupe.swatch',
      specimen: '02-color-study.jpg',
      palette: [
        { hex: '#FF7A2F', share: 0.4 },
        { hex: '#1B2C3D', share: 0.25 },
      ],
      note: 'sunlit plate',
    },
    ...overrides,
  })
}

test('pinSearchText includes labels, specimen, verdict and hex values', () => {
  const report = makePin()
  const text = pinSearchText(report)
  assert.ok(text.includes('splice found'))
  assert.ok(text.includes('03-forensic-edit.jpg'))
  assert.ok(text.includes('splice signature detected'))

  const swatch = swatchPin()
  const swatchText = pinSearchText(swatch)
  assert.ok(swatchText.includes('#ff7a2f'))
  assert.ok(swatchText.includes('sunlit plate'))
  assert.ok(swatchText.includes('02-color-study.jpg'))
})

test('pinMatchesQuery matches specimen names, verdicts, hex and note text', () => {
  const report = makePin()
  const swatch = swatchPin()

  assert.equal(pinMatchesQuery(report, '03-forensic'), true)
  assert.equal(pinMatchesQuery(report, 'FORENSIC-EDIT.JPG'), true)
  assert.equal(pinMatchesQuery(report, 'splice signature'), true)
  assert.equal(pinMatchesQuery(report, '#ff7a2f'), false)

  assert.equal(pinMatchesQuery(swatch, '#ff7a2f'), true)
  assert.equal(pinMatchesQuery(swatch, 'sunlit'), true)
  assert.equal(pinMatchesQuery(swatch, '02-color-study'), true)
  assert.equal(pinMatchesQuery(swatch, 'splice'), false)
})

test('pinMatchesQuery treats blank queries as a wildcard and is case-insensitive', () => {
  const report = makePin()
  assert.equal(pinMatchesQuery(report, ''), true)
  assert.equal(pinMatchesQuery(report, '   '), true)
  assert.equal(pinMatchesQuery(report, 'q75 Δ'), true)
})

test('pinMatchesQuery requires every whitespace-separated term to match', () => {
  const report = makePin()
  assert.equal(pinMatchesQuery(report, '03-forensic splice'), true)
  assert.equal(pinMatchesQuery(report, '03-forensic dither'), false)
})

test('filterPins combines lens-type filtering with text search', () => {
  const ela = makePin({ id: 'pin-ela', lensType: 'ela' })
  const chroma = swatchPin({ id: 'pin-chroma' })
  const dither = makePin({
    id: 'pin-dither',
    lensType: 'dither',
    title: 'ELA SNAPSHOT',
    subtitle: '02-color-study.jpg · Δ 1.1% · 22× · Q75',
    css: ':root {\n  --report-verdict: "NO COMPRESSION ANOMALY";\n}',
    json: { kind: 'loupe.report', specimen: { name: '02-color-study.jpg' } },
  })
  const pins = [ela, chroma, dither]
  const snapshot = pins.map((pin) => pin.id)

  assert.deepEqual(
    filterPins(pins, 'all', 'splice').map((pin) => pin.id),
    ['pin-ela'],
  )
  assert.deepEqual(
    filterPins(pins, 'chroma', '#ff7a2f').map((pin) => pin.id),
    ['pin-chroma'],
  )
  assert.deepEqual(
    filterPins(pins, 'chroma', 'splice').map((pin) => pin.id),
    [],
  )
  assert.deepEqual(
    filterPins(pins, 'dither', '02-color-study').map((pin) => pin.id),
    ['pin-dither'],
  )
  assert.deepEqual(
    filterPins(pins, 'ela', '02-color-study').map((pin) => pin.id),
    [],
  )
  assert.deepEqual(
    filterPins(pins, 'all', '').map((pin) => pin.id),
    snapshot,
  )
  assert.notEqual(filterPins(pins, 'all'), pins)
  assert.deepEqual(pins.map((pin) => pin.id), snapshot)
})
