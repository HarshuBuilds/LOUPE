import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildMetadataSummary, metadataSummaryText } from '../src/lib/metadata.ts'
import type { ExifEntry } from '../src/lib/types.ts'

const FULL_ROWS: ExifEntry[] = [
  { label: 'CAMERA BODY', value: 'NIKON D750' },
  { label: 'OPTICS', value: 'AF-S 24-70mm' },
  { label: 'FOCAL LENGTH', value: '35mm' },
  { label: 'APERTURE', value: 'f/2.8' },
  { label: 'SENSITIVITY', value: 'ISO 200' },
  { label: 'SHUTTER', value: '1/125s' },
  { label: 'CAPTURED', value: '2024-05-06 07:08:09' },
  { label: 'GPS POSITION', value: '51.500000, -0.120000' },
]

test('full metadata produces a concise summary with GPS coordinates', () => {
  const summary = buildMetadataSummary(FULL_ROWS, { lat: 51.5, lon: -0.12 })
  assert.equal(summary.camera, 'NIKON D750')
  assert.equal(summary.lens, 'AF-S 24-70mm')
  assert.equal(summary.focalLength, '35mm')
  assert.equal(summary.aperture, 'f/2.8')
  assert.equal(summary.shutter, '1/125s')
  assert.equal(summary.iso, 'ISO 200')
  assert.equal(summary.captured, '2024-05-06 07:08:09')
  assert.deepEqual(summary.gps, { present: true, coords: '51.500000, -0.120000' })

  const text = metadataSummaryText(summary)
  assert.match(text, /^Camera: NIKON D750 \(AF-S 24-70mm\)$/m)
  assert.match(text, /^Focal length: 35mm$/m)
  assert.match(text, /^Aperture: f\/2\.8$/m)
  assert.match(text, /^Shutter: 1\/125s$/m)
  assert.match(text, /^ISO: ISO 200$/m)
  assert.match(text, /^Captured: 2024-05-06 07:08:09$/m)
  assert.match(text, /^GPS: 51\.500000, -0\.120000$/m)
})

test('missing metadata falls back to dashes without throwing', () => {
  const summary = buildMetadataSummary([], null)
  assert.equal(summary.camera, '—')
  assert.equal(summary.focalLength, '—')
  assert.equal(summary.aperture, '—')
  assert.equal(summary.shutter, '—')
  assert.equal(summary.iso, '—')
  assert.equal(summary.captured, '—')
  assert.deepEqual(summary.gps, { present: false, coords: null })
  assert.match(metadataSummaryText(summary), /^GPS: NOT PRESENT$/m)

  assert.equal(buildMetadataSummary(undefined, undefined).camera, '—')
  assert.equal(buildMetadataSummary(null, null).shutter, '—')
})

test('malformed tag entries and values are ignored safely', () => {
  const rows = [
    null,
    { label: 'CAMERA BODY' },
    { label: 'CAMERA BODY', value: 42 },
    { label: 12, value: 'BROKEN' },
    { label: 'OPTICS', value: '   \u0000  ' },
    { label: 'FOCAL LENGTH', value: '24mm\n\u0007' },
  ] as unknown as ExifEntry[]
  const summary = buildMetadataSummary(rows, null)
  assert.equal(summary.camera, '—')
  assert.equal(summary.lens, '—')
  assert.equal(summary.focalLength, '24mm')
  assert.equal(summary.aperture, '—')
})

test('overlong values are truncated and control characters removed', () => {
  const long = `A\u0000${'B'.repeat(200)}`
  const summary = buildMetadataSummary(
    [{ label: 'CAMERA BODY', value: long }, { label: 'CAPTURED', value: '  line\nbreak  ' }],
    null,
  )
  assert.ok(summary.camera.length <= 80)
  assert.ok(summary.camera.startsWith('A B'))
  assert.ok(summary.camera.endsWith('…'))
  assert.equal(summary.captured, 'line break')
})

test('invalid GPS values are rejected and row fallbacks work', () => {
  assert.deepEqual(buildMetadataSummary([], { lat: 999, lon: 0 }).gps, {
    present: false,
    coords: null,
  })
  assert.deepEqual(buildMetadataSummary([], { lat: Number.NaN, lon: 10 }).gps, {
    present: false,
    coords: null,
  })
  assert.deepEqual(buildMetadataSummary([], '51.5, -0.12').gps, { present: false, coords: null })
  assert.deepEqual(
    buildMetadataSummary([{ label: 'GPS POSITION', value: 'NOT PRESENT' }], null).gps,
    { present: false, coords: null },
  )
  assert.deepEqual(
    buildMetadataSummary([{ label: 'GPS POSITION', value: '10.000000, 20.000000' }], null).gps,
    { present: true, coords: '10.000000, 20.000000' },
  )
})
