/**
 * Pure formatters for the compact lab telemetry readout. Kept free of DOM
 * code so the dimension chain and millisecond labels can be unit tested.
 */
export interface TelemetryInput {
  nativeWidth: number
  nativeHeight: number
  workingWidth: number
  workingHeight: number
  decodeMs?: number | null
  elaMs?: number | null
}

export interface TelemetryReadout {
  /** Source to working canvas chain, e.g. `4000×3000 → 1400×1050 px`. */
  dimensions: string
  /** Last decode and ELA processing times, e.g. `DECODE 82 ms · ELA 146 ms`. */
  processing: string
}

export function formatDimensionChain(
  nativeWidth: number,
  nativeHeight: number,
  workingWidth: number,
  workingHeight: number,
): string {
  const edges = [nativeWidth, nativeHeight, workingWidth, workingHeight]
  if (edges.some((value) => !Number.isFinite(value) || value <= 0)) return '—'
  const [nw, nh, ww, wh] = edges.map((value) => Math.round(value))
  return `${nw}×${nh} → ${ww}×${wh} px`
}

export function formatMs(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '—'
  if (ms >= 100) return `${Math.round(ms)} ms`
  const rounded = Math.round(ms * 10) / 10
  return `${rounded} ms`
}

export function formatProcessingTimes(
  decodeMs?: number | null,
  elaMs?: number | null,
): string {
  return `DECODE ${formatMs(decodeMs)} · ELA ${formatMs(elaMs)}`
}

export function buildLabTelemetry(input: TelemetryInput): TelemetryReadout {
  return {
    dimensions: formatDimensionChain(
      input.nativeWidth,
      input.nativeHeight,
      input.workingWidth,
      input.workingHeight,
    ),
    processing: formatProcessingTimes(input.decodeMs, input.elaMs),
  }
}
