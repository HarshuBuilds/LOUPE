/**
 * Pure split-wipe comparison helpers. The divider position is a fraction of
 * the light-table width, kept in 0..1 and free of DOM code so it can be tested.
 */
export const SPLIT_DEFAULT = 0.5
export const SPLIT_STEP = 0.02
export const SPLIT_COARSE_STEP = 0.1

export function clampSplitPosition(value: number): number {
  if (!Number.isFinite(value)) return SPLIT_DEFAULT
  return Math.min(1, Math.max(0, value))
}

export function splitPositionFromPointer(
  clientX: number,
  rect: { left: number; width: number },
): number {
  if (
    !Number.isFinite(clientX) ||
    !Number.isFinite(rect.left) ||
    !Number.isFinite(rect.width) ||
    rect.width <= 0
  ) {
    return SPLIT_DEFAULT
  }
  return clampSplitPosition((clientX - rect.left) / rect.width)
}

export function nudgeSplitPosition(current: number, delta: number): number {
  return clampSplitPosition(clampSplitPosition(current) + delta)
}
