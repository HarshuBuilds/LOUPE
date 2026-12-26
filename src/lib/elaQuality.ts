/** Recompression quality presets for the ELA lens, as percentages. */
export const ELA_QUALITY_PRESETS = [75, 85, 92, 95] as const
export const MIN_ELA_QUALITY = 50
export const MAX_ELA_QUALITY = 98
export const DEFAULT_ELA_QUALITY = 75

export function clampElaQuality(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_ELA_QUALITY
  return Math.min(MAX_ELA_QUALITY, Math.max(MIN_ELA_QUALITY, Math.round(value)))
}
