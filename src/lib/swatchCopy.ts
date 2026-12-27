import { formatOklch, hexOf } from './opticsCore.ts'

/**
 * Pure formatting helpers for copying individual palette swatches. Kept free of
 * DOM code so the clipboard strings and labels can be unit tested directly.
 */
export type SwatchFormat = 'hex' | 'oklch'

export interface SwatchColor {
  r: number
  g: number
  b: number
  hex?: string
}

const HEX_PATTERN = /^#[0-9a-f]{6}$/i

export function swatchHex(colour: SwatchColor): string {
  if (typeof colour.hex === 'string' && HEX_PATTERN.test(colour.hex)) {
    return colour.hex.toUpperCase()
  }
  return hexOf(colour.r, colour.g, colour.b)
}

export function swatchOklch(colour: SwatchColor): string {
  return formatOklch(colour.r, colour.g, colour.b)
}

export function swatchValue(colour: SwatchColor, format: SwatchFormat): string {
  return format === 'oklch' ? swatchOklch(colour) : swatchHex(colour)
}

export function swatchCopyLabel(colour: SwatchColor, format: SwatchFormat, index?: number): string {
  const position = index === undefined ? 'palette swatch' : `palette swatch ${index + 1}`
  const label = format === 'oklch' ? 'OKLCH' : 'HEX'
  return `Copy ${label} ${swatchValue(colour, format)} for ${position}`
}

export function swatchCopiedFeedback(format: SwatchFormat): string {
  return format === 'oklch' ? 'OKLCH COPIED' : 'HEX COPIED'
}
