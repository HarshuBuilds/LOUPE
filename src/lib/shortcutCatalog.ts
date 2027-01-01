/**
 * Pure keyboard-shortcut catalog shared by the shortcut sheet and the audit
 * tests. Every bound hotkey appears once with its display label and a plain
 * description; the audit reports conflicts and gaps.
 */
export type ShortcutKind = 'key' | 'pointer' | 'note'

export interface ShortcutEntry {
  id: string
  /** Keys as shown in the sheet, for example `A / B / C / D`. */
  keys: string
  /** Normalised hotkey tokens bound by this entry; empty for pointer/notes. */
  bindings: readonly string[]
  description: string
  kind?: ShortcutKind
}

export const SHORTCUT_CATALOG: readonly ShortcutEntry[] = [
  {
    id: 'lens-mount',
    keys: 'A / B / C / D',
    bindings: ['a', 'b', 'c', 'd'],
    description: 'Mount or remove a lens',
    kind: 'key',
  },
  {
    id: 'pin-reading',
    keys: 'P',
    bindings: ['p'],
    description: 'Pin the active lens reading to the pinboard',
    kind: 'key',
  },
  {
    id: 'clear-lenses',
    keys: 'R',
    bindings: ['r'],
    description: 'Clear all mounted lenses',
    kind: 'key',
  },
  {
    id: 'theme',
    keys: 'T',
    bindings: ['t'],
    description: 'Toggle darkroom / daylight theme',
    kind: 'key',
  },
  {
    id: 'histogram-channel',
    keys: 'H',
    bindings: ['h'],
    description: 'Cycle histogram channel (Luma → Red → Green → Blue)',
    kind: 'key',
  },
  {
    id: 'split-wipe',
    keys: 'V',
    bindings: ['v'],
    description: 'Toggle split-wipe comparison of original and optics',
    kind: 'key',
  },
  {
    id: 'compare',
    keys: 'S',
    bindings: ['s'],
    description: 'Toggle side-by-side specimen comparison',
    kind: 'key',
  },
  {
    id: 'compare-zoom',
    keys: 'Z',
    bindings: ['z'],
    description: 'Cycle compare zoom (Fit → 1× → 2×)',
    kind: 'key',
  },
  {
    id: 'slides-bezel',
    keys: '[ / ]',
    bindings: ['[', ']'],
    description: 'Previous / next slide · rotate the focused lens bezel',
    kind: 'key',
  },
  {
    id: 'nudge-lens',
    keys: '↑ ↓ ← →',
    bindings: ['arrowup', 'arrowdown', 'arrowleft', 'arrowright'],
    description: 'Nudge the active lens, clamped to the plate',
    kind: 'key',
  },
  {
    id: 'nudge-lens-coarse',
    keys: 'Shift + arrows',
    bindings: ['shift+arrowup', 'shift+arrowdown', 'shift+arrowleft', 'shift+arrowright'],
    description: 'Nudge the active lens in coarse steps',
    kind: 'key',
  },
  {
    id: 'nudge-ignored',
    keys: 'Arrows (typing / dialog)',
    bindings: [],
    description: 'Ignored in inputs and while a dialog is open',
    kind: 'note',
  },
  {
    id: 'aperture',
    keys: '+ / −',
    bindings: ['+', '-'],
    description: 'Open or close the aperture of the focused lens',
    kind: 'key',
  },
  {
    id: 'activate-lens',
    keys: 'Enter / Space',
    bindings: ['enter', 'space'],
    description: 'Activate the focused lens',
    kind: 'key',
  },
  {
    id: 'close-lens',
    keys: 'X',
    bindings: ['x'],
    description: 'Close the focused lens',
    kind: 'key',
  },
  {
    id: 'split-edges',
    keys: 'Home / End',
    bindings: ['home', 'end'],
    description: 'Move the focused split divider to its start or end',
    kind: 'key',
  },
  {
    id: 'aperture-wheel',
    keys: 'Wheel',
    bindings: [],
    description: 'Aperture',
    kind: 'pointer',
  },
  {
    id: 'wheel-param',
    keys: 'Shift + wheel',
    bindings: [],
    description: 'Gain (forensics) · threshold (dither)',
    kind: 'pointer',
  },
  {
    id: 'wheel-dots',
    keys: 'Alt + wheel',
    bindings: [],
    description: 'Dither dot scale',
    kind: 'pointer',
  },
  {
    id: 'shortcut-sheet',
    keys: '? / F1',
    bindings: ['?', 'f1'],
    description: 'Open or close this sheet',
    kind: 'key',
  },
  {
    id: 'close-dialog',
    keys: 'Escape',
    bindings: ['escape'],
    description: 'Close this sheet or an open dialog',
    kind: 'key',
  },
  {
    id: 'dialog-tab',
    keys: 'Tab',
    bindings: ['tab'],
    description: 'Keep focus inside this sheet',
    kind: 'key',
  },
]

/** Every hotkey the app actually binds, in normalised token form. */
export const REQUIRED_HOTKEYS: readonly string[] = [
  'a',
  'b',
  'c',
  'd',
  'p',
  'r',
  't',
  'h',
  'v',
  's',
  'z',
  '[',
  ']',
  '?',
  'f1',
  'escape',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
  'shift+arrowup',
  'shift+arrowdown',
  'shift+arrowleft',
  'shift+arrowright',
  '+',
  '-',
  'enter',
  'space',
  'x',
  'home',
  'end',
  'tab',
]

export interface ShortcutAuditResult {
  ok: boolean
  /** Binding tokens listed more than once, or repeated in the required list. */
  duplicateBindings: string[]
  /** Display key labels that appear on more than one row. */
  duplicateKeys: string[]
  /** Entry ids or keys with an empty description. */
  missingDescriptions: string[]
  /** Entry ids with an empty key label. */
  missingKeys: string[]
  /** Required hotkeys missing from the catalog. */
  uncovered: string[]
  /** Catalog bindings that are not in the required hotkey list. */
  unknown: string[]
}

export function normalizeShortcutBinding(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function auditShortcutCatalog(
  entries: readonly ShortcutEntry[] = SHORTCUT_CATALOG,
  requiredBindings: readonly string[] = REQUIRED_HOTKEYS,
): ShortcutAuditResult {
  const bindingCounts = new Map<string, number>()
  const keyCounts = new Map<string, number>()
  const duplicateBindings: string[] = []
  const duplicateKeys: string[] = []
  const missingDescriptions: string[] = []
  const missingKeys: string[] = []

  for (const entry of entries) {
    const id = entry.id || '(unnamed)'
    const keys = entry.keys.trim()
    if (!keys) missingKeys.push(id)
    if (!entry.description.trim()) missingDescriptions.push(keys || id)
    if (keys) {
      const normalizedKeys = keys.toLowerCase()
      const count = (keyCounts.get(normalizedKeys) ?? 0) + 1
      keyCounts.set(normalizedKeys, count)
      if (count === 2) duplicateKeys.push(keys)
    }
    for (const binding of entry.bindings) {
      const token = normalizeShortcutBinding(binding)
      if (!token) continue
      const count = (bindingCounts.get(token) ?? 0) + 1
      bindingCounts.set(token, count)
      if (count === 2) duplicateBindings.push(token)
    }
  }

  const requiredSet = new Set<string>()
  for (const binding of requiredBindings) {
    const token = normalizeShortcutBinding(binding)
    if (!token) continue
    if (requiredSet.has(token) && !duplicateBindings.includes(token)) {
      duplicateBindings.push(token)
    }
    requiredSet.add(token)
  }

  const catalogBindings = new Set(bindingCounts.keys())
  const uncovered = [...requiredSet].filter((token) => !catalogBindings.has(token))
  const unknown = [...catalogBindings].filter((token) => !requiredSet.has(token))

  const ok =
    duplicateBindings.length === 0 &&
    duplicateKeys.length === 0 &&
    missingDescriptions.length === 0 &&
    missingKeys.length === 0 &&
    uncovered.length === 0 &&
    unknown.length === 0

  return {
    ok,
    duplicateBindings,
    duplicateKeys,
    missingDescriptions,
    missingKeys,
    uncovered,
    unknown,
  }
}
