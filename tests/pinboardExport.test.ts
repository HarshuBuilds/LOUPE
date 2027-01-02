import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildConsolidatedCss, buildPinboardBundle } from '../src/lib/pinboardExport.ts'
import type { PinCard } from '../src/lib/types.ts'

function makePin(overrides: Partial<PinCard> = {}): PinCard {
  return {
    id: 'pin-1',
    kind: 'swatch',
    title: 'SWATCH #FF4F00',
    subtitle: '01-camera-exif.jpg · 4.50:1 AA',
    createdAt: 1700000000000,
    png: 'data:image/png;base64,AAAA',
    css: ':root {\n  --swatch-1: #FF4F00; /* 34% */\n  --swatch-contrast: 4.50;\n}',
    json: { kind: 'loupe.swatch', palette: [{ hex: '#FF4F00', share: 0.34 }] },
    ...overrides,
  }
}

test('pinboard bundle wraps every pin in a structured schema', () => {
  const pins = [
    makePin(),
    makePin({
      id: 'pin-2',
      kind: 'report',
      title: 'SPLICE FOUND',
      subtitle: '03-forensic-edit.jpg · Δ 6.2% · 22× · Q75',
      createdAt: 1700000001234,
      css: ':root {\n  --report-gain: 22;\n  --report-quality: 75;\n}',
      json: { kind: 'loupe.report', schema: 'loupe.report.v1' },
    }),
  ]
  const bundle = buildPinboardBundle(pins, '2026-12-26T00:00:00.000Z')
  assert.equal(bundle.schema, 'loupe.pinboard.v1')
  assert.equal(bundle.kind, 'loupe.pinboard')
  assert.equal(bundle.exportedAt, '2026-12-26T00:00:00.000Z')
  assert.equal(bundle.count, 2)
  assert.equal(bundle.pins.length, 2)
  assert.deepEqual(bundle.pins[0], {
    id: 'pin-1',
    kind: 'swatch',
    title: 'SWATCH #FF4F00',
    subtitle: '01-camera-exif.jpg · 4.50:1 AA',
    createdAt: 1700000000000,
    css: pins[0].css,
    json: pins[0].json,
  })
  assert.equal('png' in bundle.pins[0], false)
  assert.equal('canvas' in bundle.pins[0], false)
  assert.equal(bundle.pins[1].kind, 'report')
  assert.equal(JSON.parse(JSON.stringify(bundle)).pins[1].json.kind, 'loupe.report')
})

test('pinboard bundle includes optional fingerprints without adding empty keys', () => {
  const print = '0123456789abcdef'
  const withPrint = makePin({ fingerprint: print })
  const withoutPrint = makePin({ id: 'pin-2', title: 'NO PRINT' })
  const bundle = buildPinboardBundle([withPrint, withoutPrint])
  assert.equal(bundle.pins[0].fingerprint, print)
  assert.equal('fingerprint' in bundle.pins[1], false)
  // Legacy pins can still expose the fingerprint stored in their JSON payload.
  const fromJson = buildPinboardBundle([
    makePin({
      id: 'pin-3',
      json: {
        kind: 'loupe.report',
        specimen: { name: '03-forensic-edit.jpg', fingerprint: 'fedcba9876543210' },
      },
    }),
  ])
  assert.equal(fromJson.pins[0].fingerprint, 'fedcba9876543210')
})

test('pinboard bundle handles an empty board', () => {
  const bundle = buildPinboardBundle([])
  assert.equal(bundle.count, 0)
  assert.deepEqual(bundle.pins, [])
})

test('consolidated CSS merges each pin root block into one :root', () => {
  const pins = [
    makePin(),
    makePin({
      id: 'pin-2',
      kind: 'report',
      title: 'ELA SNAPSHOT',
      css: ':root {\n  --report-gain: 22;\n  --report-region-delta: 3.46%;\n}',
    }),
  ]
  const css = buildConsolidatedCss(pins)
  assert.equal(
    css,
    [
      ':root {',
      '  /* 01 · SWATCH · SWATCH #FF4F00 */',
      '  --swatch-1: #FF4F00;',
      '  --swatch-contrast: 4.50;',
      '  /* 02 · REPORT · ELA SNAPSHOT */',
      '  --report-gain: 22;',
      '  --report-region-delta: 3.46%;',
      '}',
      '',
    ].join('\n'),
  )
  assert.equal((css.match(/:root/g) ?? []).length, 1)
  assert.equal(css.includes('/* 34% */'), false)
})

test('consolidated CSS keeps duplicate custom properties in source order', () => {
  const pins = [
    makePin({ css: ':root {\n  --swatch-1: #111111;\n}' }),
    makePin({ id: 'pin-2', css: ':root {\n  --swatch-1: #222222;\n}' }),
  ]
  const css = buildConsolidatedCss(pins)
  assert.ok(css.indexOf('#111111') < css.indexOf('#222222'))
})

test('consolidated CSS skips empty declarations and neutralises comment breaks', () => {
  assert.equal(buildConsolidatedCss([]), ':root {\n}\n')
  const pins = [
    makePin({ title: 'NO DECLARATIONS', css: 'not css at all' }),
    makePin({
      id: 'pin-2',
      title: 'BAD */ TITLE',
      css: ':root {\n  --report-gain: 22;\n}',
    }),
  ]
  const css = buildConsolidatedCss(pins)
  assert.equal(css.includes('BAD * / TITLE'), true)
  assert.equal(css.includes('BAD */ TITLE'), false)
  assert.equal(css.includes('not css at all'), false)
  assert.equal(css.includes('NO DECLARATIONS'), false)
  assert.equal(css.includes('--report-gain: 22;'), true)
})
