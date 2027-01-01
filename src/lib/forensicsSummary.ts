import type { PinCard } from './types'

/**
 * Pure forensics summary helper. Synthesises a concise severity badge
 * (`Clean`, `Review`, `Flagged`) and a short rationale from ELA metrics,
 * anomaly regions and EXIF presence. Kept free of DOM code so the thresholds
 * can be unit tested directly.
 */
export type ForensicsSeverity = 'Clean' | 'Review' | 'Flagged'

export const FORENSICS_SEVERITIES: readonly ForensicsSeverity[] = ['Clean', 'Review', 'Flagged']

export const FORENSICS_THRESHOLDS = {
  /** Region delta against the image baseline that flags a card. */
  flagRatio: 2,
  reviewRatio: 1.5,
  /** Region mean delta percentage that flags a card. */
  flagRegionDeltaPct: 4,
  reviewRegionDeltaPct: 2,
  /** Raw p99 delta (0..255) that flags a card. */
  flagRegionP99: 80,
  reviewRegionP99: 40,
  /** Anomaly region score that flags a card. */
  flagAnomalyRatio: 2,
  flagAnomalyDeltaPct: 6,
} as const

export interface ForensicsElaMetrics {
  regionDeltaPct?: number | null
  regionP99?: number | null
  ratio?: number | null
  matched?: boolean | null
}

export interface ForensicsAnomalyLike {
  deltaPct?: number | null
  ratio?: number | null
}

export interface ForensicsSummaryInput {
  ela?: ForensicsElaMetrics | null
  anomalies?: readonly ForensicsAnomalyLike[] | null
  /** Explicit EXIF presence; when omitted, tagCount or exifCount decide. */
  hasExif?: boolean | null
  tagCount?: number | null
  exifCount?: number | null
}

export interface ForensicsSummary {
  severity: ForensicsSeverity
  /** Short uppercase rationale shown next to the badge. */
  rationale: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const readMetric = (value: unknown): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null
  return value
}

function resolveHasExif(input: ForensicsSummaryInput): boolean {
  if (typeof input.hasExif === 'boolean') return input.hasExif
  const tagCount = readMetric(input.tagCount)
  if (tagCount !== null) return tagCount > 0
  const exifCount = readMetric(input.exifCount)
  if (exifCount !== null) return exifCount > 0
  return false
}

function anomalyList(input: ForensicsSummaryInput): ForensicsAnomalyLike[] {
  if (!Array.isArray(input.anomalies)) return []
  return input.anomalies.filter((entry): entry is ForensicsAnomalyLike => isRecord(entry))
}

/** Build a severity badge and rationale from ELA, anomaly and EXIF signals. */
export function summarizeForensics(input: ForensicsSummaryInput = {}): ForensicsSummary {
  const ela = input.ela ?? {}
  const matched = ela.matched === true
  const ratio = readMetric(ela.ratio)
  const delta = readMetric(ela.regionDeltaPct)
  const p99 = readMetric(ela.regionP99)
  const anomalies = anomalyList(input)
  const hasExif = resolveHasExif(input)

  let maxAnomalyRatio = 0
  let maxAnomalyDelta = 0
  for (const anomaly of anomalies) {
    const regionRatio = readMetric(anomaly.ratio)
    const regionDelta = readMetric(anomaly.deltaPct)
    if (regionRatio !== null) maxAnomalyRatio = Math.max(maxAnomalyRatio, regionRatio)
    if (regionDelta !== null) maxAnomalyDelta = Math.max(maxAnomalyDelta, regionDelta)
  }

  const hasElaData = matched || ratio !== null || delta !== null || p99 !== null
  const flagged =
    matched ||
    (ratio !== null && ratio >= FORENSICS_THRESHOLDS.flagRatio) ||
    (delta !== null && delta >= FORENSICS_THRESHOLDS.flagRegionDeltaPct) ||
    (p99 !== null && p99 >= FORENSICS_THRESHOLDS.flagRegionP99) ||
    maxAnomalyRatio >= FORENSICS_THRESHOLDS.flagAnomalyRatio ||
    maxAnomalyDelta >= FORENSICS_THRESHOLDS.flagAnomalyDeltaPct
  const review =
    !hasElaData ||
    (ratio !== null && ratio >= FORENSICS_THRESHOLDS.reviewRatio) ||
    (delta !== null && delta >= FORENSICS_THRESHOLDS.reviewRegionDeltaPct) ||
    (p99 !== null && p99 >= FORENSICS_THRESHOLDS.reviewRegionP99) ||
    anomalies.length > 0 ||
    !hasExif

  const severity: ForensicsSeverity = flagged ? 'Flagged' : review ? 'Review' : 'Clean'

  const parts: string[] = []
  if (matched) parts.push('SPLICE VERDICT MATCHED')
  if (ratio !== null) parts.push(`ELA ${ratio.toFixed(2)}× BASELINE`)
  else if (!matched && delta !== null) parts.push(`ELA Δ ${delta.toFixed(1)}%`)
  else if (!matched && p99 !== null) parts.push(`ELA P99 ${p99.toFixed(1)}`)
  else if (!hasElaData) parts.push('NO ELA METRICS')
  if (anomalies.length > 0) {
    const top = maxAnomalyRatio > 0 ? ` · TOP ${maxAnomalyRatio.toFixed(2)}×` : ''
    parts.push(`${anomalies.length} ANOMALY ${anomalies.length === 1 ? 'REGION' : 'REGIONS'}${top}`)
  }
  parts.push(hasExif ? 'EXIF PRESENT' : 'NO EXIF')

  return { severity, rationale: parts.join(' · ') }
}

/**
 * Summarise one pinned card. Swatch cards have no ELA reading and return null;
 * report cards read their structured JSON payload without trusting its shape.
 */
export function summarizePinForensics(pin: PinCard): ForensicsSummary | null {
  if (pin.kind !== 'report') return null
  const json = isRecord(pin.json) ? pin.json : {}
  const elaJson = isRecord(json.ela) ? json.ela : {}
  const verdict = isRecord(json.verdict) ? json.verdict : {}
  const metadata = Array.isArray(json.metadata) ? json.metadata : null
  const tagCount = readMetric(json.tagCount)

  return summarizeForensics({
    ela: {
      regionDeltaPct: readMetric(elaJson.regionDeltaPct),
      regionP99: readMetric(elaJson.regionP99),
      ratio: readMetric(verdict.ratio),
      matched: typeof verdict.matched === 'boolean' ? verdict.matched : null,
    },
    anomalies: Array.isArray(json.anomalies)
      ? (json.anomalies.filter((entry): entry is ForensicsAnomalyLike => isRecord(entry)) as ForensicsAnomalyLike[])
      : [],
    hasExif: Boolean(metadata?.length) || (tagCount !== null && tagCount > 0),
  })
}
