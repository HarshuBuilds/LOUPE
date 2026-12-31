import { useMemo } from 'react'
import {
  buildLuminanceHistogram,
  formatHistogramReadout,
  histogramBarHeights,
} from '../lib/luminanceHistogram'

interface Props {
  /** Working luminance plane of the active specimen. */
  lum: Uint8Array
}

/** Compact 16-bin luminance histogram bar readout for the active specimen. */
export default function MiniHistogram({ lum }: Props) {
  const histogram = useMemo(() => buildLuminanceHistogram(lum), [lum])
  const heights = useMemo(() => histogramBarHeights(histogram), [histogram])
  const summary = formatHistogramReadout(histogram)

  return (
    <span className="meta-item meta-item--hist">
      <span className="meta-key">LUMA · CLIP {histogram.clippedPct.toFixed(1)}%</span>
      <span className="meta-value mono mini-hist-row">
        <span
          className="mini-hist"
          role="img"
          aria-label={`Luminance histogram. ${summary}`}
        >
          {heights.map((height, index) => (
            <span
              key={index}
              className="mini-hist-bar"
              style={{ height: `${histogram.max > 0 ? Math.max(4, height) : 0}%` }}
            />
          ))}
        </span>
        <span className="mini-hist-summary">{summary}</span>
      </span>
    </span>
  )
}
