/**
 * Pure Sobel edge-threshold helpers. Kept free of DOM and canvas code so the
 * presets and the edge strength curve can be unit tested directly.
 */
export type SobelPresetId = 'soft' | 'standard' | 'crisp'

export const MIN_SOBEL_THRESHOLD = 0
export const MAX_SOBEL_THRESHOLD = 255
export const DEFAULT_SOBEL_THRESHOLD = 128

export const SOBEL_PRESETS: ReadonlyArray<{
  id: SobelPresetId
  label: string
  threshold: number
}> = [
  { id: 'soft', label: 'SOFT', threshold: 96 },
  { id: 'standard', label: 'STANDARD', threshold: 128 },
  { id: 'crisp', label: 'CRISP', threshold: 160 },
]

export function clampSobelThreshold(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SOBEL_THRESHOLD
  return Math.min(MAX_SOBEL_THRESHOLD, Math.max(MIN_SOBEL_THRESHOLD, Math.round(value)))
}

export function sobelPresetOf(threshold: number): SobelPresetId | null {
  return SOBEL_PRESETS.find((preset) => preset.threshold === threshold)?.id ?? null
}

export function sobelPresetLabel(threshold: number): string {
  return SOBEL_PRESETS.find((preset) => preset.threshold === threshold)?.label ?? 'CUSTOM'
}

/**
 * Map a raw Sobel magnitude (0..255+) to a display magnitude. Edges weaker than
 * the threshold collapse to zero; stronger edges rescale across the full range.
 */
export function sobelEdgeStrength(magnitude: number, threshold: number): number {
  const cutoff = clampSobelThreshold(threshold)
  if (!Number.isFinite(magnitude) || magnitude <= cutoff) return 0
  if (cutoff >= MAX_SOBEL_THRESHOLD) return 0
  return Math.min(255, ((magnitude - cutoff) / (MAX_SOBEL_THRESHOLD - cutoff)) * 255)
}
