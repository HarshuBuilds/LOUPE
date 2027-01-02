import type { PinCard } from './types'
import { pinFingerprint } from './pinboardSort.ts'

/**
 * Pure helpers for the pinboard bulk exports. Kept free of DOM and canvas code
 * so the bundle shape and the consolidated CSS block can be unit tested.
 */
export interface PinboardExportCard {
  id: string
  kind: PinCard['kind']
  title: string
  subtitle: string
  note?: string
  /** Optional 64-bit dHash hex fingerprint of the source specimen. */
  fingerprint?: string
  createdAt: number
  css: string
  json: Record<string, unknown>
}

export interface PinboardBundle {
  schema: 'loupe.pinboard.v1'
  kind: 'loupe.pinboard'
  exportedAt: string
  count: number
  pins: PinboardExportCard[]
}

export function buildPinboardBundle(
  pins: readonly PinCard[],
  exportedAt: string = new Date().toISOString(),
): PinboardBundle {
  return {
    schema: 'loupe.pinboard.v1',
    kind: 'loupe.pinboard',
    exportedAt,
    count: pins.length,
    pins: pins.map((pin) => {
      const fingerprint = pinFingerprint(pin)
      return {
        id: pin.id,
        kind: pin.kind,
        title: pin.title,
        subtitle: pin.subtitle,
        ...(pin.note?.trim() ? { note: pin.note } : {}),
        ...(fingerprint ? { fingerprint } : {}),
        createdAt: pin.createdAt,
        css: pin.css,
        json: pin.json,
      }
    }),
  }
}

/** Pull the custom-property declarations out of a card's `:root` block. */
function cssDeclarations(css: string): string[] {
  const inner = /:root\s*\{([\s\S]*?)\}/.exec(css)?.[1] ?? css
  return inner
    .split('\n')
    .map((line) => line.replace(/\/\*[\s\S]*?\*\//g, '').trim())
    .filter((line) => line.startsWith('--') && line.endsWith(';'))
}

/**
 * Merge every pinned card's custom properties into one `:root` block. Duplicate
 * variable names keep source order, so later cards win in the CSS cascade.
 */
export function buildConsolidatedCss(pins: readonly PinCard[]): string {
  const blocks: string[] = []
  pins.forEach((pin, index) => {
    const declarations = cssDeclarations(pin.css)
    if (!declarations.length) return
    const label = `${String(index + 1).padStart(2, '0')} · ${pin.kind.toUpperCase()} · ${pin.title}`
    const comment = label.replace(/\*\//g, '* /')
    blocks.push([`  /* ${comment} */`, ...declarations.map((line) => `  ${line}`)].join('\n'))
  })
  if (!blocks.length) return ':root {\n}\n'
  return `:root {\n${blocks.join('\n')}\n}\n`
}
