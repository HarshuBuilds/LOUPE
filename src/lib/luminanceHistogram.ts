/**
 * Pure 16-bin luminance and per-channel RGB histograms plus clipping helpers.
 * Kept free of DOM code so tone splits, channel modes and clipping percentages
 * can be unit tested directly.
 */
export const HISTOGRAM_BINS = 16
/** Upper luminance bound (inclusive) for the shadow zone. */
export const SHADOW_MAX = 63
/** Lower luminance bound (inclusive) for the highlight zone. */
export const HIGHLIGHT_MIN = 192

export const HISTOGRAM_CHANNELS = ['luma', 'r', 'g', 'b'] as const
export type HistogramChannel = (typeof HISTOGRAM_CHANNELS)[number]

/** Compact labels for dense readouts. */
export const HISTOGRAM_CHANNEL_SHORT: Record<HistogramChannel, string> = {
  luma: 'LUMA',
  r: 'R',
  g: 'G',
  b: 'B',
}

/** Spoken labels for accessible summaries. */
export const HISTOGRAM_CHANNEL_NAMES: Record<HistogramChannel, string> = {
  luma: 'Luma',
  r: 'Red',
  g: 'Green',
  b: 'Blue',
}

export interface LuminanceHistogram {
  /** Pixel counts per 16-step luminance bin, dark to bright. */
  bins: number[]
  /** Number of finite samples that were counted. */
  total: number
  /** Mean luminance of counted samples, 0..255. */
  mean: number
  /** Largest bin count, used to scale bar heights. */
  max: number
  shadowsPct: number
  midtonesPct: number
  highlightsPct: number
  /** Samples clipped to pure black. */
  clippedShadowsPct: number
  /** Samples clipped to pure white. */
  clippedHighlightsPct: number
  /** Samples clipped at either end, 0..100. */
  clippedPct: number
}

interface HistogramAccumulator {
  bins: number[]
  total: number
  sum: number
  shadows: number
  midtones: number
  highlights: number
  clippedShadows: number
  clippedHighlights: number
}

const createAccumulator = (): HistogramAccumulator => ({
  bins: new Array<number>(HISTOGRAM_BINS).fill(0),
  total: 0,
  sum: 0,
  shadows: 0,
  midtones: 0,
  highlights: 0,
  clippedShadows: 0,
  clippedHighlights: 0,
})

const pct = (count: number, total: number) => (total > 0 ? (count / total) * 100 : 0)

function addSample(accumulator: HistogramAccumulator, raw: number): void {
  if (!Number.isFinite(raw)) return
  const value = Math.min(255, Math.max(0, Math.round(raw)))
  const bin = Math.min(HISTOGRAM_BINS - 1, Math.floor((value * HISTOGRAM_BINS) / 256))
  accumulator.bins[bin] += 1
  accumulator.total += 1
  accumulator.sum += value
  if (value <= SHADOW_MAX) accumulator.shadows += 1
  else if (value >= HIGHLIGHT_MIN) accumulator.highlights += 1
  else accumulator.midtones += 1
  if (value === 0) accumulator.clippedShadows += 1
  if (value === 255) accumulator.clippedHighlights += 1
}

function finishHistogram(accumulator: HistogramAccumulator): LuminanceHistogram {
  const histogram: LuminanceHistogram = {
    bins: accumulator.bins,
    total: accumulator.total,
    mean: 0,
    max: 0,
    shadowsPct: 0,
    midtonesPct: 0,
    highlightsPct: 0,
    clippedShadowsPct: 0,
    clippedHighlightsPct: 0,
    clippedPct: 0,
  }
  if (!histogram.total) return histogram
  histogram.max = histogram.bins.reduce((max, count) => Math.max(max, count), 0)
  histogram.mean = accumulator.sum / histogram.total
  histogram.shadowsPct = pct(accumulator.shadows, histogram.total)
  histogram.midtonesPct = pct(accumulator.midtones, histogram.total)
  histogram.highlightsPct = pct(accumulator.highlights, histogram.total)
  histogram.clippedShadowsPct = pct(accumulator.clippedShadows, histogram.total)
  histogram.clippedHighlightsPct = pct(accumulator.clippedHighlights, histogram.total)
  histogram.clippedPct = pct(
    accumulator.clippedShadows + accumulator.clippedHighlights,
    histogram.total,
  )
  return histogram
}

/** Build a 16-bin histogram from one luminance plane, ignoring invalid samples. */
export function buildLuminanceHistogram(lum: ArrayLike<number>): LuminanceHistogram {
  const accumulator = createAccumulator()
  if (!lum || !Number.isFinite(lum.length) || lum.length === 0) return finishHistogram(accumulator)
  for (let i = 0; i < lum.length; i++) addSample(accumulator, lum[i])
  return finishHistogram(accumulator)
}

/**
 * Build a 16-bin histogram for one channel from packed RGBA pixels. The luma
 * channel uses Rec. 709 weights (`0.2126 R + 0.7152 G + 0.0722 B`), while `r`,
 * `g` and `b` read their own byte. Incomplete trailing pixels and non-finite
 * samples are ignored.
 */
export function buildChannelHistogram(
  pixels: ArrayLike<number>,
  channel: HistogramChannel,
): LuminanceHistogram {
  const accumulator = createAccumulator()
  if (!pixels || !Number.isFinite(pixels.length) || pixels.length < 4) {
    return finishHistogram(accumulator)
  }
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const r = pixels[i]
    const g = pixels[i + 1]
    const b = pixels[i + 2]
    if (channel === 'luma') {
      if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) continue
      addSample(accumulator, 0.2126 * r + 0.7152 * g + 0.0722 * b)
    } else {
      addSample(accumulator, channel === 'r' ? r : channel === 'g' ? g : b)
    }
  }
  return finishHistogram(accumulator)
}

/** Build all four per-channel histograms in one call. */
export function buildChannelHistograms(
  pixels: ArrayLike<number>,
): Record<HistogramChannel, LuminanceHistogram> {
  return {
    luma: buildChannelHistogram(pixels, 'luma'),
    r: buildChannelHistogram(pixels, 'r'),
    g: buildChannelHistogram(pixels, 'g'),
    b: buildChannelHistogram(pixels, 'b'),
  }
}

/** Step to the next or previous histogram channel, wrapping at both ends. */
export function cycleHistogramChannel(
  current: HistogramChannel,
  step: number = 1,
): HistogramChannel {
  const index = HISTOGRAM_CHANNELS.indexOf(current)
  const base = index < 0 ? 0 : index
  const offset = Number.isFinite(step) ? Math.trunc(step) : 1
  const next = (((base + offset) % HISTOGRAM_CHANNELS.length) + HISTOGRAM_CHANNELS.length) % HISTOGRAM_CHANNELS.length
  return HISTOGRAM_CHANNELS[next]
}

/** Bar heights as 0..100 percentages of the largest bin, for compact charts. */
export function histogramBarHeights(histogram: LuminanceHistogram): number[] {
  return histogram.bins.map((count) =>
    histogram.max > 0 ? Math.round((count / histogram.max) * 100) : 0,
  )
}

/** One-line tone and clipping summary, e.g. `SH 25% · MID 50% · HI 25% · CLIP 12.5%`. */
export function formatHistogramReadout(histogram: LuminanceHistogram): string {
  const tone = (value: number) => `${Math.round(value)}%`
  return [
    `SH ${tone(histogram.shadowsPct)}`,
    `MID ${tone(histogram.midtonesPct)}`,
    `HI ${tone(histogram.highlightsPct)}`,
    `CLIP ${histogram.clippedPct.toFixed(1)}%`,
  ].join(' · ')
}
