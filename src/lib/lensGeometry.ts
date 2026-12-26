import type { Layout, LensState, Specimen } from './types'

/**
 * The single authoritative lens → working-canvas rectangle. Every filter,
 * magnifier and sampler derives from this, so a lens can never drift against
 * the base photograph at any window size.
 */
export function sourceRectOf(
  lens: LensState,
  specimen: Pick<Specimen, 'w' | 'h'>,
  layout: Layout,
): { x: number; y: number; w: number; h: number; cx: number; cy: number; r: number } {
  const cx = lens.x * specimen.w
  const cy = lens.y * specimen.h
  const r = Math.min(lens.radius / Math.max(0.0001, layout.scale), Math.min(specimen.w, specimen.h) / 2)
  const x = Math.max(0, Math.min(specimen.w - 2 * r, cx - r))
  const y = Math.max(0, Math.min(specimen.h - 2 * r, cy - r))
  return { x, y, w: r * 2, h: r * 2, cx: x + r, cy: y + r, r }
}

/**
 * Clamp a lens centre so its glass stays inside the sourceRectOf bounds for
 * the current layout. Uses the same fit scaling as the light table frame.
 */
export function clampLensToSource(
  lens: LensState,
  specimen: Pick<Specimen, 'w' | 'h'>,
  layout: Layout,
): { x: number; y: number } {
  const fit = Math.max(0.5, Math.min(1, layout.width / 900))
  const src = sourceRectOf({ ...lens, radius: lens.radius * fit }, specimen, layout)
  const ex = Math.min(0.5, src.r / Math.max(1, specimen.w))
  const ey = Math.min(0.5, src.r / Math.max(1, specimen.h))
  return {
    x: Math.min(1 - ex, Math.max(ex, lens.x)),
    y: Math.min(1 - ey, Math.max(ey, lens.y)),
  }
}
