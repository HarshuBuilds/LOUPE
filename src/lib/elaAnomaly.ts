/**
 * Pure ELA anomaly-region helpers. Scan the raw error-level buffer on a coarse
 * grid, keep the hottest separated cells and format them as compact readouts.
 * Kept free of DOM code so detection and formatting can be unit tested.
 */
export interface ElaAnomalyRegion {
  /** Normalised bounding box in photo space, 0..1. */
  x: number
  y: number
  width: number
  height: number
  /** Mean amplified delta inside the region as a percentage of 255. */
  deltaPct: number
  /** Region mean divided by the image median. */
  ratio: number
}

export const ELA_ANOMALY_MAX_REGIONS = 2
const GRID_SIZE = 12
const MIN_SEPARATION = 0.25

const clamp01 = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0)

/** Find the top separated ELA hot cells, ranked by ratio against the image median. */
export function findElaAnomalyRegions(
  raw: Uint8Array,
  w: number,
  h: number,
  limit: number = ELA_ANOMALY_MAX_REGIONS,
): ElaAnomalyRegion[] {
  if (!raw.length || w <= 0 || h <= 0 || limit <= 0) return []
  const pixels = w * h
  const stride = Math.max(1, Math.floor(pixels / 8000))
  const samples: number[] = []
  for (let p = 0; p < pixels; p += stride) {
    const i = p * 3
    if (i + 2 >= raw.length) break
    samples.push((raw[i] + raw[i + 1] + raw[i + 2]) / 3)
  }
  if (!samples.length) return []
  samples.sort((a, b) => a - b)
  const median = Math.max(samples[Math.floor(samples.length / 2)] ?? 0, 1)

  const cols = Math.min(GRID_SIZE, Math.max(1, Math.floor(w / 8)))
  const rows = Math.min(GRID_SIZE, Math.max(1, Math.floor(h / 8)))
  const cells: ElaAnomalyRegion[] = []
  for (let gy = 0; gy < rows; gy++) {
    const y0 = Math.floor((gy * h) / rows)
    const y1 = Math.min(h, Math.max(y0 + 1, Math.floor(((gy + 1) * h) / rows)))
    for (let gx = 0; gx < cols; gx++) {
      const x0 = Math.floor((gx * w) / cols)
      const x1 = Math.min(w, Math.max(x0 + 1, Math.floor(((gx + 1) * w) / cols)))
      const cellStep = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 120)))
      let sum = 0
      let count = 0
      for (let y = y0; y < y1; y += cellStep) {
        for (let x = x0; x < x1; x += cellStep) {
          const i = (y * w + x) * 3
          if (i + 2 >= raw.length) continue
          sum += (raw[i] + raw[i + 1] + raw[i + 2]) / 3
          count++
        }
      }
      if (!count) continue
      const mean = sum / count
      cells.push({
        x: x0 / w,
        y: y0 / h,
        width: (x1 - x0) / w,
        height: (y1 - y0) / h,
        deltaPct: (mean / 255) * 100,
        ratio: mean / median,
      })
    }
  }

  cells.sort(
    (a, b) =>
      b.ratio - a.ratio ||
      b.deltaPct - a.deltaPct ||
      a.y - b.y ||
      a.x - b.x,
  )
  const picked: ElaAnomalyRegion[] = []
  for (const cell of cells) {
    if (picked.length >= limit) break
    const cx = cell.x + cell.width / 2
    const cy = cell.y + cell.height / 2
    const tooClose = picked.some((region) => {
      const px = region.x + region.width / 2
      const py = region.y + region.height / 2
      return Math.hypot(cx - px, cy - py) < MIN_SEPARATION
    })
    if (!tooClose) picked.push(cell)
  }
  return picked
}

/** Compact single-line readout of one region's position, box and delta score. */
export function formatElaAnomalyRegion(region: ElaAnomalyRegion, rank?: number): string {
  const cx = clamp01(region.x + region.width / 2)
  const cy = clamp01(region.y + region.height / 2)
  const widthPct = Math.max(1, Math.round(clamp01(region.width) * 100))
  const heightPct = Math.max(1, Math.round(clamp01(region.height) * 100))
  const delta = Number.isFinite(region.deltaPct) ? Math.max(0, region.deltaPct).toFixed(1) : '0.0'
  const ratio = Number.isFinite(region.ratio) ? Math.max(0, region.ratio).toFixed(2) : '0.00'
  const prefix = rank === undefined ? '' : `R${rank} `
  return `${prefix}X ${Math.round(cx * 100)}% Y ${Math.round(cy * 100)}% · BOX ${widthPct}%×${heightPct}% · Δ ${delta}% · ${ratio}×`
}

/** Format the leading anomaly regions as readout lines. */
export function formatElaAnomalyReadout(
  regions: readonly ElaAnomalyRegion[],
  limit: number = ELA_ANOMALY_MAX_REGIONS,
): string[] {
  return regions
    .slice(0, Math.max(0, limit))
    .map((region, index) => formatElaAnomalyRegion(region, index + 1))
}
