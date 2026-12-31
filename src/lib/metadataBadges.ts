/**
 * Pure image metadata badge formatter. Turns a filename, MIME type and pixel
 * dimensions into compact format, aspect-ratio and megapixel badges.
 */
export interface ImageBadgeInput {
  filename?: string
  mime?: string
  width?: number
  height?: number
}

export type MetadataBadgeId = 'format' | 'aspect' | 'megapixels'

export interface MetadataBadge {
  id: MetadataBadgeId
  /** Short label shown on the badge, for example `JPEG`, `4:3` or `12.0 MP`. */
  label: string
  title: string
}

export interface ImageMetadataBadges {
  format: string
  aspectRatio: string
  megapixels: string
  badges: MetadataBadge[]
}

const DASH = '—'
const UNKNOWN_FORMAT = 'IMAGE'

const MIME_FORMATS: Record<string, string> = {
  'image/jpeg': 'JPEG',
  'image/jpg': 'JPEG',
  'image/png': 'PNG',
  'image/webp': 'WEBP',
}

const EXTENSION_FORMATS: Record<string, string> = {
  jpg: 'JPEG',
  jpeg: 'JPEG',
  png: 'PNG',
  webp: 'WEBP',
}

/** Resolve a short format label from the MIME type first, then the extension. */
export function formatImageFormat(filename?: string, mime?: string): string {
  const type = (mime ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
  if (MIME_FORMATS[type]) return MIME_FORMATS[type]
  const cleanName = (filename ?? '').split(/[?#]/)[0] ?? ''
  const match = /\.([a-z0-9]+)$/i.exec(cleanName.trim())
  if (match) {
    const extension = match[1].toLowerCase()
    if (EXTENSION_FORMATS[extension]) return EXTENSION_FORMATS[extension]
  }
  return UNKNOWN_FORMAT
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))

/** Reduce pixel dimensions to a compact integer aspect ratio, e.g. `4:3`. */
export function formatAspectRatio(width?: number, height?: number): string {
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isFinite(width) ||
    !Number.isFinite(height)
  ) {
    return DASH
  }
  const w = Math.round(width)
  const h = Math.round(height)
  if (w <= 0 || h <= 0) return DASH
  const divisor = gcd(w, h)
  return `${w / divisor}:${h / divisor}`
}

/** Format total pixels as megapixels with one decimal from 1 MP up. */
export function formatMegapixels(width?: number, height?: number): string {
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return DASH
  }
  const megapixels = (width * height) / 1_000_000
  return megapixels >= 1
    ? `${megapixels.toFixed(1)} MP`
    : `${megapixels.toFixed(2)} MP`
}

export function buildMetadataBadges(input: ImageBadgeInput): ImageMetadataBadges {
  const format = formatImageFormat(input.filename, input.mime)
  const aspectRatio = formatAspectRatio(input.width, input.height)
  const megapixels = formatMegapixels(input.width, input.height)
  const candidates: MetadataBadge[] = [
    { id: 'format', label: format, title: `Image format: ${format}` },
    { id: 'aspect', label: aspectRatio, title: `Aspect ratio: ${aspectRatio}` },
    { id: 'megapixels', label: megapixels, title: `Resolution: ${megapixels}` },
  ]
  return {
    format,
    aspectRatio,
    megapixels,
    badges: candidates.filter((badge) => badge.label !== DASH),
  }
}
