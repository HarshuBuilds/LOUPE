/**
 * Pure helpers for the side-by-side specimen comparison panel. Kept free of
 * DOM code so companion choice, fallback and pointer mapping can be tested.
 */
export interface SamplePoint {
  /** Normalised horizontal position on a plate, 0..1. */
  x: number
  /** Normalised vertical position on a plate, 0..1. */
  y: number
}

export interface SizedSpecimen {
  w: number
  h: number
  nativeWidth: number
  nativeHeight: number
}

/** Every specimen except the active one, in tray order. */
export function companionCandidates<T extends { id: string }>(
  specimens: readonly T[],
  activeId: string | null | undefined,
): T[] {
  return specimens.filter((specimen) => specimen.id !== activeId)
}

/**
 * Pick the companion id. A requested companion wins when it still exists and
 * is not the active specimen; otherwise fall back to the next specimen after
 * the active one, wrapping around the tray. Returns null when there is no
 * other specimen to compare.
 */
export function resolveCompanionId<T extends { id: string }>(
  specimens: readonly T[],
  activeId: string | null | undefined,
  requestedId?: string | null,
): string | null {
  if (!specimens.length) return null
  const candidates = companionCandidates(specimens, activeId)
  if (!candidates.length) return null
  if (requestedId) {
    const requested = candidates.find((specimen) => specimen.id === requestedId)
    if (requested) return requested.id
  }
  const activeIndex = specimens.findIndex((specimen) => specimen.id === activeId)
  if (activeIndex < 0) return candidates[0].id
  for (let step = 1; step < specimens.length; step++) {
    const candidate = specimens[(activeIndex + step) % specimens.length]
    if (candidate.id !== activeId) return candidate.id
  }
  return null
}

/** Map a pointer event onto a normalised plate coordinate, clamped to 0..1. */
export function samplePointFromPointer(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): SamplePoint | null {
  if (
    !Number.isFinite(clientX) ||
    !Number.isFinite(clientY) ||
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.top) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return null
  }
  const x = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
  const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height))
  return { x, y }
}

/** Map one synced sample point onto a specimen's working and native pixels. */
export function pixelAtSample(
  point: SamplePoint | null,
  specimen: SizedSpecimen,
): { x: number; y: number; nativeX: number; nativeY: number } | null {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null
  const x = Math.min(1, Math.max(0, point.x))
  const y = Math.min(1, Math.max(0, point.y))
  return {
    x: Math.round(x * Math.max(0, specimen.w - 1)),
    y: Math.round(y * Math.max(0, specimen.h - 1)),
    nativeX: Math.round(x * Math.max(0, specimen.nativeWidth - 1)),
    nativeY: Math.round(y * Math.max(0, specimen.nativeHeight - 1)),
  }
}
