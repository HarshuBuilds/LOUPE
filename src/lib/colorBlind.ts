import { hexOf } from './opticsCore.ts'

/**
 * Pure colour-blindness simulation helpers. Linear-RGB matrices follow
 * Machado, Oliveira & Fernandes (2009) at full severity. Kept free of DOM code
 * so identity, bounds and deterministic shifts can be unit tested.
 */
export type ColorVisionMode = 'normal' | 'protanopia' | 'deuteranopia' | 'tritanopia'

export interface ColorVisionOption {
  id: ColorVisionMode
  label: string
  short: string
}

export const COLOR_VISION_MODES: readonly ColorVisionOption[] = [
  { id: 'normal', label: 'Normal', short: 'N' },
  { id: 'protanopia', label: 'Protanopia', short: 'P' },
  { id: 'deuteranopia', label: 'Deuteranopia', short: 'D' },
  { id: 'tritanopia', label: 'Tritanopia', short: 'T' },
]

export interface RgbColor {
  r: number
  g: number
  b: number
}

const SIMULATION_MATRICES: Record<Exclude<ColorVisionMode, 'normal'>, readonly number[][]> = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
}

const clampByte = (value: number) => Math.max(0, Math.min(255, Math.round(value)))

const toLinear = (value: number) => {
  const s = clampByte(value) / 255
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
}

const toSrgbByte = (value: number) => {
  const c = Math.max(0, Math.min(1, value))
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055
  return clampByte(s * 255)
}

/** Simulate one colour under a colour-vision mode. Normal returns it unchanged. */
export function simulateColor(r: number, g: number, b: number, mode: ColorVisionMode): RgbColor {
  if (mode === 'normal') return { r: clampByte(r), g: clampByte(g), b: clampByte(b) }
  const matrix = SIMULATION_MATRICES[mode]
  const lr = toLinear(r)
  const lg = toLinear(g)
  const lb = toLinear(b)
  return {
    r: toSrgbByte(matrix[0][0] * lr + matrix[0][1] * lg + matrix[0][2] * lb),
    g: toSrgbByte(matrix[1][0] * lr + matrix[1][1] * lg + matrix[1][2] * lb),
    b: toSrgbByte(matrix[2][0] * lr + matrix[2][1] * lg + matrix[2][2] * lb),
  }
}

/** Parse a 6-digit hex colour, with or without the leading hash. */
export function parseHexColor(hex: string): RgbColor | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) return null
  const value = match[1]
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16),
  }
}

/** Simulate a 6-digit hex colour and return an uppercase #RRGGBB string. */
export function simulateHexColor(hex: string, mode: ColorVisionMode): string {
  const rgb = parseHexColor(hex)
  if (!rgb) return '#000000'
  const simulated = simulateColor(rgb.r, rgb.g, rgb.b, mode)
  return hexOf(simulated.r, simulated.g, simulated.b)
}

/**
 * Simulate a palette, returning new entries with the simulated RGB and hex so
 * swatches and contrast badges preview the same transformed colours.
 */
export function simulatePalette<T extends RgbColor>(
  colors: readonly T[],
  mode: ColorVisionMode,
): Array<T & { hex: string }> {
  return colors.map((colour) => {
    const simulated = simulateColor(colour.r, colour.g, colour.b, mode)
    return { ...colour, ...simulated, hex: hexOf(simulated.r, simulated.g, simulated.b) }
  })
}
