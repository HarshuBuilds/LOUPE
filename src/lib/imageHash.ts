/**
 * Pure perceptual fingerprint helpers: a deterministic 64-bit difference hash
 * (dHash) rendered as hex, plus Hamming distance and similarity percentages.
 * Kept free of DOM code so the hashing maths can be unit tested directly.
 */
export const DHASH_GRID_WIDTH = 8
export const DHASH_GRID_HEIGHT = 8
export const FINGERPRINT_BITS = DHASH_GRID_WIDTH * DHASH_GRID_HEIGHT
export const FINGERPRINT_HEX_LENGTH = FINGERPRINT_BITS / 4
export const EMPTY_FINGERPRINT = '0'.repeat(FINGERPRINT_HEX_LENGTH)

/** Pixels per sample: 1 for a grayscale plane, 4 for packed RGBA bytes. */
export type PixelChannels = 1 | 4

const HEX_FINGERPRINT = /^[0-9a-f]{16}$/i

const NIBBLE_POPCOUNT = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4] as const

function luminanceOf(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * Read one sample as luminance, 0..255. Grayscale buffers carry one byte per
 * pixel; RGBA buffers use Rec. 709 weights and ignore alpha. Non-finite samples
 * and out-of-range values are clamped so the hash stays deterministic.
 */
function sampleLuminance(
  pixels: ArrayLike<number>,
  offset: number,
  channels: PixelChannels,
): number {
  let value: number
  if (channels === 4) {
    const r = pixels[offset]
    const g = pixels[offset + 1]
    const b = pixels[offset + 2]
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return 0
    value = luminanceOf(r, g, b)
  } else {
    const raw = pixels[offset]
    if (!Number.isFinite(raw)) return 0
    value = raw
  }
  return Math.min(255, Math.max(0, value))
}

/**
 * Downsample the source buffer into a 9×8 luminance grid using box averages,
 * so every comparison cell covers an equal share of the image.
 */
function sampleGrid(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
  channels: PixelChannels,
): number[][] {
  const cols = DHASH_GRID_WIDTH + 1
  const rows = DHASH_GRID_HEIGHT
  const grid: number[][] = []
  for (let row = 0; row < rows; row++) {
    const y0 = Math.min(height - 1, Math.floor((row * height) / rows))
    const y1 = Math.min(height, Math.max(y0 + 1, Math.floor(((row + 1) * height) / rows)))
    const line: number[] = []
    for (let col = 0; col < cols; col++) {
      const x0 = Math.min(width - 1, Math.floor((col * width) / cols))
      const x1 = Math.min(width, Math.max(x0 + 1, Math.floor(((col + 1) * width) / cols)))
      let sum = 0
      let count = 0
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          sum += sampleLuminance(pixels, (y * width + x) * channels, channels)
          count += 1
        }
      }
      line.push(count > 0 ? sum / count : 0)
    }
    grid.push(line)
  }
  return grid
}

/**
 * Compute a deterministic 64-bit dHash hex fingerprint (16 lowercase hex
 * characters) from a grayscale or packed RGBA buffer. Each bit compares one
 * grid cell with its right neighbour: brighter on the left sets the bit to 1.
 * Invalid dimensions or a short buffer yield the all-zero fingerprint.
 */
export function computeDHash(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
  channels: PixelChannels = 1,
): string {
  if (
    !pixels ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 1 ||
    height < 1 ||
    channels !== 1 &&
    channels !== 4
  ) {
    return EMPTY_FINGERPRINT
  }
  const w = Math.floor(width)
  const h = Math.floor(height)
  if (!pixels.length || pixels.length < w * h * channels) return EMPTY_FINGERPRINT

  const grid = sampleGrid(pixels, w, h, channels)
  let hash = 0n
  for (let row = 0; row < DHASH_GRID_HEIGHT; row++) {
    for (let col = 0; col < DHASH_GRID_WIDTH; col++) {
      const bit = grid[row][col] > grid[row][col + 1] ? 1n : 0n
      hash = (hash << 1n) | bit
    }
  }
  return hash.toString(16).padStart(FINGERPRINT_HEX_LENGTH, '0')
}

/** True when a value is a 16-character hexadecimal dHash fingerprint. */
export function isValidFingerprint(value: unknown): value is string {
  return typeof value === 'string' && HEX_FINGERPRINT.test(value)
}

/**
 * Number of differing bits between two 64-bit hex fingerprints, 0..64.
 * Throws a RangeError when either value is not a valid 16-character hex hash.
 */
export function hammingDistance(a: string, b: string): number {
  if (!isValidFingerprint(a) || !isValidFingerprint(b)) {
    throw new RangeError('Expected 16-character hex dHash fingerprints')
  }
  let distance = 0
  for (let i = 0; i < FINGERPRINT_HEX_LENGTH; i++) {
    const left = Number.parseInt(a[i], 16)
    const right = Number.parseInt(b[i], 16)
    distance += NIBBLE_POPCOUNT[left ^ right]
  }
  return distance
}

/**
 * Matching percentage between two fingerprints, 0..100, rounded to two
 * decimal places. Identical hashes score 100, opposite hashes score 0.
 */
export function hammingSimilarity(a: string, b: string): number {
  const distance = hammingDistance(a, b)
  const pct = ((FINGERPRINT_BITS - distance) / FINGERPRINT_BITS) * 100
  return Math.round(pct * 100) / 100
}

/** Ordered similarity band labels, from closest match to loosest. */
export const SIMILARITY_BANDS = [
  'Identical',
  'Near-duplicate',
  'Similar',
  'Distinct',
] as const

export type SimilarityBand = (typeof SIMILARITY_BANDS)[number]

/** Largest Hamming distance still counted as a near-duplicate. */
export const NEAR_DUPLICATE_MAX_DISTANCE = 4
/** Largest Hamming distance still counted as similar. */
export const SIMILAR_MAX_DISTANCE = 16

/**
 * Map a Hamming distance to its similarity band: 0 is identical, 1–4 is a
 * near-duplicate, 5–16 is similar and anything looser is distinct.
 */
export function similarityBandFromDistance(distance: number): SimilarityBand {
  if (!Number.isFinite(distance)) return 'Distinct'
  if (distance <= 0) return 'Identical'
  if (distance <= NEAR_DUPLICATE_MAX_DISTANCE) return 'Near-duplicate'
  if (distance <= SIMILAR_MAX_DISTANCE) return 'Similar'
  return 'Distinct'
}

/** Similarity band for two 64-bit hex fingerprints. Throws on malformed hex. */
export function hammingBand(a: string, b: string): SimilarityBand {
  return similarityBandFromDistance(hammingDistance(a, b))
}
