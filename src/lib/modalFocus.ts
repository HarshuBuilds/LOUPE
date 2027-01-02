/**
 * Pure modal focus helpers shared by the shortcut sheet and the report preview
 * modal. Focus-cycle maths is kept free of DOM code so it can be unit tested.
 */
export const MODAL_FOCUSABLE_SELECTOR =
  'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

export interface FocusCandidate {
  hasAttribute(name: string): boolean
  getAttribute?(name: string): string | null
}

/** A candidate is usable when it is not disabled, hidden or aria-hidden. */
export function isFocusableCandidate(element: FocusCandidate): boolean {
  if (element.hasAttribute('disabled') || element.hasAttribute('hidden')) return false
  return element.getAttribute?.('aria-hidden') !== 'true'
}

/** Collect the currently usable focus targets inside a dialog container. */
export function modalFocusableElements(container: ParentNode | null): HTMLElement[] {
  if (!container) return []
  return Array.from(
    container.querySelectorAll<HTMLElement>(MODAL_FOCUSABLE_SELECTOR),
  ).filter((element) => isFocusableCandidate(element))
}

/**
 * Index that Tab / Shift+Tab should land on when focus would leave the dialog,
 * or null when the browser can move focus normally inside it. `activeIndex` is
 * -1 when focus is outside the focusable list, in which case focus is pulled
 * back to the first control (or the last one for Shift+Tab).
 */
export function focusWrapIndex(
  count: number,
  activeIndex: number,
  shiftKey: boolean,
): number | null {
  if (!Number.isFinite(count) || count <= 0) return null
  const total = Math.trunc(count)
  const index = Number.isFinite(activeIndex) ? Math.trunc(activeIndex) : -1
  if (index < 0 || index >= total) return shiftKey ? total - 1 : 0
  if (shiftKey && index === 0) return total - 1
  if (!shiftKey && index === total - 1) return 0
  return null
}
