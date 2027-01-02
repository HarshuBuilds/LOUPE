import type { PinCard } from './types'
import { pinLensType } from './pinboardFilter.ts'
import { pinFingerprint, pinSpecimenName } from './pinboardSort.ts'

/**
 * Pure RFC-4180 CSV exporter for pinned readings. Records end with CRLF, fields
 * are quoted only when needed, and any cell whose first character could start a
 * spreadsheet formula is neutralised with a leading apostrophe.
 */
export const CSV_COLUMNS = [
  'id',
  'kind',
  'lensType',
  'title',
  'subtitle',
  'specimen',
  'verdict',
  'capturedAt',
  'note',
] as const

const FORMULA_PREFIX = /^[=+\-@\t\r]/

/** Prefix text that a spreadsheet could evaluate as a formula. */
export function neutralizeFormula(value: string): string {
  return FORMULA_PREFIX.test(value) ? `'${value}` : value
}

/** Quote one CSV field per RFC-4180 after neutralising formula prefixes. */
export function csvEscape(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value)
  const safe = neutralizeFormula(raw)
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

function pinVerdict(pin: PinCard): string {
  const verdict = (pin.json as { verdict?: unknown } | undefined)?.verdict
  if (!verdict || typeof verdict !== 'object') return ''
  const { label, matched } = verdict as { label?: unknown; matched?: unknown }
  if (typeof label === 'string') return label
  if (typeof matched === 'boolean') {
    return matched ? 'SPLICE SIGNATURE DETECTED' : 'NO COMPRESSION ANOMALY'
  }
  return ''
}

function pinCapturedAt(pin: PinCard): string {
  return Number.isFinite(pin.createdAt) ? new Date(pin.createdAt).toISOString() : ''
}

export function buildPinboardCsv(pins: readonly PinCard[]): string {
  const hasFingerprint = pins.some((pin) => pinFingerprint(pin).length > 0)
  const columns = hasFingerprint ? [...CSV_COLUMNS, 'fingerprint'] : [...CSV_COLUMNS]
  const lines = [columns.join(',')]
  for (const pin of pins) {
    lines.push(
      [
        pin.id,
        pin.kind,
        pinLensType(pin),
        pin.title,
        pin.subtitle,
        pinSpecimenName(pin),
        pinVerdict(pin),
        pinCapturedAt(pin),
        pin.note ?? '',
        ...(hasFingerprint ? [pinFingerprint(pin)] : []),
      ]
        .map(csvEscape)
        .join(','),
    )
  }
  return `${lines.join('\r\n')}\r\n`
}
