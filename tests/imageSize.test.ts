import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readImageSize } from '../src/lib/imageSize.ts'

function pad(bytes: number[], size = 64): Uint8Array {
  const out = new Uint8Array(Math.max(size, bytes.length))
  out.set(bytes)
  return out
}

function png(width: number, height: number): ArrayBuffer {
  const bytes = pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 32)
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return bytes.buffer
}

const SOF0 = (width: number, height: number): number[] => [
  0xff, 0xc0, 0x00, 0x11, 0x08,
  (height >> 8) & 0xff, height & 0xff,
  (width >> 8) & 0xff, width & 0xff,
  0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
]

function jpegWithSegments(segments: number[][], width: number, height: number, size = 64): ArrayBuffer {
  const header: number[] = [0xff, 0xd8]
  for (const segment of segments) header.push(...segment)
  header.push(...SOF0(width, height))
  return pad(header, size).buffer
}

function tiffOrientation(orientation: number, littleEndian = true, ifdOffset = 8): number[] {
  const w16 = (v: number) =>
    littleEndian ? [v & 0xff, (v >> 8) & 0xff] : [(v >> 8) & 0xff, v & 0xff]
  const w32 = (v: number) =>
    littleEndian
      ? [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff]
      : [(v >>> 24) & 0xff, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff]
  return [
    ...(littleEndian ? [0x49, 0x49] : [0x4d, 0x4d]),
    ...w16(0x2a),
    ...w32(ifdOffset),
    ...w16(1),
    ...w16(0x0112),
    ...w16(3),
    ...w32(1),
    ...w16(orientation),
    0x00, 0x00,
    ...w32(0),
  ]
}

function app1(payload: number[], declaredLength?: number): number[] {
  const length = declaredLength ?? payload.length + 2
  return [0xff, 0xe1, (length >> 8) & 0xff, length & 0xff, ...payload]
}

function exifApp1(tiff: number[]): number[] {
  return app1([0x45, 0x78, 0x69, 0x66, 0x00, 0x00, ...tiff])
}

function jpeg(width: number, height: number, orientation?: number, littleEndian = true): ArrayBuffer {
  return jpegWithSegments(
    orientation === undefined ? [] : [exifApp1(tiffOrientation(orientation, littleEndian))],
    width,
    height,
  )
}

function webpVp8x(width: number, height: number, options: { size?: number; chunkSize?: number } = {}): ArrayBuffer {
  const bytes = new Uint8Array(options.size ?? 30)
  bytes.set([0x52, 0x49, 0x46, 0x46], 0) // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8) // WEBP
  bytes.set([0x56, 0x50, 0x38, 0x58], 12) // VP8X
  new DataView(bytes.buffer).setUint32(16, options.chunkSize ?? 10, true)
  const w = width - 1
  const h = height - 1
  bytes[24] = w & 0xff
  bytes[25] = (w >> 8) & 0xff
  bytes[26] = (w >> 16) & 0xff
  bytes[27] = h & 0xff
  bytes[28] = (h >> 8) & 0xff
  bytes[29] = (h >> 16) & 0xff
  return bytes.buffer
}

function webpVp8(width: number, height: number, size = 30): ArrayBuffer {
  const bytes = new Uint8Array(size)
  bytes.set([0x52, 0x49, 0x46, 0x46], 0)
  bytes.set([0x57, 0x45, 0x42, 0x50], 8)
  bytes.set([0x56, 0x50, 0x38, 0x20], 12) // 'VP8 '
  const view = new DataView(bytes.buffer)
  view.setUint32(16, 10, true)
  if (size >= 30) {
    view.setUint16(26, width, true)
    view.setUint16(28, height, true)
  }
  return bytes.buffer
}

function webpVp8l(width: number, height: number, size = 40): ArrayBuffer {
  const bytes = new Uint8Array(size)
  bytes.set([0x52, 0x49, 0x46, 0x46], 0) // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8) // WEBP
  bytes.set([0x56, 0x50, 0x38, 0x4c], 12) // VP8L
  new DataView(bytes.buffer).setUint32(16, 5, true)
  if (size > 20) bytes[20] = 0x2f
  const bits = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14)
  if (size >= 25) new DataView(bytes.buffer).setUint32(21, bits >>> 0, true)
  return bytes.buffer
}

test('reads PNG intrinsic dimensions', () => {
  assert.deepEqual(readImageSize(png(640, 480)), { width: 640, height: 480 })
})

test('rejects a truncated PNG header', () => {
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  assert.equal(readImageSize(bytes.buffer), null)
})

test('reads JPEG dimensions without EXIF', () => {
  assert.deepEqual(readImageSize(jpeg(400, 300)), { width: 400, height: 300 })
})

test('keeps JPEG dimensions for orientations 1–4', () => {
  for (const orientation of [1, 2, 3, 4]) {
    assert.deepEqual(readImageSize(jpeg(400, 300, orientation)), { width: 400, height: 300 })
  }
})

test('swaps JPEG dimensions for EXIF orientations 5–8', () => {
  for (const orientation of [5, 6, 7, 8]) {
    assert.deepEqual(readImageSize(jpeg(400, 300, orientation)), { width: 300, height: 400 })
  }
})

test('reads big-endian EXIF orientation', () => {
  for (const orientation of [1, 6]) {
    for (let i = 0; i < 2; i++) {
      const expected = orientation >= 5 ? { width: 300, height: 400 } : { width: 400, height: 300 }
      assert.deepEqual(readImageSize(jpeg(400, 300, orientation, i === 0)), expected)
    }
  }
  assert.deepEqual(readImageSize(jpeg(400, 300, 6, false)), { width: 300, height: 400 })
})

test('ignores out-of-range EXIF orientations', () => {
  for (const orientation of [0, 9, 65535]) {
    assert.deepEqual(readImageSize(jpeg(400, 300, orientation)), { width: 400, height: 300 })
  }
})

test('rejects invalid EXIF IFD offsets', () => {
  for (const ifdOffset of [0, 4, 0xfffffff0]) {
    const buffer = jpegWithSegments([exifApp1(tiffOrientation(6, true, ifdOffset))], 400, 300)
    assert.deepEqual(readImageSize(buffer), { width: 400, height: 300 })
  }
})

test('survives truncated EXIF payloads', () => {
  const truncatedPayloads = [
    // Fewer than 14 bytes: not even a TIFF header.
    [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x49, 0x49, 0x2a, 0x00],
    // TIFF header present, IFD0 offset points past the APP1 segment.
    [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00],
    // IFD count claims one entry, but the segment ends inside the entry.
    [
      0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
      0x01, 0x00, 0x12, 0x01, 0x03, 0x00,
    ],
  ]
  for (const payload of truncatedPayloads) {
    const buffer = jpegWithSegments([app1(payload)], 400, 300)
    assert.deepEqual(readImageSize(buffer), { width: 400, height: 300 })
  }
})

test('ignores an APP1 segment whose length runs past the buffer', () => {
  const payload = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x49, 0x49, 0x2a, 0x00]
  const buffer = jpegWithSegments([app1(payload, 0x0100)], 400, 300)
  assert.equal(readImageSize(buffer), null)
})

test('keeps EXIF orientation when a later APP1 segment is not EXIF', () => {
  const xmp = app1([
    ...Array.from('http://ns.adobe.com/xap/1.0/\0', (ch) => ch.charCodeAt(0)),
    ...Array.from('<x:xmpmeta/>', (ch) => ch.charCodeAt(0)),
  ])
  const buffer = jpegWithSegments([exifApp1(tiffOrientation(6)), xmp], 400, 300)
  assert.deepEqual(readImageSize(buffer), { width: 300, height: 400 })
})

test('returns null for a truncated JPEG frame header', () => {
  const bytes = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x00,
  ])
  assert.equal(readImageSize(bytes.buffer), null)
})

test('returns null when a JPEG reaches EOI before a frame header', () => {
  const bytes = pad([0xff, 0xd8, 0xff, 0xd9], 32)
  assert.equal(readImageSize(bytes.buffer), null)
})

test('reads WebP VP8X canvas dimensions', () => {
  assert.deepEqual(readImageSize(webpVp8x(1200, 800)), { width: 1200, height: 800 })
})

test('reads VP8X dimensions from the minimum 30-byte header and the maximum size', () => {
  assert.deepEqual(readImageSize(webpVp8x(1200, 800, { size: 30 })), { width: 1200, height: 800 })
  assert.deepEqual(readImageSize(webpVp8x(16384, 16384)), { width: 16384, height: 16384 })
})

test('rejects truncated or malformed VP8X headers', () => {
  assert.equal(readImageSize(webpVp8x(1200, 800, { size: 29 })), null)
  assert.equal(readImageSize(webpVp8x(1200, 800, { chunkSize: 9 })), null)
})

test('reads lossy WebP VP8 dimensions and rejects truncated chunks', () => {
  assert.deepEqual(readImageSize(webpVp8(640, 480)), { width: 640, height: 480 })
  assert.equal(readImageSize(webpVp8(640, 480, 29)), null)
})

test('reads lossless WebP VP8L dimensions', () => {
  assert.deepEqual(readImageSize(webpVp8l(1000, 750)), { width: 1000, height: 750 })
  assert.deepEqual(readImageSize(webpVp8l(1, 1)), { width: 1, height: 1 })
})

test('rejects truncated or invalid VP8L headers', () => {
  assert.equal(readImageSize(webpVp8l(1000, 750, 24)), null)
  const badSignature = new Uint8Array(webpVp8l(1000, 750))
  badSignature[20] = 0x00
  assert.equal(readImageSize(badSignature.buffer), null)
})

test('rejects unknown headers and short buffers', () => {
  assert.equal(readImageSize(new ArrayBuffer(8)), null)
  assert.equal(readImageSize(new Uint8Array(64).buffer), null)
})
