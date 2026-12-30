import { contrastRatio, wcagGrade } from './opticsCore.ts'

/**
 * Pure formatters for a single Chromatic Harvester palette. Kept free of DOM
 * code so the `:root` CSS block and JSON snippet can be unit tested and reused
 * by pinned swatch cards.
 */
export interface SwatchSnippetColor {
  hex: string
  share: number
}

export interface SwatchSnippetMeta {
  specimen?: string
  contrast?: number
}

const HEX_PATTERN = /^#[0-9a-f]{6}$/i

const round = (value: number, digits: number) => {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function normalizeSwatchHex(hex: string): string {
  const trimmed = typeof hex === 'string' ? hex.trim() : ''
  return HEX_PATTERN.test(trimmed) ? trimmed.toUpperCase() : '#000000'
}

function parseHex(hex: string): { r: number; g: number; b: number } {
  const value = normalizeSwatchHex(hex)
  return {
    r: parseInt(value.slice(1, 3), 16),
    g: parseInt(value.slice(3, 5), 16),
    b: parseInt(value.slice(5, 7), 16),
  }
}

function paletteContrast(palette: readonly SwatchSnippetColor[], contrast?: number): number {
  if (contrast !== undefined && Number.isFinite(contrast) && contrast >= 0) return contrast
  if (palette.length < 2) return 1
  return contrastRatio(parseHex(palette[0].hex), parseHex(palette[1].hex))
}

function sanitizeShare(share: number): number {
  if (!Number.isFinite(share)) return 0
  return Math.min(1, Math.max(0, share))
}

/** Build a copy-ready `:root` custom-property block for one palette. */
export function formatPaletteCss(
  palette: readonly SwatchSnippetColor[],
  contrast?: number,
): string {
  const ratio = paletteContrast(palette, contrast)
  if (!palette.length) return ':root {\n}'
  const lines = palette.map((colour, index) => {
    const pct = Math.round(sanitizeShare(colour.share) * 100)
    return `  --swatch-${index + 1}: ${normalizeSwatchHex(colour.hex)}; /* ${pct}% */`
  })
  lines.push(`  --swatch-contrast: ${ratio.toFixed(2)};`)
  return [':root {', ...lines, '}'].join('\n')
}

/** Build a copy-ready JSON snippet for one palette. */
export function formatPaletteJson(
  palette: readonly SwatchSnippetColor[],
  meta: SwatchSnippetMeta = {},
): string {
  const ratio = paletteContrast(palette, meta.contrast)
  const snippet: Record<string, unknown> = {
    kind: 'loupe.swatch.palette',
  }
  if (meta.specimen) snippet.specimen = meta.specimen
  snippet.palette = palette.map((colour) => ({
    hex: normalizeSwatchHex(colour.hex),
    share: round(sanitizeShare(colour.share), 4),
  }))
  snippet.wcagContrast = round(ratio, 2)
  snippet.wcagGrade = wcagGrade(ratio)
  return JSON.stringify(snippet, null, 2)
}

/** Read a palette array out of a stored or imported swatch card payload. */
export function paletteFromCardJson(json: Record<string, unknown> | null | undefined): SwatchSnippetColor[] {
  if (!json || !Array.isArray(json.palette)) return []
  const palette: SwatchSnippetColor[] = []
  for (const entry of json.palette) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Record<string, unknown>
    if (typeof record.hex !== 'string') continue
    if (typeof record.share !== 'number' || !Number.isFinite(record.share)) continue
    palette.push({ hex: normalizeSwatchHex(record.hex), share: sanitizeShare(record.share) })
  }
  return palette
}

/** CSS snippet for a swatch card, falling back to its stored CSS when needed. */
export function swatchCardCssSnippet(
  json: Record<string, unknown> | null | undefined,
  fallbackCss = '',
): string {
  const palette = paletteFromCardJson(json)
  if (!palette.length) return fallbackCss
  const contrast =
    json && typeof json.wcagContrast === 'number' && Number.isFinite(json.wcagContrast)
      ? json.wcagContrast
      : undefined
  return formatPaletteCss(palette, contrast)
}

/** JSON snippet for a swatch card, falling back to its stored payload. */
export function swatchCardJsonSnippet(json: Record<string, unknown> | null | undefined): string {
  const palette = paletteFromCardJson(json)
  if (!palette.length) return JSON.stringify(json ?? {}, null, 2)
  const specimen = json && typeof json.specimen === 'string' ? json.specimen : undefined
  const contrast =
    json && typeof json.wcagContrast === 'number' && Number.isFinite(json.wcagContrast)
      ? json.wcagContrast
      : undefined
  return formatPaletteJson(palette, { specimen, contrast })
}
