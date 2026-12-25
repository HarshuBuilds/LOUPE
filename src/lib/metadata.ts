import type { ExifEntry } from './types'

/**
 * Concise, safe EXIF summary for the metadata inspector. Missing, malformed or
 * hostile tag values collapse to a dash or a clamped single-line string.
 */
export interface MetadataSummary {
  camera: string
  lens: string
  focalLength: string
  aperture: string
  shutter: string
  iso: string
  captured: string
  gps: {
    present: boolean
    coords: string | null
  }
}

const DASH = '—'
const MAX_VALUE_LENGTH = 80
const GPS_ABSENT = 'NOT PRESENT'

function stripControl(value: string): string {
  let out = ''
  for (const ch of value) {
    const code = ch.charCodeAt(0)
    out += code < 0x20 || code === 0x7f ? ' ' : ch
  }
  return out
}

function safeValue(value: unknown): string {
  if (typeof value !== 'string') return DASH
  const clean = stripControl(value).replace(/\s+/g, ' ').trim()
  if (!clean || clean === DASH) return DASH
  return clean.length > MAX_VALUE_LENGTH ? `${clean.slice(0, MAX_VALUE_LENGTH - 1)}…` : clean
}

function rowValue(rows: readonly ExifEntry[] | null | undefined, label: string): string {
  if (!Array.isArray(rows)) return DASH
  for (const entry of rows) {
    if (!entry || typeof entry.label !== 'string' || typeof entry.value !== 'string') continue
    if (entry.label === label) return safeValue(entry.value)
  }
  return DASH
}

function validGps(value: unknown): { lat: number; lon: number } | null {
  if (!value || typeof value !== 'object') return null
  const { lat, lon } = value as { lat?: unknown; lon?: unknown }
  if (typeof lat !== 'number' || typeof lon !== 'number') return null
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null
  return { lat, lon }
}

export function buildMetadataSummary(
  rows: readonly ExifEntry[] | null | undefined,
  gps: unknown,
): MetadataSummary {
  const position = validGps(gps)
  const gpsRow = rowValue(rows, 'GPS POSITION')
  const hasGpsRow = gpsRow !== DASH && gpsRow !== GPS_ABSENT
  return {
    camera: rowValue(rows, 'CAMERA BODY'),
    lens: rowValue(rows, 'OPTICS'),
    focalLength: rowValue(rows, 'FOCAL LENGTH'),
    aperture: rowValue(rows, 'APERTURE'),
    shutter: rowValue(rows, 'SHUTTER'),
    iso: rowValue(rows, 'SENSITIVITY'),
    captured: rowValue(rows, 'CAPTURED'),
    gps: {
      present: Boolean(position) || hasGpsRow,
      coords: position
        ? `${position.lat.toFixed(6)}, ${position.lon.toFixed(6)}`
        : hasGpsRow
          ? gpsRow
          : null,
    },
  }
}

export function metadataSummaryText(summary: MetadataSummary): string {
  const camera =
    summary.lens !== DASH && summary.camera !== DASH
      ? `${summary.camera} (${summary.lens})`
      : summary.camera
  return [
    `Camera: ${camera}`,
    `Focal length: ${summary.focalLength}`,
    `Aperture: ${summary.aperture}`,
    `Shutter: ${summary.shutter}`,
    `ISO: ${summary.iso}`,
    `Captured: ${summary.captured}`,
    `GPS: ${summary.gps.present ? summary.gps.coords ?? 'PRESENT' : GPS_ABSENT}`,
  ].join('\n')
}
