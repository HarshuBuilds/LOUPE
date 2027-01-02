import { pinLensType } from './pinboardFilter.ts'
import { isValidFingerprint } from './imageHash.ts'
import type { PinCard } from './types'

/**
 * Pure validation and import helpers for exported LOUPE pinboard JSON bundles.
 * Imported cards have no PNG preview, so they carry `png: ''` and render a
 * metadata placeholder until the operator exports them again.
 */
export const PINBOARD_BUNDLE_SCHEMA = 'loupe.pinboard.v1'
export const PINBOARD_BUNDLE_KIND = 'loupe.pinboard'

export interface PinboardImportResult {
  ok: boolean
  pins: PinCard[]
  /** Valid bundle entries skipped because their ID already exists or repeats. */
  duplicates: number
  /** Bundle entries dropped because their shape is invalid. */
  skipped: number
  /** Top-level reason when the bundle itself is rejected. */
  error?: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function reject(error: string): PinboardImportResult {
  return { ok: false, pins: [], duplicates: 0, skipped: 0, error }
}

function parseBundleCard(value: unknown): PinCard | null {
  if (!isRecord(value)) return null
  const { id, kind, title, subtitle, note, fingerprint, createdAt, css, json } = value
  if (typeof id !== 'string' || !id.trim().length) return null
  if (kind !== 'swatch' && kind !== 'report') return null
  if (typeof title !== 'string' || !title.trim().length) return null
  if (typeof subtitle !== 'string') return null
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return null
  if (typeof css !== 'string') return null
  if (!isRecord(json)) return null

  const card: PinCard = {
    id,
    kind,
    title,
    subtitle,
    ...(typeof note === 'string' && note.trim().length > 0 ? { note } : {}),
    ...(isValidFingerprint(fingerprint) ? { fingerprint } : {}),
    createdAt,
    png: '',
    css,
    json,
  }
  card.lensType = pinLensType(card)
  return card
}

export function importPinboardBundle(
  raw: string,
  existing: readonly PinCard[] = [],
): PinboardImportResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return reject('MALFORMED JSON')
  }
  if (!isRecord(parsed)) return reject('INVALID BUNDLE · NOT A JSON OBJECT')
  if (parsed.schema !== PINBOARD_BUNDLE_SCHEMA || parsed.kind !== PINBOARD_BUNDLE_KIND) {
    return reject(`UNSUPPORTED BUNDLE · EXPECTED ${PINBOARD_BUNDLE_SCHEMA}`)
  }
  if (typeof parsed.exportedAt !== 'string' || !parsed.exportedAt.trim().length) {
    return reject('INVALID BUNDLE · MISSING EXPORT TIMESTAMP')
  }
  if (!Array.isArray(parsed.pins)) return reject('INVALID BUNDLE · PIN LIST MISSING')
  if (
    typeof parsed.count !== 'number' ||
    !Number.isInteger(parsed.count) ||
    parsed.count < 0 ||
    parsed.count !== parsed.pins.length
  ) {
    return reject('INVALID BUNDLE · CARD COUNT MISMATCH')
  }

  const seen = new Set(existing.map((pin) => pin.id))
  const pins: PinCard[] = []
  let duplicates = 0
  let skipped = 0

  for (const entry of parsed.pins) {
    const card = parseBundleCard(entry)
    if (!card) {
      skipped++
      continue
    }
    if (seen.has(card.id)) {
      duplicates++
      continue
    }
    seen.add(card.id)
    pins.push(card)
  }

  return { ok: true, pins, duplicates, skipped }
}
