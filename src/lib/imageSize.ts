export const MAX_UPLOAD_PIXELS = 80_000_000
export const MAX_UPLOAD_EDGE = 12_000

/**
 * Intrinsic size straight from the file header, so an oversized image is
 * refused before the browser allocates a full-resolution bitmap. Returns null
 * when the header cannot be read, in which case the decode error path handles it.
 *
 * Shared by the main thread and the optics worker: it reads bytes only.
 */

const MIN_HEADER_BYTES = 16

/**
 * Read the TIFF orientation tag (0x0112) from an APP1 EXIF payload. Returns null
 * when the payload is not EXIF, is truncated, or the tag is missing or invalid.
 */
function readExifOrientation(
  view: DataView,
  bytes: Uint8Array,
  payload: number,
  payloadLength: number,
): number | null {
  if (payload < 0 || payloadLength < 14) return null
  const end = Math.min(payload + payloadLength, bytes.length)
  if (end - payload < 14) return null
  if (
    bytes[payload] !== 0x45 ||
    bytes[payload + 1] !== 0x78 ||
    bytes[payload + 2] !== 0x69 ||
    bytes[payload + 3] !== 0x66 ||
    bytes[payload + 4] !== 0x00 ||
    bytes[payload + 5] !== 0x00
  ) {
    return null
  }
  const tiff = payload + 6
  const little = bytes[tiff] === 0x49 && bytes[tiff + 1] === 0x49
  const big = bytes[tiff] === 0x4d && bytes[tiff + 1] === 0x4d
  if ((!little && !big) || tiff + 8 > end) return null
  if (view.getUint16(tiff + 2, little) !== 0x2a) return null
  const ifdOffset = view.getUint32(tiff + 4, little)
  // IFD0 cannot overlap the TIFF header itself.
  if (ifdOffset < 8) return null
  const ifd = tiff + ifdOffset
  if (ifd + 2 > end) return null
  const count = view.getUint16(ifd, little)
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12
    if (entry + 12 > end) break
    if (view.getUint16(entry, little) !== 0x0112) continue
    // Orientation is a SHORT with at least one value stored inline.
    if (view.getUint16(entry + 2, little) !== 3) return null
    if (view.getUint32(entry + 4, little) < 1) return null
    const value = view.getUint16(entry + 8, little)
    return value >= 1 && value <= 8 ? value : null
  }
  return null
}

function readJpegSize(view: DataView, bytes: Uint8Array): { width: number; height: number } | null {
  let offset = 2
  let orientation = 1
  while (offset + 2 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1
      continue
    }
    const marker = bytes[offset + 1]
    // Fill byte: the marker code follows the next 0xFF.
    if (marker === 0xff) {
      offset += 1
      continue
    }
    // Stuffed zero byte and standalone markers carry no length field.
    if (marker === 0x00) {
      offset += 2
      continue
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      offset += 2
      continue
    }
    // EOI or start of scan: no frame header can follow.
    if (marker === 0xd9 || marker === 0xda) return null
    if (offset + 4 > bytes.length) return null
    const length = view.getUint16(offset + 2)
    if (length < 2) return null

    if (marker === 0xe1) {
      const found = readExifOrientation(
        view,
        bytes,
        offset + 4,
        Math.min(length - 2, bytes.length - (offset + 4)),
      )
      // A later APP1 (XMP, IPTC) must not wipe an earlier EXIF orientation.
      if (found !== null) orientation = found
    } else {
      const isFrameHeader =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
      if (isFrameHeader) {
        if (offset + 9 > bytes.length) return null
        const height = view.getUint16(offset + 5)
        const width = view.getUint16(offset + 7)
        // Orientations 5–8 rotate by 90°: the stored frame is sideways.
        return orientation >= 5 && orientation <= 8 ? { width: height, height: width } : { width, height }
      }
    }

    const next = offset + 2 + length
    if (next <= offset) return null
    offset = next
  }
  return null
}

function readWebpSize(view: DataView, bytes: Uint8Array): { width: number; height: number } | null {
  if (
    bytes[0] !== 0x52 ||
    bytes[1] !== 0x49 ||
    bytes[2] !== 0x46 ||
    bytes[3] !== 0x46 || // 'RIFF'
    bytes[8] !== 0x57 ||
    bytes[9] !== 0x45 ||
    bytes[10] !== 0x42 ||
    bytes[11] !== 0x50 // 'WEBP'
  ) {
    return null
  }
  if (bytes.length < 20) return null
  const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15])
  const chunkSize = view.getUint32(16, true)

  if (chunk === 'VP8X') {
    // Extended header: 1 flag byte, 3 reserved bytes, 3+3 byte canvas size.
    if (chunkSize < 10 || bytes.length < 30) return null
    const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16))
    const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16))
    return { width, height }
  }
  if (chunk === 'VP8 ') {
    if (bytes.length < 30) return null
    return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff }
  }
  if (chunk === 'VP8L') {
    if (bytes.length < 25 || bytes[20] !== 0x2f) return null
    // Lossless bitstream: 14 bits (width - 1) then 14 bits (height - 1).
    const bits = view.getUint32(21, true)
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
  }
  return null
}

export function readImageSize(buffer: ArrayBuffer): { width: number; height: number } | null {
  if (buffer.byteLength < MIN_HEADER_BYTES) return null
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)

  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    if (bytes.length < 24) return null
    return { width: view.getUint32(16), height: view.getUint32(20) }
  }

  if (bytes[0] === 0xff && bytes[1] === 0xd8) return readJpegSize(view, bytes)

  if (bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return readWebpSize(view, bytes)
  }

  return null
}
