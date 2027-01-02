import type { ExifEntry, LensType, SpecimenProvenance, SpliceVerdict } from './types'
import { isValidFingerprint } from './imageHash.ts'

/**
 * Structured JSON payload for a forensic report card. Kept free of DOM and
 * canvas code so the schema can be unit tested directly.
 */
export interface ReportJsonInput {
  specimen: {
    filename: string
    nativeWidth: number
    nativeHeight: number
    provenance: SpecimenProvenance
    /** Optional 64-bit dHash hex fingerprint of the specimen. */
    fingerprint?: string
    exif: ExifEntry[]
    tagCount: number
  }
  lens: { type: LensType; x: number; y: number; radius: number }
  stats: { pct: number; mean: number; p99: number }
  gain: number
  /** JPEG recompression quality percentage used for the ELA pass. */
  quality?: number
  verdict: SpliceVerdict | null
  capturedAt?: string
}

export type VerdictSource = 'heuristic' | 'ground-truth'

export interface ReportVerdictJson {
  matched: boolean
  label: 'SPLICE SIGNATURE DETECTED' | 'NO COMPRESSION ANOMALY'
  ratio: number
  overlap: number
  source: VerdictSource
  heuristic: boolean
  boundaryContrast?: number
}

export interface ReportJson {
  schema: 'loupe.report.v1'
  kind: 'loupe.report'
  specimen: {
    name: string
    dimensions: { width: number; height: number }
    fingerprint?: string
  }
  provenance: SpecimenProvenance
  lens: {
    type: LensType
    coordinates: { x: number; y: number }
    aperture: { radius: number; diameter: number }
  }
  ela: {
    gain: number
    quality: number
    regionDeltaPct: number
    regionP99: number
    lensDiameter: number
  }
  verdict: ReportVerdictJson | null
  metadata: ExifEntry[]
  tagCount: number
  capturedAt: string
}

const round = (value: number, digits: number) => {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function buildReportJson(input: ReportJsonInput): ReportJson {
  const { specimen, lens, stats, gain, verdict } = input
  const diameter = Math.round(lens.radius * 2)
  return {
    schema: 'loupe.report.v1',
    kind: 'loupe.report',
    specimen: {
      name: specimen.filename,
      dimensions: { width: specimen.nativeWidth, height: specimen.nativeHeight },
      ...(isValidFingerprint(specimen.fingerprint) ? { fingerprint: specimen.fingerprint } : {}),
    },
    provenance: specimen.provenance,
    lens: {
      type: lens.type,
      coordinates: { x: round(lens.x, 4), y: round(lens.y, 4) },
      aperture: { radius: Math.round(lens.radius), diameter },
    },
    ela: {
      gain,
      quality: input.quality ?? 75,
      regionDeltaPct: round(stats.pct, 2),
      regionP99: round(stats.p99, 2),
      lensDiameter: diameter,
    },
    verdict: verdict
      ? {
          matched: verdict.matched,
          label: verdict.matched ? 'SPLICE SIGNATURE DETECTED' : 'NO COMPRESSION ANOMALY',
          ratio: round(verdict.ratio, 2),
          overlap: round(verdict.overlap, 3),
          source: verdict.heuristic ? 'heuristic' : 'ground-truth',
          heuristic: Boolean(verdict.heuristic),
          ...(verdict.heuristic
            ? { boundaryContrast: round(verdict.boundaryContrast ?? 0, 3) }
            : {}),
        }
      : null,
    metadata: specimen.exif,
    tagCount: specimen.tagCount,
    capturedAt: input.capturedAt ?? new Date().toISOString(),
  }
}
