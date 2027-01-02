import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildReportJson } from '../src/lib/reportJson.ts'
import type { ReportJsonInput } from '../src/lib/reportJson.ts'

function makeInput(overrides: Partial<ReportJsonInput> = {}): ReportJsonInput {
  return {
    specimen: {
      filename: '03-forensic-edit.jpg',
      nativeWidth: 1600,
      nativeHeight: 1200,
      provenance: {
        title: 'Courtyard',
        page: 'https://example.org/courtyard',
        license: 'CC0 · PUBLIC DOMAIN DEDICATION',
        usage: 'CC0 1.0 UNIVERSAL',
        artist: 'A. Photographer',
      },
      exif: [{ label: 'CAMERA', value: 'LOUPE TEST' }],
      tagCount: 7,
    },
    lens: { type: 'ela', x: 0.4123456, y: 0.5876543, radius: 104 },
    stats: { pct: 3.4567, mean: 8.8, p99: 97.654 },
    gain: 22,
    quality: 75,
    verdict: { matched: true, ratio: 2.3456, overlap: 0.61234 },
    capturedAt: '2026-01-02T03:04:05.000Z',
    ...overrides,
  }
}

test('report JSON exports specimen, lens, aperture and ELA fields', () => {
  const json = buildReportJson(makeInput())
  assert.equal(json.schema, 'loupe.report.v1')
  assert.equal(json.kind, 'loupe.report')
  assert.deepEqual(json.specimen, {
    name: '03-forensic-edit.jpg',
    dimensions: { width: 1600, height: 1200 },
  })
  assert.deepEqual(json.lens, {
    type: 'ela',
    coordinates: { x: 0.4123, y: 0.5877 },
    aperture: { radius: 104, diameter: 208 },
  })
  assert.deepEqual(json.ela, {
    gain: 22,
    quality: 75,
    regionDeltaPct: 3.46,
    regionP99: 97.65,
    lensDiameter: 208,
  })
  assert.equal(json.tagCount, 7)
  assert.deepEqual(json.metadata, [{ label: 'CAMERA', value: 'LOUPE TEST' }])
  assert.equal(json.capturedAt, '2026-01-02T03:04:05.000Z')
})

test('ground-truth verdict is marked as ground-truth without heuristic fields', () => {
  const json = buildReportJson(makeInput())
  assert.ok(json.verdict)
  assert.equal(json.verdict.matched, true)
  assert.equal(json.verdict.label, 'SPLICE SIGNATURE DETECTED')
  assert.equal(json.verdict.ratio, 2.35)
  assert.equal(json.verdict.overlap, 0.612)
  assert.equal(json.verdict.source, 'ground-truth')
  assert.equal(json.verdict.heuristic, false)
  assert.equal('boundaryContrast' in json.verdict, false)
})

test('heuristic verdict is marked as heuristic with boundary contrast', () => {
  const json = buildReportJson(
    makeInput({
      specimen: {
        ...makeInput().specimen,
        filename: 'upload-poster.png',
      },
      verdict: {
        matched: true,
        ratio: 1.8,
        overlap: 0,
        heuristic: true,
        boundaryContrast: 0.23456,
      },
    }),
  )
  assert.equal(json.specimen.name, 'upload-poster.png')
  assert.ok(json.verdict)
  assert.equal(json.verdict.source, 'heuristic')
  assert.equal(json.verdict.heuristic, true)
  assert.equal(json.verdict.boundaryContrast, 0.235)
  assert.equal(json.verdict.overlap, 0)
})

test('unmatched verdict keeps the clean negative label', () => {
  const json = buildReportJson(
    makeInput({ verdict: { matched: false, ratio: 1.02, overlap: 0.01, heuristic: true } }),
  )
  assert.ok(json.verdict)
  assert.equal(json.verdict.matched, false)
  assert.equal(json.verdict.label, 'NO COMPRESSION ANOMALY')
  assert.equal(json.verdict.boundaryContrast, 0)
})

test('ELA recompression quality is exported and defaults to 75', () => {
  assert.equal(buildReportJson(makeInput({ quality: 95 })).ela.quality, 95)
  const input = makeInput()
  delete input.quality
  assert.equal(buildReportJson(input).ela.quality, 75)
})

test('missing verdict stays null and every lens type is accepted', () => {
  for (const type of ['ela', 'chroma', 'dither', 'sobel'] as const) {
    const json = buildReportJson(makeInput({ lens: { type, x: 0.5, y: 0.25, radius: 88 }, verdict: null }))
    assert.equal(json.lens.type, type)
    assert.equal(json.verdict, null)
  }
})

test('specimen fingerprint is exported only when it is a valid dHash', () => {
  const withPrint = makeInput()
  withPrint.specimen = { ...withPrint.specimen, fingerprint: '0123456789abcdef' }
  const json = buildReportJson(withPrint)
  assert.equal(json.specimen.fingerprint, '0123456789abcdef')
  assert.deepEqual(Object.keys(json), [
    'schema',
    'kind',
    'specimen',
    'provenance',
    'lens',
    'ela',
    'verdict',
    'metadata',
    'tagCount',
    'capturedAt',
  ])

  const invalid = makeInput()
  invalid.specimen = { ...invalid.specimen, fingerprint: 'not-a-fingerprint' }
  assert.equal('fingerprint' in buildReportJson(invalid).specimen, false)
  assert.equal('fingerprint' in buildReportJson(makeInput()).specimen, false)
})

test('report JSON round-trips through JSON.stringify without loss', () => {
  const json = buildReportJson(makeInput())
  const parsed = JSON.parse(JSON.stringify(json))
  assert.deepEqual(parsed, json)
  assert.deepEqual(Object.keys(parsed), [
    'schema',
    'kind',
    'specimen',
    'provenance',
    'lens',
    'ela',
    'verdict',
    'metadata',
    'tagCount',
    'capturedAt',
  ])
})
