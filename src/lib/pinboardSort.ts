import type { LensType, PinCard } from './types'
import { pinLensType } from './pinboardFilter.ts'

/**
 * Pure pinboard sort helpers. Kept free of DOM code so ordering can be unit
 * tested directly; every sorter returns a new array and never mutates input.
 */
export type PinSort = 'newest' | 'oldest' | 'specimen' | 'lens'

export const PIN_SORTS: ReadonlyArray<{ id: PinSort; label: string }> = [
  { id: 'newest', label: 'NEWEST' },
  { id: 'oldest', label: 'OLDEST' },
  { id: 'specimen', label: 'SPECIMEN' },
  { id: 'lens', label: 'LENS' },
]

const LENS_ORDER: Record<LensType, number> = {
  ela: 0,
  chroma: 1,
  dither: 2,
  sobel: 3,
}

/** Resolve the specimen label from the JSON payload, falling back to the subtitle. */
export function pinSpecimenName(pin: PinCard): string {
  const specimen = (pin.json as { specimen?: unknown } | undefined)?.specimen
  if (typeof specimen === 'string' && specimen.trim().length > 0) return specimen.trim()
  if (specimen && typeof specimen === 'object') {
    const name = (specimen as { name?: unknown }).name
    if (typeof name === 'string' && name.trim().length > 0) return name.trim()
  }
  return (pin.subtitle.split('·')[0] ?? '').trim()
}

function byCreatedDesc(a: PinCard, b: PinCard): number {
  return b.createdAt - a.createdAt || a.id.localeCompare(b.id)
}

function byCreatedAsc(a: PinCard, b: PinCard): number {
  return a.createdAt - b.createdAt || a.id.localeCompare(b.id)
}

export function sortPins(pins: readonly PinCard[], sort: PinSort): PinCard[] {
  const ordered = [...pins]
  switch (sort) {
    case 'oldest':
      return ordered.sort(byCreatedAsc)
    case 'specimen':
      return ordered.sort(
        (a, b) =>
          pinSpecimenName(a).localeCompare(pinSpecimenName(b), undefined, {
            sensitivity: 'base',
            numeric: true,
          }) || byCreatedDesc(a, b),
      )
    case 'lens':
      return ordered.sort(
        (a, b) => LENS_ORDER[pinLensType(a)] - LENS_ORDER[pinLensType(b)] || byCreatedDesc(a, b),
      )
    case 'newest':
    default:
      return ordered.sort(byCreatedDesc)
  }
}
