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

function jpeg(width: number, height: number, orientation?: number): ArrayBuffer {
  const header: number[] = [0xff, 0xd8]
  if (orientation !== undefined) {
    // APP1: Exif\0\0 + little-endian TIFF with a single IFD0 orientation tag.
    const tiff: number[] = [
      0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, // II, 42, IFD0 at +8
      0x01, 0x00, // one entry
      0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, // tag 0x0112, SHORT, count 1
      orientation & 0xff, (orientation >> 8) & 0xff, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00, // no next IFD
    ]
    const payload = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, ...tiff]
    const length = payload.length + 2
    header.push(0xff, 0xe1, (length >> 8) & 0xff, length & 0xff, ...payload)
  }
  // SOF0: precision, height, width, 3 components.
  header.push(
    0xff, 0xc0, 0x00, 0x11, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  )
  return pad(header).buffer
}

function webpVp8x(width: number, height: number): ArrayBuffer {
  const bytes = pad([], 40)
  bytes.set([0x52, 0x49, 0x46, 0x46], 0) // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8) // WEBP
  bytes.set([0x56, 0x50, 0x38, 0x58], 12) // VP8X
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

function webpVp8l(width: number, height: number): ArrayBuffer {
  const bytes = pad([], 40)
  bytes.set([0x52, 0x49, 0x46, 0x46], 0) // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8) // WEBP
  bytes.set([0x56, 0x50, 0x38, 0x4c], 12) // VP8L
  bytes[20] = 0x2f
  const bits = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14)
  new DataView(bytes.buffer).setUint32(21, bits >>> 0, true)
  return bytes.buffer
}

test('reads PNG intrinsic dimensions', () => {
  assert.deepEqual(readImageSize(png(640, 480)), { width: 640, height: 480 })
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

test('reads WebP VP8X canvas dimensions', () => {
  assert.deepEqual(readImageSize(webpVp8x(1200, 800)), { width: 1200, height: 800 })
})

test('reads lossless WebP VP8L dimensions', () => {
  assert.deepEqual(readImageSize(webpVp8l(1000, 750)), { width: 1000, height: 750 })
  assert.deepEqual(readImageSize(webpVp8l(1, 1)), { width: 1, height: 1 })
})

test('rejects unknown headers and short buffers', () => {
  assert.equal(readImageSize(new ArrayBuffer(8)), null)
  assert.equal(readImageSize(new Uint8Array(64).buffer), null)
})
