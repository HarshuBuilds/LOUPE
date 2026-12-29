import type { LensType, PinCard } from './types'

/**
 * Pure pinboard filter helpers. Kept free of DOM code so the lens-type
 * classification and filtering can be unit tested directly.
 */
export type PinFilter = 'all' | 'ela' | 'chroma' | 'dither' | 'sobel'

export const PIN_FILTERS: ReadonlyArray<{ id: PinFilter; label: string }> = [
  { id: 'all', label: 'ALL' },
  { id: 'ela', label: 'ELA' },
  { id: 'chroma', label: 'CHROMATIC' },
  { id: 'dither', label: 'DITHER' },
  { id: 'sobel', label: 'EXIF' },
]

const LENS_TYPES: readonly string[] = ['ela', 'chroma', 'dither', 'sobel']

function isLensType(value: unknown): value is LensType {
  return typeof value === 'string' && LENS_TYPES.includes(value)
}

/** Resolve a pin's lens type, falling back to its JSON payload for old pins. */
export function pinLensType(pin: PinCard): LensType {
  if (isLensType(pin.lensType)) return pin.lensType
  const json = pin.json as { kind?: unknown; lens?: { type?: unknown } } | undefined
  if (json?.kind === 'loupe.swatch') return 'chroma'
  if (isLensType(json?.lens?.type)) return json.lens.type
  return 'ela'
}

export function pinMatchesFilter(pin: PinCard, filter: PinFilter): boolean {
  return filter === 'all' || pinLensType(pin) === filter
}

function collectText(value: unknown, out: string[], depth = 0): void {
  if (depth > 6) return
  if (typeof value === 'string') {
    out.push(value)
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectText(item, out, depth + 1)
    return
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) collectText(item, out, depth + 1)
  }
}

/** Flattened, lower-cased haystack: labels plus every string in the card JSON. */
export function pinSearchText(pin: PinCard): string {
  const parts: string[] = [pin.title, pin.subtitle, pin.css, pin.note ?? '']
  collectText(pin.json, parts)
  return parts.join(' ').toLowerCase()
}

export function pinMatchesQuery(pin: PinCard, query: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return true
  const haystack = pinSearchText(pin)
  return terms.every((term) => haystack.includes(term))
}

export function filterPins(
  pins: readonly PinCard[],
  filter: PinFilter,
  query = '',
): PinCard[] {
  return pins.filter((pin) => pinMatchesFilter(pin, filter) && pinMatchesQuery(pin, query))
}

export function pinFilterCounts(pins: readonly PinCard[]): Record<PinFilter, number> {
  const counts: Record<PinFilter, number> = {
    all: pins.length,
    ela: 0,
    chroma: 0,
    dither: 0,
    sobel: 0,
  }
  for (const pin of pins) counts[pinLensType(pin)]++
  return counts
}
