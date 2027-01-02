import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DHASH_GRID_HEIGHT,
  DHASH_GRID_WIDTH,
  EMPTY_FINGERPRINT,
  FINGERPRINT_BITS,
  FINGERPRINT_HEX_LENGTH,
  NEAR_DUPLICATE_MAX_DISTANCE,
  SIMILAR_MAX_DISTANCE,
  SIMILARITY_BANDS,
  computeDHash,
  hammingBand,
  hammingDistance,
  hammingSimilarity,
  isValidFingerprint,
  similarityBandFromDistance,
} from '../src/lib/imageHash.ts'

function grayGradient(width: number, height: number, start: number, step: number): Uint8Array {
  const pixels = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      pixels[y * width + x] = Math.max(0, Math.min(255, start + x * step))
    }
  }
  return pixels
}

test('computeDHash returns a deterministic 16-char hex fingerprint', () => {
  const pixels = grayGradient(40, 30, 20, 4)
  const first = computeDHash(pixels, 40, 30)
  const second = computeDHash(pixels, 40, 30)
  assert.equal(first, second)
  assert.equal(first.length, FINGERPRINT_HEX_LENGTH)
  assert.equal(FINGERPRINT_BITS, 64)
  assert.equal(DHASH_GRID_WIDTH, 8)
  assert.equal(DHASH_GRID_HEIGHT, 8)
  assert.equal(isValidFingerprint(first), true)
  assert.match(first, /^[0-9a-f]{16}$/)
})

test('computeDHash returns the all-zero hash for constant images', () => {
  const black = new Uint8Array(16 * 16).fill(0)
  const white = new Uint8Array(16 * 16).fill(255)
  const gray = new Uint8Array(16 * 16).fill(128)
  for (const pixels of [black, white, gray]) {
    const hash = computeDHash(pixels, 16, 16)
    assert.equal(hash, EMPTY_FINGERPRINT)
    assert.equal(hash, '0000000000000000')
  }
})

test('computeDHash hashes gradients in the expected bit order', () => {
  const decreasing = grayGradient(9, 8, 250, -25)
  const increasing = grayGradient(9, 8, 5, 25)
  // Brighter cells on the left set every bit to 1.
  assert.equal(computeDHash(decreasing, 9, 8), 'ffffffffffffffff')
  // Brighter cells on the right clear every bit.
  assert.equal(computeDHash(increasing, 9, 8), '0000000000000000')

  const singleTopLeft = new Uint8Array(9 * 8)
  singleTopLeft[0] = 100
  assert.equal(computeDHash(singleTopLeft, 9, 8), '8000000000000000')

  const singleBottomLeft = new Uint8Array(9 * 8)
  singleBottomLeft[7 * 9] = 100
  assert.equal(computeDHash(singleBottomLeft, 9, 8), '0000000000000080')
})

test('computeDHash treats RGBA buffers with Rec. 709 luma weights and ignores alpha', () => {
  const gray = grayGradient(9, 8, 250, -25)
  const rgba = new Uint8Array(9 * 8 * 4)
  for (let i = 0; i < gray.length; i++) {
    rgba[i * 4] = gray[i]
    rgba[i * 4 + 1] = gray[i]
    rgba[i * 4 + 2] = gray[i]
    rgba[i * 4 + 3] = 255
  }
  assert.equal(computeDHash(rgba, 9, 8, 4), computeDHash(gray, 9, 8))

  // Each row starts with red on the left and blue on the right. Rec. 709 luma
  // ranks red (54.2) above blue (18.4), so the first bit of every row is 1.
  const redBlue = new Uint8Array(9 * 8 * 4)
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 9; x++) {
      const offset = (y * 9 + x) * 4
      if (x === 0) {
        redBlue[offset] = 255
      } else {
        redBlue[offset + 2] = 255
      }
      redBlue[offset + 3] = x % 2 === 0 ? 0 : 255
    }
  }
  assert.equal(computeDHash(redBlue, 9, 8, 4), '8080808080808080')
})

test('computeDHash returns the zero hash for unusable dimensions or short buffers', () => {
  const pixels = new Uint8Array(64)
  assert.equal(computeDHash(pixels, 0, 8), EMPTY_FINGERPRINT)
  assert.equal(computeDHash(pixels, 8, 0), EMPTY_FINGERPRINT)
  assert.equal(computeDHash(pixels, -4, 8), EMPTY_FINGERPRINT)
  assert.equal(computeDHash(pixels, Number.NaN, 8), EMPTY_FINGERPRINT)
  assert.equal(computeDHash(pixels, 16, 16), EMPTY_FINGERPRINT)
  assert.equal(computeDHash(new Uint8Array(0), 8, 8), EMPTY_FINGERPRINT)
  assert.equal(computeDHash(pixels, 8, 8, 4), EMPTY_FINGERPRINT)
  assert.equal(computeDHash(pixels, 8, 8, 2 as 1), EMPTY_FINGERPRINT)
})

test('hammingDistance counts differing bits with bounds 0..64', () => {
  assert.equal(hammingDistance('0000000000000000', '0000000000000000'), 0)
  assert.equal(hammingDistance('ffffffffffffffff', 'ffffffffffffffff'), 0)
  assert.equal(hammingDistance('0000000000000000', '0000000000000001'), 1)
  assert.equal(hammingDistance('000000000000000f', '0000000000000007'), 1)
  assert.equal(hammingDistance('0000000000000000', '000000000000000f'), 4)
  assert.equal(hammingDistance('0000000000000000', 'ffffffffffffffff'), 64)
  assert.equal(hammingDistance('00ff00ff00ff00ff', 'ff00ff00ff00ff00'), 64)
  assert.equal(hammingDistance('aaaaaaaaaaaaaaaa', '5555555555555555'), 64)
  // Case-insensitive hex input.
  assert.equal(hammingDistance('ABCDEF0123456789', 'abcdef0123456789'), 0)
  // Symmetry and bounds across a spread of deterministic pairs.
  const samples = [
    '0000000000000000',
    'ffffffffffffffff',
    '0123456789abcdef',
    'fedcba9876543210',
    '00ff00ff00ff00ff',
    '8000000000000001',
  ]
  for (const a of samples) {
    for (const b of samples) {
      const forward = hammingDistance(a, b)
      assert.equal(forward, hammingDistance(b, a))
      assert.ok(forward >= 0 && forward <= 64)
      assert.ok(Number.isInteger(forward))
    }
  }
})

test('hammingDistance rejects malformed hex inputs', () => {
  const valid = '0123456789abcdef'
  const malformed = [
    '',
    'abc',
    '0'.repeat(15),
    '0'.repeat(17),
    'g'.repeat(16),
    '0123456789abcde ',
    ' 0123456789abcdef',
    '0x0123456789abcd',
    null,
    undefined,
    42,
  ]
  for (const bad of malformed) {
    const value = bad as unknown as string
    assert.equal(isValidFingerprint(bad), false)
    assert.throws(() => hammingDistance(value, valid), RangeError)
    assert.throws(() => hammingDistance(valid, value), RangeError)
    assert.throws(() => hammingSimilarity(value, valid), RangeError)
  }
})

test('hammingSimilarity reports a 0..100 matching percentage', () => {
  assert.equal(hammingSimilarity('0000000000000000', '0000000000000000'), 100)
  assert.equal(hammingSimilarity('0000000000000000', 'ffffffffffffffff'), 0)
  assert.equal(hammingSimilarity('0000000000000000', '0000000000000001'), 98.44)
  assert.equal(hammingSimilarity('0000000000000000', '00000000000000ff'), 87.5)
  assert.equal(hammingSimilarity('0000000000000000', '00000000ffffffff'), 50)
  assert.equal(hammingSimilarity('0000000000000000', '0000ffffffffffff'), 25)
  assert.equal(hammingSimilarity('ABCDEF0123456789', 'abcdef0123456789'), 100)
})

test('similarityBandFromDistance maps distances to the four bands', () => {
  assert.deepEqual([...SIMILARITY_BANDS], ['Identical', 'Near-duplicate', 'Similar', 'Distinct'])
  assert.equal(NEAR_DUPLICATE_MAX_DISTANCE, 4)
  assert.equal(SIMILAR_MAX_DISTANCE, 16)

  assert.equal(similarityBandFromDistance(0), 'Identical')
  assert.equal(similarityBandFromDistance(-1), 'Identical')
  assert.equal(similarityBandFromDistance(1), 'Near-duplicate')
  assert.equal(similarityBandFromDistance(4), 'Near-duplicate')
  assert.equal(similarityBandFromDistance(5), 'Similar')
  assert.equal(similarityBandFromDistance(16), 'Similar')
  assert.equal(similarityBandFromDistance(17), 'Distinct')
  assert.equal(similarityBandFromDistance(64), 'Distinct')
  assert.equal(similarityBandFromDistance(Number.NaN), 'Distinct')
  assert.equal(similarityBandFromDistance(Number.POSITIVE_INFINITY), 'Distinct')
})

test('hammingBand picks the band for pairs of hex fingerprints', () => {
  const base = '0000000000000000'
  assert.equal(hammingBand(base, base), 'Identical')
  assert.equal(hammingBand('ABCDEF0123456789', 'abcdef0123456789'), 'Identical')
  assert.equal(hammingBand(base, '000000000000000f'), 'Near-duplicate')
  assert.equal(hammingBand(base, '00000000000000ff'), 'Similar')
  assert.equal(hammingBand(base, '000000000000ffff'), 'Similar')
  assert.equal(hammingBand(base, '00000000000fffff'), 'Distinct')
  assert.equal(hammingBand(base, 'ffffffffffffffff'), 'Distinct')
  assert.throws(() => hammingBand('not-hex', base), RangeError)
})

test('computed hashes compare correctly through the public helpers', () => {
  const image = grayGradient(24, 24, 10, 8)
  const copy = Uint8Array.from(image)
  const inverted = Uint8Array.from(image, (value) => 255 - value)
  const a = computeDHash(image, 24, 24)
  const b = computeDHash(copy, 24, 24)
  const c = computeDHash(inverted, 24, 24)
  assert.equal(hammingDistance(a, b), 0)
  assert.equal(hammingSimilarity(a, b), 100)
  assert.equal(hammingBand(a, b), 'Identical')
  assert.ok(hammingDistance(a, c) > 0)
  assert.ok(hammingSimilarity(a, c) < 100)
  assert.ok(SIMILARITY_BANDS.includes(hammingBand(a, c)))
})
