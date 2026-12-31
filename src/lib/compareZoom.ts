/**
 * Pure zoom and reticle helpers for the side-by-side comparison panel. Kept
 * free of DOM code so presets, frame scaling and synced reticle coordinates
 * can be unit tested directly.
 */
import type { SamplePoint } from './compareSpecimens'

export type CompareZoomId = 'fit' | '1x' | '2x'

export interface CompareZoomPreset {
  id: CompareZoomId
  label: string
  /** CSS pixels per working pixel; null means fit the viewport. */
  factor: number | null
}

export const COMPARE_ZOOM_PRESETS: readonly CompareZoomPreset[] = [
  { id: 'fit', label: 'Fit', factor: null },
  { id: '1x', label: '1×', factor: 1 },
  { id: '2x', label: '2×', factor: 2 },
]

export const DEFAULT_COMPARE_ZOOM: CompareZoomId = 'fit'

export interface CompareSize {
  width: number
  height: number
}

export interface CompareZoomFrame {
  id: CompareZoomId
  label: string
  scale: number
  width: number
  height: number
}

export interface ReticleReading {
  /** Clamped normalised plate coordinate, 0..1. */
  x: number
  y: number
  /** Reticle position inside the zoomed frame, in CSS pixels. */
  left: number
  top: number
  /** Matching source pixel in the working canvas. */
  pixelX: number
  pixelY: number
}

/** Accept only a known preset id; anything else falls back to Fit. */
export function normalizeCompareZoom(value: string | null | undefined): CompareZoomId {
  return COMPARE_ZOOM_PRESETS.some((preset) => preset.id === value)
    ? (value as CompareZoomId)
    : DEFAULT_COMPARE_ZOOM
}

/** Step through the presets in display order, wrapping back to Fit. */
export function cycleCompareZoom(current: CompareZoomId): CompareZoomId {
  const id = normalizeCompareZoom(current)
  const index = COMPARE_ZOOM_PRESETS.findIndex((preset) => preset.id === id)
  return COMPARE_ZOOM_PRESETS[(index + 1) % COMPARE_ZOOM_PRESETS.length].id
}

export function compareZoomPreset(id: CompareZoomId): CompareZoomPreset {
  const normalized = normalizeCompareZoom(id)
  return COMPARE_ZOOM_PRESETS.find((preset) => preset.id === normalized) ?? COMPARE_ZOOM_PRESETS[0]
}

/** Scale that fits the whole source inside the viewport without cropping. */
export function fitZoomScale(source: { w: number; h: number }, viewport: CompareSize): number {
  const values = [source.w, source.h, viewport.width, viewport.height]
  if (!values.every((value) => Number.isFinite(value) && value > 0)) return 0
  return Math.min(viewport.width / source.w, viewport.height / source.h)
}

/** Size the zoomed canvas for a preset inside the measured viewport. */
export function compareZoomFrame(
  presetId: CompareZoomId,
  source: { w: number; h: number },
  viewport: CompareSize,
): CompareZoomFrame {
  const preset = compareZoomPreset(presetId)
  const scale = preset.factor === null ? fitZoomScale(source, viewport) : preset.factor
  if (!Number.isFinite(scale) || scale <= 0 || !(source.w > 0) || !(source.h > 0)) {
    return { id: preset.id, label: preset.label, scale: 0, width: 0, height: 0 }
  }
  return {
    id: preset.id,
    label: preset.label,
    scale,
    width: Math.max(1, Math.round(source.w * scale)),
    height: Math.max(1, Math.round(source.h * scale)),
  }
}

/**
 * Map the shared sample point onto a zoomed frame. Both plates use the same
 * normalised point, so the reticle stays in sync at every zoom level.
 */
export function reticleReading(
  point: SamplePoint | null,
  frame: CompareZoomFrame | null,
  specimen: { w: number; h: number },
): ReticleReading | null {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null
  const x = Math.min(1, Math.max(0, point.x))
  const y = Math.min(1, Math.max(0, point.y))
  const frameWidth = frame && Number.isFinite(frame.width) && frame.width > 0 ? frame.width : 0
  const frameHeight = frame && Number.isFinite(frame.height) && frame.height > 0 ? frame.height : 0
  return {
    x,
    y,
    left: Math.round(x * frameWidth),
    top: Math.round(y * frameHeight),
    pixelX: Math.round(x * Math.max(0, specimen.w - 1)),
    pixelY: Math.round(y * Math.max(0, specimen.h - 1)),
  }
}
