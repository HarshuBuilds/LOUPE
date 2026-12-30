/**
 * Pure helpers for the Reset workspace control. Storage and URL handling stay
 * behind small interfaces so the reset plan can be unit tested without a
 * browser.
 */
export const PIN_STORAGE_KEY = 'loupe.pins.v1'
export const DEFAULT_WORKSPACE_THEME = 'darkroom'

export interface ResettableStorage {
  removeItem(key: string): void
}

/** Remove the stored pinboard key; returns false when storage is missing or blocked. */
export function clearPinnedStorage(
  storage: ResettableStorage | null | undefined,
  key: string = PIN_STORAGE_KEY,
): boolean {
  if (!storage) return false
  try {
    storage.removeItem(key)
    return true
  } catch {
    return false
  }
}

/** The default mounted specimen after a reset: the forensic plate, else the first. */
export function defaultSpecimenAfterReset<T extends { forensic?: unknown }>(
  specimens: readonly T[],
): T | null {
  return specimens.find((specimen) => Boolean(specimen.forensic)) ?? specimens[0] ?? null
}

/** Strip the URL hash while keeping the current path and query string. */
export function cleanWorkspaceUrl(pathname: string, search: string): string {
  return `${pathname}${search}`
}
