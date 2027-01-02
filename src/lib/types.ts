export type LensType = 'ela' | 'chroma' | 'dither' | 'sobel'
export type DitherMode = 'bayer' | 'atkinson'
export type DitherTone = 'shadow' | 'mid' | 'highlight'
export type ThemeName = 'darkroom' | 'daylight'

export interface LensState {
  id: string
  type: LensType
  /** Centre of the lens, normalised against the displayed photograph (0..1). */
  x: number
  y: number
  /** Glass radius in CSS pixels (aperture diameter is 2 × radius). */
  radius: number
  /** ELA gain, 10..40 */
  gain: number
  /** ELA JPEG recompression quality, 50..98 */
  elaQuality: number
  /** Dither luminance threshold, 0..255 */
  threshold: number
  /** Dither dot size in source pixels, 1..6 */
  dotScale: number
  mode: DitherMode
  /** Stacking order. Highest renders last, on top of every other lens. */
  z: number
  /** Degrees the bezel scale has been turned by the wheel. */
  rotation: number
}

export interface DitherOptions {
  dotScale: number
  threshold: number
  ink: [number, number, number]
  paper: [number, number, number]
  mode: DitherMode
}

export interface PaletteColor {
  hex: string
  r: number
  g: number
  b: number
  share: number
  /** Normalised position of the sampled cluster inside the lens circle. */
  nx: number
  ny: number
}

export interface ExifEntry {
  label: string
  value: string
  risk?: boolean
}

export interface SpecimenProvenance {
  title: string
  page: string
  license: string
  usage: string
  artist: string
}

export interface SpliceBox {
  left: number
  top: number
  width: number
  height: number
  label?: string
  /** ELA ratio measured for this box, when the prep script recorded one. */
  elaRatio?: number
}

export interface ForensicInfo {
  spliceBox: SpliceBox
  /** Every doctored region. Falls back to [spliceBox] when absent. */
  spliceBoxes?: SpliceBox[]
  ela: { boxMean: number; median: number; ratio: number; p99?: number }
}

export interface Specimen {
  id: string
  filename: string
  label: string
  role: string
  bytes: number
  /** Original file bytes, kept for native-resolution exports. */
  source?: Blob
  nativeWidth: number
  nativeHeight: number
  /** Milliseconds spent decoding and preparing the working canvas. */
  decodeMs?: number
  w: number
  h: number
  work: HTMLCanvasElement
  lum: Uint8Array
  /** 64-bit dHash hex fingerprint of the working pixels. */
  fingerprint?: string
  exif: ExifEntry[]
  tagCount: number
  gps: { lat: number; lon: number } | null
  /** True when the source carried an EXIF orientation tag. */
  hasOrientation?: boolean
  /** True when the source carried IPTC and/or XMP metadata blocks. */
  hasIptcXmp?: boolean
  provenance: SpecimenProvenance
  forensic?: ForensicInfo
  /** Normalised position of the richest saturated region, chosen at assembly. */
  chromaSeed?: { x: number; y: number }
}

export interface SpliceVerdict {
  matched: boolean
  ratio: number
  /** Overlap with a ground-truth splice box; 0 when no box is known. */
  overlap: number
  /** True when the verdict came from the ELA heuristic, not a credits.json box. */
  heuristic?: boolean
  /** Region mean against the surrounding boundary ring, as a fraction. */
  boundaryContrast?: number
}

export interface PinCard {
  id: string
  kind: 'swatch' | 'report'
  /** Lens that produced the card, used by the pinboard filter chips. */
  lensType?: LensType
  title: string
  subtitle: string
  /** Free-form operator note saved with the card for search and exports. */
  note?: string
  /** Optional 64-bit dHash hex fingerprint of the source specimen. */
  fingerprint?: string
  createdAt: number
  png: string
  /** Present for cards built this session; absent for cards restored from storage. */
  canvas?: HTMLCanvasElement
  css: string
  json: Record<string, unknown>
}

export interface Layout {
  width: number
  height: number
  /** Display pixels per source pixel. */
  scale: number
}
