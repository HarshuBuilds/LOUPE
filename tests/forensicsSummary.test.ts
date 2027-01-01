import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  FORENSICS_SEVERITIES,
  FORENSICS_THRESHOLDS,
  summarizeForensics,
  summarizePinForensics,
} from '../src/lib/forensicsSummary.ts'
import type { PinCard } from '../src/lib/types.ts'

function makePin(overrides: Partial<PinCard> = {}): PinCard {
  return {
    id: 'pin-1',
    kind: 'report',
    lensType: 'ela',
    title: 'ELA SNAPSHOT',
    subtitle: '03-forensic-edit.jpg · Δ 1.0% · 22× · Q75',
    createdAt: 1700000000000,
    png: 'data:image/png;base64,AAAA',
    css: ':root {\n  --report-gain: 22;\n}',
    json: {
      kind: 'loupe.report',
      specimen: { name: '03-forensic-edit.jpg' },
      ela: { gain: 22, quality: 75, regionDeltaPct: 1.2, regionP99: 20 },
      verdict: { matched: false, ratio: 1.1 },
      metadata: [{ label: 'CAMERA', value: 'LOUPE TEST' }],
      tagCount: 1,
    },
    ...overrides,
  }
}

test('summarizeForensics reports Clean when ELA and EXIF are calm', () => {
  const summary = summarizeForensics({
    ela: { ratio: 1.1, regionDeltaPct: 1.2, regionP99: 20, matched: false },
    anomalies: [],
    hasExif: true,
  })
  assert.deepEqual(summary, {
    severity: 'Clean',
    rationale: 'ELA 1.10× BASELINE · EXIF PRESENT',
  })
  assert.deepEqual([...FORENSICS_SEVERITIES], ['Clean', 'Review', 'Flagged'])
})

test('summarizeForensics raises missing EXIF and anomalies to Review', () => {
  const noExif = summarizeForensics({
    ela: { ratio: 1.1, regionDeltaPct: 1.2, regionP99: 20 },
    hasExif: false,
  })
  assert.equal(noExif.severity, 'Review')
  assert.equal(noExif.rationale, 'ELA 1.10× BASELINE · NO EXIF')

  const anomaly = summarizeForensics({
    ela: { ratio: 1.1 },
    anomalies: [{ ratio: 1.2, deltaPct: 2 }],
    hasExif: true,
  })
  assert.equal(anomaly.severity, 'Review')
  assert.equal(anomaly.rationale, 'ELA 1.10× BASELINE · 1 ANOMALY REGION · TOP 1.20× · EXIF PRESENT')

  const twoAnomalies = summarizeForensics({
    ela: { deltaPct: 0 },
    anomalies: [{ ratio: 1.1 }, { ratio: 1.2 }],
    hasExif: true,
  })
  assert.equal(twoAnomalies.severity, 'Review')
  assert.ok(twoAnomalies.rationale.includes('2 ANOMALY REGIONS · TOP 1.20×'))
})

test('summarizeForensics flags matched verdicts and threshold boundaries', () => {
  assert.equal(
    summarizeForensics({ ela: { matched: true }, hasExif: true }).severity,
    'Flagged',
  )
  assert.equal(
    summarizeForensics({ ela: { matched: true }, hasExif: true }).rationale,
    'SPLICE VERDICT MATCHED · EXIF PRESENT',
  )
  assert.equal(
    summarizeForensics({ ela: { ratio: FORENSICS_THRESHOLDS.flagRatio }, hasExif: true }).severity,
    'Flagged',
  )
  assert.equal(
    summarizeForensics({ ela: { ratio: FORENSICS_THRESHOLDS.reviewRatio }, hasExif: true }).severity,
    'Review',
  )
  assert.equal(
    summarizeForensics({
      ela: { regionDeltaPct: FORENSICS_THRESHOLDS.flagRegionDeltaPct },
      hasExif: true,
    }).severity,
    'Flagged',
  )
  assert.equal(
    summarizeForensics({
      ela: { regionP99: FORENSICS_THRESHOLDS.flagRegionP99, regionDeltaPct: 0 },
      hasExif: true,
    }).severity,
    'Flagged',
  )
  assert.equal(
    summarizeForensics({
      ela: { regionP99: FORENSICS_THRESHOLDS.reviewRegionP99 },
      hasExif: true,
    }).severity,
    'Review',
  )
  assert.equal(
    summarizeForensics({
      anomalies: [{ ratio: FORENSICS_THRESHOLDS.flagAnomalyRatio }],
      hasExif: true,
    }).severity,
    'Flagged',
  )
  assert.equal(
    summarizeForensics({
      anomalies: [{ deltaPct: FORENSICS_THRESHOLDS.flagAnomalyDeltaPct }],
      hasExif: true,
    }).severity,
    'Flagged',
  )
})

test('summarizeForensics picks a concise rationale for delta and p99 only inputs', () => {
  const deltaOnly = summarizeForensics({ ela: { regionDeltaPct: 4 }, hasExif: true })
  assert.equal(deltaOnly.severity, 'Flagged')
  assert.equal(deltaOnly.rationale, 'ELA Δ 4.0% · EXIF PRESENT')

  const p99Only = summarizeForensics({ ela: { regionP99: 80 }, hasExif: true })
  assert.equal(p99Only.severity, 'Flagged')
  assert.equal(p99Only.rationale, 'ELA P99 80.0 · EXIF PRESENT')

  const matchedAndRatio = summarizeForensics({
    ela: { matched: true, ratio: 2.35 },
    hasExif: true,
  })
  assert.equal(matchedAndRatio.severity, 'Flagged')
  assert.equal(matchedAndRatio.rationale, 'SPLICE VERDICT MATCHED · ELA 2.35× BASELINE · EXIF PRESENT')
})

test('summarizeForensics treats missing, invalid and negative metrics as absent', () => {
  assert.deepEqual(summarizeForensics(), {
    severity: 'Review',
    rationale: 'NO ELA METRICS · NO EXIF',
  })
  assert.deepEqual(summarizeForensics({ hasExif: true }), {
    severity: 'Review',
    rationale: 'NO ELA METRICS · EXIF PRESENT',
  })
  const invalid = summarizeForensics({
    ela: {
      ratio: Number.NaN,
      regionDeltaPct: -3,
      regionP99: Number.POSITIVE_INFINITY,
    },
    anomalies: [{ ratio: Number.NaN, deltaPct: -1 }, {}],
    hasExif: true,
  })
  assert.equal(invalid.severity, 'Review')
  assert.equal(invalid.rationale, 'NO ELA METRICS · 2 ANOMALY REGIONS · EXIF PRESENT')
  assert.equal(summarizeForensics({ hasExif: undefined, tagCount: 0 }).severity, 'Review')
  assert.equal(summarizeForensics({ ela: { ratio: 1 }, tagCount: 3 }).rationale, 'ELA 1.00× BASELINE · EXIF PRESENT')
  assert.equal(summarizeForensics({ ela: { ratio: 1 }, exifCount: 2 }).rationale, 'ELA 1.00× BASELINE · EXIF PRESENT')
  assert.equal(summarizeForensics({ ela: { ratio: 1 }, hasExif: true, tagCount: 0 }).rationale, 'ELA 1.00× BASELINE · EXIF PRESENT')
})

test('summarizePinForensics returns null for swatch cards', () => {
  assert.equal(summarizePinForensics(makePin({ kind: 'swatch', lensType: 'chroma' })), null)
})

test('summarizePinForensics reads report JSON metrics, anomalies and EXIF', () => {
  assert.deepEqual(summarizePinForensics(makePin()), {
    severity: 'Clean',
    rationale: 'ELA 1.10× BASELINE · EXIF PRESENT',
  })

  const flagged = summarizePinForensics(
    makePin({
      json: {
        ela: { regionDeltaPct: 6.4, regionP99: 97 },
        verdict: { matched: true, ratio: 2.35 },
        anomalies: [
          { ratio: 3.1, deltaPct: 8.2 },
          { ratio: 2.4, deltaPct: 6.1 },
        ],
        metadata: [{ label: 'CAMERA', value: 'LOUPE TEST' }],
        tagCount: 7,
      },
    }),
  )
  assert.deepEqual(flagged, {
    severity: 'Flagged',
    rationale: 'SPLICE VERDICT MATCHED · ELA 2.35× BASELINE · 2 ANOMALY REGIONS · TOP 3.10× · EXIF PRESENT',
  })
})

test('summarizePinForensics tolerates malformed report JSON and missing metadata', () => {
  const malformed = summarizePinForensics(
    makePin({
      json: {
        ela: null,
        verdict: 'not-an-object',
        anomalies: [null, { ratio: 2.5 }],
        metadata: [],
        tagCount: 0,
      },
    }),
  )
  assert.deepEqual(malformed, {
    severity: 'Flagged',
    rationale: 'NO ELA METRICS · 1 ANOMALY REGION · TOP 2.50× · NO EXIF',
  })

  const empty = summarizePinForensics(makePin({ json: {} }))
  assert.deepEqual(empty, {
    severity: 'Review',
    rationale: 'NO ELA METRICS · NO EXIF',
  })

  const noMetadata = summarizePinForensics(
    makePin({
      json: { ela: { regionDeltaPct: 1 }, verdict: { matched: false, ratio: 1.1 } },
    }),
  )
  assert.equal(noMetadata?.severity, 'Review')
  assert.equal(noMetadata?.rationale, 'ELA 1.10× BASELINE · NO EXIF')
})
