import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { contrastRatio } from '../src/lib/opticsCore.ts'

type Vars = Record<string, string>

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8')

function blockVars(selector: RegExp): Vars {
  const match = selector.exec(css)
  assert.ok(match, `missing token block ${selector}`)
  const vars: Vars = {}
  const declaration = /(--[\w-]+):\s*(#[0-9a-fA-F]{6})/g
  let entry: RegExpExecArray | null
  while ((entry = declaration.exec(match[1]))) vars[entry[1].slice(2)] = entry[2].toUpperCase()
  return vars
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  }
}

const darkroom = blockVars(/:root\s*\{([\s\S]*?)\}/)
const daylightOverride = blockVars(/html\[data-theme='daylight'\]\s*\{([\s\S]*?)\}/)
const daylight: Vars = { ...darkroom, ...daylightOverride }

const SURFACES = ['desk', 'pad', 'panel', 'panel-hi'] as const
const FOREGROUNDS = ['ink', 'muted', 'accent', 'amber'] as const

for (const [themeName, tokens] of [
  ['darkroom', darkroom],
  ['daylight', daylight],
] as const) {
  test(`${themeName} theme defines every audited text and surface token`, () => {
    for (const key of [...SURFACES, ...FOREGROUNDS]) {
      assert.match(tokens[key] ?? '', /^#[0-9A-F]{6}$/, `${themeName} --${key} must be a hex colour`)
    }
  })

  test(`${themeName} theme foreground tokens pass WCAG AA on every surface`, () => {
    for (const fg of FOREGROUNDS) {
      for (const bg of SURFACES) {
        const ratio = contrastRatio(hexToRgb(tokens[fg]), hexToRgb(tokens[bg]))
        assert.ok(
          ratio >= 4.5,
          `${themeName}: --${fg} (${tokens[fg]}) on --${bg} (${tokens[bg]}) is ${ratio.toFixed(2)}:1, below 4.5:1`,
        )
      }
    }
  })
}

test('daylight theme overrides the accent and amber tokens for light surfaces', () => {
  assert.notEqual(daylightOverride.accent, undefined)
  assert.notEqual(daylightOverride.amber, undefined)
  assert.notEqual(daylightOverride.accent, darkroom.accent)
  assert.notEqual(daylightOverride.amber, darkroom.amber)
})
