import type { DitherMode, LensState, LensType } from './types'

/**
 * Pure optical lens presets. Each preset describes one-click parameters for
 * the tunable lens types; `presetPatch` maps them onto the active lens only.
 */
export type LensPresetId = 'default' | 'high-contrast-forensics' | 'print-dither'

export interface LensPresetValues {
  gain: number
  elaQuality: number
  threshold: number
  dotScale: number
  mode: DitherMode
}

export interface LensPreset {
  id: LensPresetId
  /** Human-readable name used on the control and in accessible labels. */
  label: string
  /** Short one-line hint for the button tooltip. */
  hint: string
  values: LensPresetValues
}

export type PresetPatch = Partial<LensPresetValues>
export type PresetLens = Pick<LensState, 'gain' | 'elaQuality' | 'threshold' | 'dotScale' | 'mode'>

export const LENS_PRESETS: readonly LensPreset[] = [
  {
    id: 'default',
    label: 'Default',
    hint: 'Reset the active lens to studio baseline parameters',
    values: { gain: 22, elaQuality: 75, threshold: 128, dotScale: 2, mode: 'bayer' },
  },
  {
    id: 'high-contrast-forensics',
    label: 'High-Contrast Forensics',
    hint: 'Raise ELA gain and quality for stronger splice contrast',
    values: { gain: 36, elaQuality: 92, threshold: 160, dotScale: 2, mode: 'bayer' },
  },
  {
    id: 'print-dither',
    label: 'Print Dither',
    hint: 'Coarse Atkinson halftone dots for print proofs',
    values: { gain: 22, elaQuality: 75, threshold: 96, dotScale: 4, mode: 'atkinson' },
  },
]

/** Parameters a preset changes for one lens type. Chroma has no tuning values. */
export function presetPatch(preset: LensPreset, type: LensType): PresetPatch {
  switch (type) {
    case 'ela':
      return { gain: preset.values.gain, elaQuality: preset.values.elaQuality }
    case 'dither':
      return {
        threshold: preset.values.threshold,
        dotScale: preset.values.dotScale,
        mode: preset.values.mode,
      }
    case 'sobel':
      return { threshold: preset.values.threshold }
    case 'chroma':
      return {}
  }
}

const PATCH_KEYS: ReadonlyArray<keyof LensPresetValues> = [
  'gain',
  'elaQuality',
  'threshold',
  'dotScale',
  'mode',
]

/** True when every parameter a preset controls already matches the lens. */
export function presetMatches(preset: LensPreset, lens: PresetLens, type: LensType): boolean {
  const patch = presetPatch(preset, type)
  const keys = PATCH_KEYS.filter((key) => patch[key] !== undefined)
  if (!keys.length) return false
  return keys.every((key) => lens[key] === patch[key])
}

/** The first matching preset for the lens, or null when parameters are custom. */
export function activePresetId(lens: PresetLens, type: LensType): LensPresetId | null {
  for (const preset of LENS_PRESETS) {
    if (presetMatches(preset, lens, type)) return preset.id
  }
  return null
}

export function lensPresetById(id: LensPresetId): LensPreset | undefined {
  return LENS_PRESETS.find((preset) => preset.id === id)
}
