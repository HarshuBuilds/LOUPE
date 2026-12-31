import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildMetadataBadges,
  formatAspectRatio,
  formatImageFormat,
  formatMegapixels,
} from '../src/lib/metadataBadges.ts'

test('formatImageFormat prefers the MIME type and falls back to the extension', () => {
  assert.equal(formatImageFormat('photo.jpg', 'image/jpeg'), 'JPEG')
  assert.equal(formatImageFormat('photo.bin', 'image/jpeg'), 'JPEG')
  assert.equal(formatImageFormat('photo.bin', 'image/png'), 'PNG')
  assert.equal(formatImageFormat('photo.bin', 'image/webp'), 'WEBP')
  assert.equal(formatImageFormat('photo.bin', 'IMAGE/PNG; charset=binary'), 'PNG')
  assert.equal(formatImageFormat('photo.JPG'), 'JPEG')
  assert.equal(formatImageFormat('photo.jpeg'), 'JPEG')
  assert.equal(formatImageFormat('photo.PNG'), 'PNG')
  assert.equal(formatImageFormat('photo.webp'), 'WEBP')
  assert.equal(formatImageFormat('photo.png?size=large'), 'PNG')
  assert.equal(formatImageFormat('archive.zip', 'application/zip'), 'IMAGE')
  assert.equal(formatImageFormat('noextension'), 'IMAGE')
  assert.equal(formatImageFormat(undefined, undefined), 'IMAGE')
})

test('formatAspectRatio reduces common dimensions to compact ratios', () => {
  assert.equal(formatAspectRatio(4000, 3000), '4:3')
  assert.equal(formatAspectRatio(1920, 1080), '16:9')
  assert.equal(formatAspectRatio(1080, 1920), '9:16')
  assert.equal(formatAspectRatio(1200, 1200), '1:1')
  assert.equal(formatAspectRatio(1000, 500), '2:1')
  assert.equal(formatAspectRatio(800.4, 600.2), '4:3')
  assert.equal(formatAspectRatio(7, 5), '7:5')
  assert.equal(formatAspectRatio(1, 1), '1:1')
})

test('formatAspectRatio guards zero, negative and non-finite sizes', () => {
  assert.equal(formatAspectRatio(0, 3000), '—')
  assert.equal(formatAspectRatio(4000, 0), '—')
  assert.equal(formatAspectRatio(-4000, 3000), '—')
  assert.equal(formatAspectRatio(Number.NaN, 3000), '—')
  assert.equal(formatAspectRatio(4000, Number.POSITIVE_INFINITY), '—')
  assert.equal(formatAspectRatio(undefined, 3000), '—')
  assert.equal(formatAspectRatio(4000, undefined), '—')
})

test('formatMegapixels formats megapixels with compact precision', () => {
  assert.equal(formatMegapixels(4000, 3000), '12.0 MP')
  assert.equal(formatMegapixels(6000, 4000), '24.0 MP')
  assert.equal(formatMegapixels(1920, 1080), '2.1 MP')
  assert.equal(formatMegapixels(640, 480), '0.31 MP')
  assert.equal(formatMegapixels(100, 100), '0.01 MP')
  assert.equal(formatMegapixels(1000, 1000), '1.0 MP')
})

test('formatMegapixels guards zero, negative and non-finite sizes', () => {
  assert.equal(formatMegapixels(0, 3000), '—')
  assert.equal(formatMegapixels(4000, 0), '—')
  assert.equal(formatMegapixels(-4000, 3000), '—')
  assert.equal(formatMegapixels(Number.NaN, 3000), '—')
  assert.equal(formatMegapixels(4000, Number.POSITIVE_INFINITY), '—')
  assert.equal(formatMegapixels(undefined, 3000), '—')
})

test('buildMetadataBadges builds format, aspect and megapixel badges', () => {
  const badges = buildMetadataBadges({
    filename: '03-forensic-edit.jpg',
    mime: 'image/jpeg',
    width: 4000,
    height: 3000,
  })
  assert.equal(badges.format, 'JPEG')
  assert.equal(badges.aspectRatio, '4:3')
  assert.equal(badges.megapixels, '12.0 MP')
  assert.deepEqual(
    badges.badges.map((badge) => [badge.id, badge.label]),
    [
      ['format', 'JPEG'],
      ['aspect', '4:3'],
      ['megapixels', '12.0 MP'],
    ],
  )
  assert.ok(badges.badges.every((badge) => badge.title.length > 0))
})

test('buildMetadataBadges lets the MIME type win over the filename extension', () => {
  const badges = buildMetadataBadges({
    filename: 'upload.webp',
    mime: 'image/png',
    width: 1920,
    height: 1080,
  })
  assert.equal(badges.format, 'PNG')
  assert.equal(badges.aspectRatio, '16:9')
  assert.equal(badges.megapixels, '2.1 MP')
})

test('buildMetadataBadges drops dash badges when dimensions are missing', () => {
  const badges = buildMetadataBadges({ filename: 'unknown.png' })
  assert.equal(badges.format, 'PNG')
  assert.equal(badges.aspectRatio, '—')
  assert.equal(badges.megapixels, '—')
  assert.deepEqual(
    badges.badges.map((badge) => badge.id),
    ['format'],
  )
  const empty = buildMetadataBadges({})
  assert.equal(empty.format, 'IMAGE')
  assert.equal(empty.badges.length, 1)
  assert.equal(empty.badges[0].label, 'IMAGE')
})
