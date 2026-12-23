export const MAX_UPLOAD_PIXELS = 80_000_000
export const MAX_UPLOAD_EDGE = 12_000

/**
 * Intrinsic size straight from the file header, so an oversized image is
 * refused before the browser allocates a full-resolution bitmap. Returns null
 * when the header cannot be read, in which case the decode error path handles it.
 *
 * Shared by the main thread and the optics worker: it reads bytes only.
 */
/** Read the TIFF orientation tag (0x0112) from an APP1 EXIF payload. Returns 1 when absent. */
function readExifOrientation(
  view: DataView,
  bytes: Uint8Array,
  payload: number,
  payloadLength: number,
): number {
  const end = Math.min(payload + payloadLength, bytes.length)
  if (end - payload < 14) return 1
  if (
    bytes[payload] !== 0x45 ||
    bytes[payload + 1] !== 0x78 ||
    bytes[payload + 2] !== 0x69 ||
    bytes[payload + 3] !== 0x66 ||
    bytes[payload + 4] !== 0x00 ||
    bytes[payload + 5] !== 0x00
  ) {
    return 1
  }
  const tiff = payload + 6
  const little = bytes[tiff] === 0x49 && bytes[tiff + 1] === 0x49
  const big = bytes[tiff] === 0x4d && bytes[tiff + 1] === 0x4d
  if ((!little && !big) || tiff + 8 > end) return 1
  if (view.getUint16(tiff + 2, little) !== 0x2a) return 1
  const ifd = tiff + view.getUint32(tiff + 4, little)
  if (ifd + 2 > end) return 1
  const count = view.getUint16(ifd, little)
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12
    if (entry + 12 > end) break
    if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little)
  }
  return 1
}

export function readImageSize(buffer: ArrayBuffer): { width: number; height: number } | null {
  if (buffer.byteLength < 32) return null
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)

  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { width: view.getUint32(16), height: view.getUint32(20) }
  }

  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2
    let orientation = 1
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1
        continue
      }
      const marker = bytes[offset + 1]
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2
        continue
      }
      const length = view.getUint16(offset + 2)
      if (length < 2) return null
      if (marker === 0xe1) {
        orientation = readExifOrientation(view, bytes, offset + 4, length - 2)
        offset += 2 + length
        continue
      }
      const isFrameHeader =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
      if (isFrameHeader) {
        const height = view.getUint16(offset + 5)
        const width = view.getUint16(offset + 7)
        // Orientations 5–8 rotate by 90°: the stored frame is sideways.
        return orientation >= 5 && orientation <= 8 ? { width: height, height: width } : { width, height }
      }
      offset += 2 + length
    }
    return null
  }

  const isWebp =
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50 // 'WEBP'
  if (isWebp) {
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15])
    if (chunk === 'VP8X') {
      return {
        width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)),
        height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)),
      }
    }
    if (chunk === 'VP8 ') {
      return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff }
    }
    if (chunk === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) {
      // Lossless bitstream: 14 bits (width - 1) then 14 bits (height - 1).
      const bits = view.getUint32(21, true)
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
    }
  }

  return null
}
