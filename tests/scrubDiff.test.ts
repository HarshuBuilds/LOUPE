import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SCRUB_METADATA_CATEGORIES, buildScrubDiff, formatScrubDiff } from '../src/lib/scrubDiff.ts'
import type { ExifEntry } from '../src/lib/types.ts'

test('buildScrubDiff reports every metadata category in canonical order', () => {
  const diff = buildScrubDiff({
    exif: [
      { label: 'CAMERA BODY', value: 'NIKON D750' },
      { label: 'GPS POSITION', value: '51.500000, -0.120000' },
    ],
    gps: { lat: 51.5, lon: -0.12 },
    tagCount: 7,
    hasOrientation: true,
    hasIptcXmp: true,
  })
  assert.deepEqual([...SCRUB_METADATA_CATEGORIES], ['EXIF', 'GPS', 'IPTC/XMP', 'ORIENTATION'])
  assert.deepEqual(diff.categories, ['EXIF', 'GPS', 'IPTC/XMP', 'ORIENTATION'])
  assert.equal(diff.count, 4)
  assert.equal(diff.empty, false)
  assert.equal(
    formatScrubDiff(diff),
    '4 METADATA CATEGORIES STRIPPED · EXIF · GPS · IPTC/XMP · ORIENTATION',
  )
})

test('empty and placeholder metadata formats as a no-metadata summary', () => {
  const empty = buildScrubDiff()
  assert.deepEqual(empty, { categories: [], count: 0, empty: true })
  assert.equal(formatScrubDiff(empty), 'NO METADATA TO STRIP · PIXELS RE-ENCODED')

  const placeholders = buildScrubDiff({
    exif: [
      { label: 'EXIF HEADER', value: 'NO METADATA PRESENT' },
      { label: 'GPS POSITION', value: 'NOT PRESENT' },
      { label: 'ORIENTATION', value: '—' },
    ],
    gps: null,
    tagCount: 0,
  })
  assert.deepEqual(placeholders.categories, [])
  assert.equal(placeholders.empty, true)
  assert.equal(formatScrubDiff(placeholders), 'NO METADATA TO STRIP · PIXELS RE-ENCODED')
})

test('single category uses singular wording', () => {
  const gps = buildScrubDiff({ gps: { lat: 10, lon: 20 } })
  assert.deepEqual(gps.categories, ['GPS'])
  assert.equal(gps.count, 1)
  assert.equal(formatScrubDiff(gps), '1 METADATA CATEGORY STRIPPED · GPS')

  const exifOnly = buildScrubDiff({ tagCount: 1 })
  assert.deepEqual(exifOnly.categories, ['EXIF'])
  assert.equal(formatScrubDiff(exifOnly), '1 METADATA CATEGORY STRIPPED · EXIF')
})

test('buildScrubDiff derives categories from exif rows and presence flags', () => {
  assert.deepEqual(
    buildScrubDiff({ exif: [{ label: 'CAMERA BODY', value: 'LEICA M11' }] }).categories,
    ['EXIF'],
  )
  assert.deepEqual(
    buildScrubDiff({ exif: [{ label: 'GPS POSITION', value: '10.000000, 20.000000' }] }).categories,
    ['GPS'],
  )
  assert.deepEqual(
    buildScrubDiff({ exif: [{ label: 'ORIENTATION', value: 'Rotate 90 CW' }] }).categories,
    ['ORIENTATION'],
  )
  assert.deepEqual(
    buildScrubDiff({ exif: [{ label: 'IPTC/XMP', value: 'PRESENT' }] }).categories,
    ['IPTC/XMP'],
  )
  assert.deepEqual(buildScrubDiff({ hasIptcXmp: true }).categories, ['IPTC/XMP'])
  assert.deepEqual(buildScrubDiff({ iptcXmp: true }).categories, ['IPTC/XMP'])
  assert.deepEqual(buildScrubDiff({ orientation: 6 }).categories, ['ORIENTATION'])
  assert.deepEqual(buildScrubDiff({ orientation: 'Rotate 90 CW' }).categories, ['ORIENTATION'])
  assert.deepEqual(buildScrubDiff({ orientation: 0 }).categories, [])
  assert.deepEqual(buildScrubDiff({ orientation: false }).categories, [])
})

test('buildScrubDiff ignores malformed rows and invalid metadata values', () => {
  const diff = buildScrubDiff({
    exif: [
      null,
      { label: 'CAMERA BODY' },
      { label: 42, value: 'BROKEN' },
      { label: 'CAPTURED', value: '   ' },
      { label: 'OPTICS', value: 'NOT PRESENT' },
    ] as unknown as ExifEntry[],
    gps: { lat: 999, lon: 0 },
    tagCount: Number.NaN,
  })
  assert.deepEqual(diff.categories, [])
  assert.equal(diff.empty, true)
  assert.deepEqual(buildScrubDiff({ gps: { lat: Number.NaN, lon: 10 } }).categories, [])
  assert.deepEqual(buildScrubDiff({ tagCount: -5 }).categories, [])
  assert.equal(
    formatScrubDiff({ categories: [], count: 0, empty: true }),
    'NO METADATA TO STRIP · PIXELS RE-ENCODED',
  )
})
