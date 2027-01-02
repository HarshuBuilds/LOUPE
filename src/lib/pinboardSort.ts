import type { LensType, PinCard } from './types'
import { pinLensType } from './pinboardFilter.ts'
import { isValidFingerprint } from './imageHash.ts'

/**
 * Pure pinboard sort and reorder helpers. Kept free of DOM code so ordering can
 * be unit tested directly; every helper returns a new array and never mutates
 * input.
 */
export type PinSort = 'newest' | 'oldest' | 'specimen' | 'lens' | 'manual'
export type PinMoveDirection = 'up' | 'down'

export const PIN_SORTS: ReadonlyArray<{ id: PinSort; label: string }> = [
  { id: 'newest', label: 'NEWEST' },
  { id: 'oldest', label: 'OLDEST' },
  { id: 'specimen', label: 'SPECIMEN' },
  { id: 'lens', label: 'LENS' },
  { id: 'manual', label: 'MANUAL' },
]

export const PIN_ORDER_STORAGE_KEY = 'loupe.pin-order.v1'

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

/**
 * Resolve a pin's dHash fingerprint from the card, falling back to its JSON
 * payload for older pins and imported bundles. Returns '' when absent.
 */
export function pinFingerprint(pin: PinCard): string {
  if (isValidFingerprint(pin.fingerprint)) return pin.fingerprint
  const json = pin.json as { specimen?: unknown; fingerprint?: unknown } | undefined
  if (isValidFingerprint(json?.fingerprint)) return json.fingerprint
  const specimen = json?.specimen
  if (specimen && typeof specimen === 'object') {
    const nested = (specimen as { fingerprint?: unknown }).fingerprint
    if (isValidFingerprint(nested)) return nested
  }
  return ''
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
    case 'manual':
      return ordered
    case 'newest':
    default:
      return ordered.sort(byCreatedDesc)
  }
}

/** Normalise raw stored order JSON; malformed entries become an empty list. */
export function parsePinOrder(raw: string | null): string[] {
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  const seen = new Set<string>()
  const order: string[] = []
  for (const entry of parsed) {
    if (typeof entry !== 'string' || entry.length === 0 || seen.has(entry)) continue
    seen.add(entry)
    order.push(entry)
  }
  return order
}

/** Serialise a card-id order for localStorage, dropping blanks and duplicates. */
export function serializePinOrder(order: readonly string[]): string {
  const seen = new Set<string>()
  const clean: string[] = []
  for (const id of order) {
    if (typeof id !== 'string' || id.length === 0 || seen.has(id)) continue
    seen.add(id)
    clean.push(id)
  }
  return JSON.stringify(clean)
}

/**
 * Apply a saved id order to the pins. Known ids follow the saved order; new or
 * unplaced pins keep their incoming position ahead of the saved block.
 */
export function applyPinOrder(pins: readonly PinCard[], order: readonly string[]): PinCard[] {
  if (!order.length) return [...pins]
  const rank = new Map<string, number>()
  order.forEach((id, index) => {
    if (typeof id === 'string' && id.length > 0 && !rank.has(id)) rank.set(id, index)
  })
  if (!rank.size) return [...pins]
  const unplaced = pins.filter((pin) => !rank.has(pin.id))
  const placed = pins
    .filter((pin) => rank.has(pin.id))
    .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0))
  return [...unplaced, ...placed]
}

/** Move one pin one step up or down; edge moves and unknown ids return a copy. */
export function movePin(
  pins: readonly PinCard[],
  id: string,
  direction: PinMoveDirection,
): PinCard[] {
  const next = [...pins]
  if (direction !== 'up' && direction !== 'down') return next
  const index = next.findIndex((pin) => pin.id === id)
  if (index < 0) return next
  const target = direction === 'up' ? index - 1 : index + 1
  if (target < 0 || target >= next.length) return next
  const current = next[index]
  next[index] = next[target]
  next[target] = current
  return next
}
