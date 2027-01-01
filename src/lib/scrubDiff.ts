import type { ExifEntry } from './types'

/**
 * Pure metadata-scrub diff helper. Reports how many and which metadata
 * categories a scrubbed JPEG export strips when pixels are re-encoded through
 * a fresh canvas.
 */
export const SCRUB_METADATA_CATEGORIES = ['EXIF', 'GPS', 'IPTC/XMP', 'ORIENTATION'] as const
export type ScrubCategory = (typeof SCRUB_METADATA_CATEGORIES)[number]

export interface ScrubDiffInput {
  exif?: readonly ExifEntry[] | null
  gps?: { lat?: unknown; lon?: unknown } | null
  tagCount?: number | null
  hasOrientation?: boolean | null
  hasIptcXmp?: boolean | null
  /** Alternate presence flags for callers that only know an orientation value. */
  orientation?: boolean | number | string | null
  iptcXmp?: boolean | null
}

export interface ScrubDiff {
  /** Categories stripped on export, in fixed EXIF → GPS → IPTC/XMP → orientation order. */
  categories: ScrubCategory[]
  count: number
  empty: boolean
}

const PLACEHOLDERS = new Set(['NO METADATA PRESENT', 'NOT PRESENT', 'NONE', '—', '-'])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function meaningfulRow(entry: unknown): { label: string; value: string } | null {
  if (!isRecord(entry)) return null
  const { label, value } = entry
  if (typeof label !== 'string' || typeof value !== 'string') return null
  const cleanLabel = label.trim().toUpperCase()
  const cleanValue = value.trim().toUpperCase()
  if (!cleanLabel || !cleanValue) return null
  if (PLACEHOLDERS.has(cleanValue)) return null
  return { label: cleanLabel, value: cleanValue }
}

function validGps(gps: unknown): boolean {
  if (!isRecord(gps)) return false
  const { lat, lon } = gps
  if (typeof lat !== 'number' || typeof lon !== 'number') return false
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false
  return lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180
}

function orientationFlag(value: ScrubDiffInput['orientation']): boolean {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0
  if (typeof value === 'string') return value.trim().length > 0
  return value === true
}

/** Build the stripped-category diff for a specimen's parsed metadata. */
export function buildScrubDiff(input: ScrubDiffInput = {}): ScrubDiff {
  const rows = Array.isArray(input.exif) ? input.exif : []
  const parsedRows = rows
    .map((entry) => meaningfulRow(entry))
    .filter((row): row is { label: string; value: string } => row !== null)

  const hasExif =
    (typeof input.tagCount === 'number' && Number.isFinite(input.tagCount) && input.tagCount > 0) ||
    parsedRows.some(
      (row) =>
        row.label !== 'EXIF HEADER' &&
        row.label !== 'GPS POSITION' &&
        !row.label.includes('ORIENTATION') &&
        !row.label.includes('IPTC') &&
        !row.label.includes('XMP'),
    )

  const hasGps =
    validGps(input.gps) || parsedRows.some((row) => row.label === 'GPS POSITION')

  const hasIptcXmp =
    input.hasIptcXmp === true ||
    input.iptcXmp === true ||
    parsedRows.some((row) => row.label.includes('IPTC') || row.label.includes('XMP'))

  const hasOrientation =
    input.hasOrientation === true ||
    orientationFlag(input.orientation) ||
    parsedRows.some((row) => row.label.includes('ORIENTATION'))

  const categories: ScrubCategory[] = []
  if (hasExif) categories.push('EXIF')
  if (hasGps) categories.push('GPS')
  if (hasIptcXmp) categories.push('IPTC/XMP')
  if (hasOrientation) categories.push('ORIENTATION')

  return {
    categories,
    count: categories.length,
    empty: categories.length === 0,
  }
}

/** Format a scrub diff as one concise uppercase status line. */
export function formatScrubDiff(diff: ScrubDiff): string {
  if (!diff || !Array.isArray(diff.categories) || diff.categories.length === 0) {
    return 'NO METADATA TO STRIP · PIXELS RE-ENCODED'
  }
  const noun = diff.categories.length === 1 ? 'CATEGORY' : 'CATEGORIES'
  return `${diff.categories.length} METADATA ${noun} STRIPPED · ${diff.categories.join(' · ')}`
}
