import { test } from 'node:test'
import assert from 'node:assert/strict'
import { importPinboardBundle } from '../src/lib/pinboardImport.ts'
import { buildPinboardBundle } from '../src/lib/pinboardExport.ts'
import type { PinCard } from '../src/lib/types.ts'

function makePin(overrides: Partial<PinCard> = {}): PinCard {
  return {
    id: 'pin-1',
    kind: 'report',
    lensType: 'ela',
    title: 'SPLICE FOUND',
    subtitle: '03-forensic-edit.jpg · Δ 6.4% · 22× · Q75',
    createdAt: 1700000000000,
    png: 'data:image/png;base64,AAAA',
    css: ':root {\n  --report-gain: 22;\n}',
    json: {
      kind: 'loupe.report',
      specimen: { name: '03-forensic-edit.jpg' },
      lens: { type: 'ela' },
    },
    ...overrides,
  }
}

function swatchPin(overrides: Partial<PinCard> = {}): PinCard {
  return makePin({
    id: 'pin-swatch',
    kind: 'swatch',
    lensType: 'chroma',
    title: 'SWATCH #FF4F00',
    subtitle: '02-color-study.jpg · 4.50:1 AA',
    css: ':root {\n  --swatch-1: #FF4F00;\n}',
    json: {
      kind: 'loupe.swatch',
      specimen: '02-color-study.jpg',
      palette: [{ hex: '#FF4F00', share: 0.4 }],
    },
    ...overrides,
  })
}

function jsonBundle(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    schema: 'loupe.pinboard.v1',
    kind: 'loupe.pinboard',
    exportedAt: '2026-12-28T00:00:00.000Z',
    count: 0,
    pins: [],
    ...overrides,
  })
}

test('importPinboardBundle reloads a valid exported bundle', () => {
  const pins = [makePin(), swatchPin()]
  const bundle = buildPinboardBundle(pins, '2026-12-28T00:00:00.000Z')
  const result = importPinboardBundle(JSON.stringify(bundle))

  assert.equal(result.ok, true)
  assert.equal(result.error, undefined)
  assert.equal(result.duplicates, 0)
  assert.equal(result.skipped, 0)
  assert.equal(result.pins.length, 2)

  const [report, swatch] = result.pins
  assert.equal(report.id, 'pin-1')
  assert.equal(report.kind, 'report')
  assert.equal(report.title, 'SPLICE FOUND')
  assert.equal(report.subtitle, pins[0].subtitle)
  assert.equal(report.createdAt, 1700000000000)
  assert.equal(report.css, pins[0].css)
  assert.deepEqual(report.json, pins[0].json)
  assert.equal(report.png, '')
  assert.equal(report.lensType, 'ela')

  assert.equal(swatch.kind, 'swatch')
  assert.equal(swatch.lensType, 'chroma')
  assert.equal(swatch.png, '')
})

test('importPinboardBundle rejects malformed JSON and non-object payloads', () => {
  const malformed = importPinboardBundle('{"schema": "loupe.pinboard.v1",')
  assert.equal(malformed.ok, false)
  assert.equal(malformed.error, 'MALFORMED JSON')
  assert.deepEqual(malformed.pins, [])

  const array = importPinboardBundle('[]')
  assert.equal(array.ok, false)
  assert.match(array.error ?? '', /NOT A JSON OBJECT/)

  const empty = importPinboardBundle('')
  assert.equal(empty.ok, false)
  assert.equal(empty.error, 'MALFORMED JSON')
})

test('importPinboardBundle rejects invalid schema and version', () => {
  const wrongSchema = importPinboardBundle(jsonBundle({ schema: 'loupe.pinboard.v2' }))
  assert.equal(wrongSchema.ok, false)
  assert.match(wrongSchema.error ?? '', /UNSUPPORTED BUNDLE/)
  assert.match(wrongSchema.error ?? '', /loupe\.pinboard\.v1/)

  const wrongKind = importPinboardBundle(jsonBundle({ kind: 'loupe.report' }))
  assert.equal(wrongKind.ok, false)
  assert.match(wrongKind.error ?? '', /UNSUPPORTED BUNDLE/)

  const missingPins = importPinboardBundle(
    JSON.stringify({
      schema: 'loupe.pinboard.v1',
      kind: 'loupe.pinboard',
      exportedAt: '2026-12-28T00:00:00.000Z',
      count: 0,
    }),
  )
  assert.equal(missingPins.ok, false)
  assert.match(missingPins.error ?? '', /PIN LIST MISSING/)

  const badCount = importPinboardBundle(
    JSON.stringify({
      schema: 'loupe.pinboard.v1',
      kind: 'loupe.pinboard',
      exportedAt: '2026-12-28T00:00:00.000Z',
      count: 2,
      pins: [buildPinboardBundle([makePin()]).pins[0]],
    }),
  )
  assert.equal(badCount.ok, false)
  assert.match(badCount.error ?? '', /CARD COUNT MISMATCH/)

  const missingTimestamp = importPinboardBundle(
    JSON.stringify({ schema: 'loupe.pinboard.v1', kind: 'loupe.pinboard', count: 0, pins: [] }),
  )
  assert.equal(missingTimestamp.ok, false)
  assert.match(missingTimestamp.error ?? '', /EXPORT TIMESTAMP/)
})

test('importPinboardBundle skips duplicate IDs inside the bundle and against existing pins', () => {
  const exported = buildPinboardBundle([makePin(), makePin({ title: 'REPEAT' })]).pins
  const raw = jsonBundle({ count: exported.length, pins: exported })
  const internal = importPinboardBundle(raw)
  assert.equal(internal.ok, true)
  assert.equal(internal.pins.length, 1)
  assert.equal(internal.pins[0].title, 'SPLICE FOUND')
  assert.equal(internal.duplicates, 1)
  assert.equal(internal.skipped, 0)

  const existing = [makePin({ id: 'pin-1' })]
  const mixedBundle = buildPinboardBundle([
    makePin({ id: 'pin-1' }),
    makePin({ id: 'pin-2', title: 'FRESH CARD' }),
  ])
  const againstExisting = importPinboardBundle(JSON.stringify(mixedBundle), existing)
  assert.equal(againstExisting.ok, true)
  assert.equal(againstExisting.pins.length, 1)
  assert.equal(againstExisting.pins[0].id, 'pin-2')
  assert.equal(againstExisting.pins[0].title, 'FRESH CARD')
  assert.equal(againstExisting.duplicates, 1)
  assert.equal(againstExisting.skipped, 0)
})

test('importPinboardBundle skips corrupt entries while keeping valid cards', () => {
  const valid = buildPinboardBundle([makePin()]).pins[0]
  const entries: unknown[] = [
    valid,
    null,
    'not-a-card',
    { ...valid, id: 'pin-no-title', title: '' },
    { ...valid, id: 'pin-bad-kind', kind: 'png' },
    { ...valid, id: 'pin-bad-time', createdAt: 'yesterday' },
    { ...valid, id: 'pin-bad-json', json: [] },
    { ...valid, id: 'pin-no-css', css: 42 },
  ]
  const result = importPinboardBundle(jsonBundle({ count: entries.length, pins: entries }))

  assert.equal(result.ok, true)
  assert.equal(result.pins.length, 1)
  assert.equal(result.pins[0].id, 'pin-1')
  assert.equal(result.duplicates, 0)
  assert.equal(result.skipped, entries.length - 1)
})

test('importPinboardBundle preserves optional fingerprints and stays backwards-compatible', () => {
  const print = '0123456789abcdef'
  const pins = [
    makePin({ fingerprint: print }),
    makePin({ id: 'pin-2', title: 'NO PRINT' }),
  ]
  const bundle = buildPinboardBundle(pins, '2026-12-28T00:00:00.000Z')
  assert.equal(bundle.pins[0].fingerprint, print)
  assert.equal('fingerprint' in bundle.pins[1], false)

  const restored = importPinboardBundle(JSON.stringify(bundle))
  assert.equal(restored.ok, true)
  assert.equal(restored.pins.length, 2)
  assert.equal(restored.pins[0].fingerprint, print)
  assert.equal('fingerprint' in restored.pins[1], false)

  // Bundles exported before fingerprints existed still import unchanged.
  const legacy = jsonBundle({
    count: 1,
    pins: [
      {
        id: 'legacy-1',
        kind: 'report',
        title: 'LEGACY CARD',
        subtitle: '01-camera-exif.jpg',
        createdAt: 1700000000000,
        css: ':root {\n}',
        json: { kind: 'loupe.report' },
      },
    ],
  })
  const legacyResult = importPinboardBundle(legacy)
  assert.equal(legacyResult.ok, true)
  assert.equal(legacyResult.pins.length, 1)
  assert.equal('fingerprint' in legacyResult.pins[0], false)

  const invalid = importPinboardBundle(
    jsonBundle({
      count: 1,
      pins: [{ ...bundle.pins[0], id: 'bad-print', fingerprint: 'NOT HEX!' }],
    }),
  )
  assert.equal(invalid.ok, true)
  assert.equal(invalid.pins.length, 1)
  assert.equal('fingerprint' in invalid.pins[0], false)
})

test('importPinboardBundle reports every entry skipped when all are corrupt', () => {
  const result = importPinboardBundle(
    jsonBundle({ count: 2, pins: [{ id: 'broken' }, { id: 'also-broken', kind: 'report' }] }),
  )
  assert.equal(result.ok, true)
  assert.deepEqual(result.pins, [])
  assert.equal(result.duplicates, 0)
  assert.equal(result.skipped, 2)
})
