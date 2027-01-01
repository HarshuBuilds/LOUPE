import { useMemo, useState } from 'react'
import {
  HISTOGRAM_CHANNEL_NAMES,
  HISTOGRAM_CHANNEL_SHORT,
  buildChannelHistogram,
  buildLuminanceHistogram,
  cycleHistogramChannel,
  formatHistogramReadout,
  histogramBarHeights,
} from '../lib/luminanceHistogram'
import type { HistogramChannel } from '../lib/luminanceHistogram'

interface Props {
  /** Working luminance plane of the active specimen. */
  lum: Uint8Array
  /** Working canvas used to read per-channel RGB samples. */
  source?: HTMLCanvasElement | null
  /** Controlled channel mode; omit to let the toggle own its state. */
  channel?: HistogramChannel
  /** Controlled cycle handler; omit to cycle the internal state. */
  onCycle?: () => void
}

/** Compact 16-bin luminance / RGB histogram bar readout for the active specimen. */
export default function MiniHistogram({ lum, source, channel: channelProp, onCycle }: Props) {
  const [channelState, setChannelState] = useState<HistogramChannel>('luma')
  const channel = channelProp ?? channelState

  const pixels = useMemo(() => {
    if (!source) return null
    try {
      const ctx = source.getContext('2d')
      if (!ctx) return null
      return ctx.getImageData(0, 0, Math.max(1, source.width), Math.max(1, source.height)).data
    } catch {
      return null
    }
  }, [source])

  const activeChannel: HistogramChannel = channel !== 'luma' && pixels ? channel : 'luma'
  const histogram = useMemo(
    () =>
      activeChannel !== 'luma' && pixels
        ? buildChannelHistogram(pixels, activeChannel)
        : buildLuminanceHistogram(lum),
    [activeChannel, lum, pixels],
  )
  const heights = useMemo(() => histogramBarHeights(histogram), [histogram])
  const summary = formatHistogramReadout(histogram)
  const nextChannel = cycleHistogramChannel(channel)
  const channelName = HISTOGRAM_CHANNEL_NAMES[channel]

  const cycle = () => {
    if (onCycle) onCycle()
    else setChannelState((prev) => cycleHistogramChannel(prev))
  }

  return (
    <span className="meta-item meta-item--hist">
      <span className="meta-key">
        <button
          type="button"
          className="mini-hist-mode mono"
          onClick={cycle}
          disabled={!pixels}
          aria-label={`Histogram channel ${channelName}. Show ${HISTOGRAM_CHANNEL_NAMES[nextChannel]}`}
          aria-keyshortcuts="H"
          title="Cycle histogram channel (Luma, Red, Green, Blue) · H"
        >
          {HISTOGRAM_CHANNEL_SHORT[channel]}
        </button>
        {' · '}CLIP {histogram.clippedPct.toFixed(1)}%
      </span>
      <span className="meta-value mono mini-hist-row">
        <span
          className="mini-hist"
          role="img"
          aria-label={`${HISTOGRAM_CHANNEL_NAMES[activeChannel]} channel histogram. ${summary}`}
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
