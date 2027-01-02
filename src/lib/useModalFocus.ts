import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { focusWrapIndex, modalFocusableElements } from './modalFocus.ts'

export interface ModalFocusOptions<T extends HTMLElement> {
  open: boolean
  onClose: () => void
  containerRef: RefObject<T | null>
  /** Control focused when the dialog opens; defaults to the first focusable one. */
  initialFocusRef?: RefObject<HTMLElement | null>
  /** Extra keys that close the dialog, such as `?` or `F1` on the shortcut sheet. */
  closeKeys?: readonly string[]
  /** Stop Escape from reaching other window listeners when it closes the modal. */
  stopEscapePropagation?: boolean
}

/**
 * Modal focus lifecycle for portal dialogs. Saves the trigger element when the
 * dialog opens, moves focus inside, keeps Tab / Shift+Tab cycling inside the
 * container and restores focus to the trigger when the dialog closes.
 */
export function useModalFocus<T extends HTMLElement>({
  open,
  onClose,
  containerRef,
  initialFocusRef,
  closeKeys,
  stopEscapePropagation = false,
}: ModalFocusOptions<T>): void {
  const restoreRef = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)
  const closeKeysRef = useRef(closeKeys)
  const stopEscapeRef = useRef(stopEscapePropagation)
  onCloseRef.current = onClose
  closeKeysRef.current = closeKeys
  stopEscapeRef.current = stopEscapePropagation

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement
    restoreRef.current = previous instanceof HTMLElement ? previous : null

    const container = containerRef.current
    const focusable = modalFocusableElements(container)
    const initial = initialFocusRef?.current ?? focusable[0] ?? container
    initial?.focus?.()

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || closeKeysRef.current?.includes(event.key)) {
        event.preventDefault()
        if (stopEscapeRef.current) event.stopPropagation()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return

      const targets = modalFocusableElements(containerRef.current)
      if (!targets.length) {
        event.preventDefault()
        containerRef.current?.focus?.()
        return
      }
      const activeIndex = targets.indexOf(document.activeElement as HTMLElement)
      const target = focusWrapIndex(targets.length, activeIndex, event.shiftKey)
      if (target === null) return
      event.preventDefault()
      targets[target]?.focus()
    }

    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      const restore = restoreRef.current
      restoreRef.current = null
      if (restore && restore.isConnected !== false) restore.focus?.()
    }
  }, [open, containerRef, initialFocusRef])
}
