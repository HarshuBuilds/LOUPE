/**
 * Pure 16-bin luminance histogram and clipping helper. Kept free of DOM code
 * so tone splits and clipping percentages can be unit tested directly.
 */
export const HISTOGRAM_BINS = 16
/** Upper luminance bound (inclusive) for the shadow zone. */
export const SHADOW_MAX = 63
/** Lower luminance bound (inclusive) for the highlight zone. */
export const HIGHLIGHT_MIN = 192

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

const emptyHistogram = (): LuminanceHistogram => ({
  bins: new Array<number>(HISTOGRAM_BINS).fill(0),
  total: 0,
  mean: 0,
  max: 0,
  shadowsPct: 0,
  midtonesPct: 0,
  highlightsPct: 0,
  clippedShadowsPct: 0,
  clippedHighlightsPct: 0,
  clippedPct: 0,
})

const pct = (count: number, total: number) => (total > 0 ? (count / total) * 100 : 0)

/** Build a 16-bin histogram from one luminance plane, ignoring invalid samples. */
export function buildLuminanceHistogram(lum: ArrayLike<number>): LuminanceHistogram {
  const histogram = emptyHistogram()
  if (!lum || !Number.isFinite(lum.length) || lum.length === 0) return histogram

  let sum = 0
  let shadows = 0
  let midtones = 0
  let highlights = 0
  let clippedShadows = 0
  let clippedHighlights = 0

  for (let i = 0; i < lum.length; i++) {
    const raw = lum[i]
    if (!Number.isFinite(raw)) continue
    const value = Math.min(255, Math.max(0, Math.round(raw)))
    const bin = Math.min(HISTOGRAM_BINS - 1, Math.floor((value * HISTOGRAM_BINS) / 256))
    histogram.bins[bin] += 1
    histogram.total += 1
    sum += value
    if (value <= SHADOW_MAX) shadows += 1
    else if (value >= HIGHLIGHT_MIN) highlights += 1
    else midtones += 1
    if (value === 0) clippedShadows += 1
    if (value === 255) clippedHighlights += 1
  }

  if (!histogram.total) return histogram
  histogram.max = histogram.bins.reduce((max, count) => Math.max(max, count), 0)
  histogram.mean = sum / histogram.total
  histogram.shadowsPct = pct(shadows, histogram.total)
  histogram.midtonesPct = pct(midtones, histogram.total)
  histogram.highlightsPct = pct(highlights, histogram.total)
  histogram.clippedShadowsPct = pct(clippedShadows, histogram.total)
  histogram.clippedHighlightsPct = pct(clippedHighlights, histogram.total)
  histogram.clippedPct = pct(clippedShadows + clippedHighlights, histogram.total)
  return histogram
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
