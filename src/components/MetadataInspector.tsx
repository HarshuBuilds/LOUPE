import { useEffect, useMemo, useRef, useState } from 'react'
import { buildMetadataSummary, metadataSummaryText } from '../lib/metadata'
import { copyText } from '../lib/cards'
import type { Specimen } from '../lib/types'

interface Props {
  specimen: Specimen
  onNotice: (message: string) => void
  /** Result line from the latest scrubbed JPEG export, when one has run. */
  scrubSummary?: string | null
}

const DASH = '—'

export default function MetadataInspector({ specimen, onNotice, scrubSummary }: Props) {
  const summary = useMemo(
    () => buildMetadataSummary(specimen.exif, specimen.gps),
    [specimen.exif, specimen.gps],
  )
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )

  const gpsLabel = summary.gps.present ? summary.gps.coords ?? 'PRESENT' : 'NOT PRESENT'
  const rows: Array<[string, string, boolean?]> = [
    ['CAMERA', summary.camera],
    ['OPTICS', summary.lens],
    ['FOCAL', summary.focalLength],
    ['APERTURE', summary.aperture],
    ['SHUTTER', summary.shutter],
    ['ISO', summary.iso],
    ['CAPTURED', summary.captured],
    ['GPS', gpsLabel, summary.gps.present],
  ]

  const handleCopy = async () => {
    const ok = await copyText(metadataSummaryText(summary))
    setCopied(ok)
    onNotice(ok ? 'METADATA SUMMARY COPIED' : 'CLIPBOARD BLOCKED')
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <aside className="metadata-inspector" aria-label="EXIF metadata inspector">
      <header className="metadata-head">
        <span className="metadata-title engraved">EXIF X-RAY · METADATA</span>
        <button
          type="button"
          className="metadata-copy mono"
          onClick={() => void handleCopy()}
          aria-label={`Copy metadata summary for ${specimen.filename}`}
          title="Copy metadata summary"
        >
          {copied ? 'COPIED' : 'COPY METADATA'}
        </button>
      </header>
      <dl className="metadata-list">
        {rows.map(([label, value, risk]) => (
          <div className="metadata-row" key={label}>
            <dt className="mono">{label}</dt>
            <dd
              className={`mono${value === DASH ? ' is-empty' : ''}${risk ? ' is-risk' : ''}`}
              title={value}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {scrubSummary ? (
        <p className="metadata-scrub-summary mono" role="status" aria-live="polite">
          LAST SCRUB · {scrubSummary}
        </p>
      ) : null}
    </aside>
  )
}
